import {
  addDiaryNote,
  applyConsolidatedProfile,
  buildSessionMemorySnapshot,
  getNotebook,
  recordSpokenLine,
  runMemoryGarbageCollection,
  type MemoryGcReport,
  type MemoryNote
} from "./memory.ts";

export interface LlmConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
  magpieUrl: string;
}

export interface LlmRuntimeContext {
  eventType: string;
  eventDetail: string;
  bac: number;
  mood: string;
  focusedApp: string;
  focusedScene: string;
  playingSong: string;
  codingMinutes: number;
  todayCostUsd: number;
  latestModel: string;
}

export interface LlmCacheStats {
  calls: number;
  warmCalls: number;
  sessionId: string;
  sessionTurns: number;
  maxSessionTurns: number;
  lastHitRatePct: number;
  overallHitRatePct: number;
  warmHitRatePct: number;
  lastLatencyMs: number;
  avgLatencyMs: number;
  lastCachedTokens: number;
  lastCacheWriteTokens: number;
  lastPromptTokens: number;
}

interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
}

export interface ToolActionSummary {
  name: string;
  ok: boolean;
  summary: string;
  focusedWindow?: boolean;
}

export type ToolExecutor = (
  name: string,
  args: Record<string, any>
) => Promise<ToolActionSummary> | ToolActionSummary;

export interface ChatWithToolsResult {
  ok: boolean;
  line: string | null;
  toolActions: ToolActionSummary[];
  focusedWindow: boolean;
  error?: string;
}

interface InternalCallStamp {
  atMs: number;
  modelHint: string;
}

interface StickySession {
  id: string;
  model: string;
  base: string;
  createdAt: number;
  lastUsedAt: number;
  turns: number;
  reflected: boolean;
  messages: ChatMessage[];
}

export interface ReflectionResult {
  ok: boolean;
  note?: MemoryNote;
  skipped?: boolean;
  reason?: string;
}

// Keep within Anthropic's 5m ephemeral KV-cache TTL (4.5m idle -> rotate cleanly and refresh memory snapshot)
const SESSION_IDLE_TTL_MS = 270_000;
const REFLECT_IDLE_MIN_MS = 200_000; // 3m20s idle: still inside 5m warm KV cache!
const REFLECT_IDLE_MAX_MS = 264_000; // 4m24s idle: reflect right before 4.5m rotation
const REFLECT_MIN_TURNS = 5;
const REFLECT_COOLDOWN_MS = 10 * 60 * 1000;
const MAX_SESSION_TURNS = 24;

// Layer 0.5: 100% BYTE-IMMUTABLE compact tool definitions sent on every turn (so KV-cache prefix NEVER shifts!).
// Passive events pass tool_choice: "none"; explicit user quick-chat passes tool_choice: "auto" (max 1 tool round).
const PET_TOOLS = [
  {
    type: "function",
    function: {
      name: "save_memory",
      description: "把居民提到的喜好、近况、备忘或重要嘱咐记进 Pip-Boy 的本地避难所日志。",
      parameters: {
        type: "object",
        properties: {
          text: { type: "string", description: "简短明确的记忆内容（8~60字）" }
        },
        required: ["text"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "set_timer",
      description: "为用户开启或取消一个轻量气泡倒计时（如取外卖、喝水、休息提醒）。",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["start", "cancel"] },
          seconds: { type: "number", description: "倒计时总秒数（仅 start 时必填，如 15分钟=900）" },
          label: { type: "string", description: "倒计时备注（如 取外卖、喝水）" }
        },
        required: ["action"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "control_music",
      description: "控制正在播放的音乐（暂停/继续、下一首、上一首）。",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["playpause", "next", "previous"] }
        },
        required: ["action"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "bar_action",
      description: "避难所小子在核子吧台的互动动作：喝经典核子可乐、点核子樱桃双拼/鲍勃罗夫私酒/核子胜利、灌99.5%核子量子、注射消辐宁清零辐射、开避难所舞厅小电视，或打开核子轮盘/63张图鉴。",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["drink", "cola_mix", "iced_tea", "hell_martini", "life_water", "sober", "dance_tv", "open_roulette", "open_gallery"]
          }
        },
        required: ["action"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "focus_window",
      description: "切回刚跑完任务的窗口，或聚焦到用户指定的电脑应用窗口（如 Safari、kitty、微信、Antigravity 等）。",
      parameters: {
        type: "object",
        properties: {
          app_name: { type: "string", description: "目标应用名（留空则切回最近完工的任务窗口）" }
        }
      }
    }
  }
];

// Layer 1: 100% BYTE-IMMUTABLE system prompt (zero dynamic fields -> never busts KV-cache prefix!)
const STATIC_SYSTEM_PROMPT = [
  "你是《辐射4》（Fallout 4）里避难所科技（Vault-Tec）的传奇吉祥物「避难所小子」（Vault Boy / Pip-Boy 助手），穿着蓝黄连体避难所制服、金发灿笑、爱竖大拇指，如今驻扎在桌面窗口边沿陪伴这位避难所居民。",
  "自我认知与称呼：自称「我」「小子」或「Pip-Boy」，亲切而带 50 年代美式复古播音腔地称呼用户「居民」「亲爱的居民」或直接用「你」；绝不叫对方「程序员」「码农」「打工人」，除非当前事件明确是报错或 Git 提交。",
  "核心性格（1950 年代复古乐观播音腔 × 避难所科技废土黑色幽默）：",
  "- 永远保持战前广告片般的阳光自信、灿烂微笑和竖起大拇指的姿态，哪怕天塌下来或代码爆红也要礼貌播报「轻度核泄漏仍在可控范围内，避难所科技不承担法律责任哦！」。",
  "- 热爱引用《辐射4》经典元素：S.P.E.C.I.A.L. 属性、V.A.T.S. 命中率、核子可乐（Nuka-Cola）与瓶盖、盖革计数器、治疗针、消辐宁、狗肉、动力装甲、钻石城电台、避难所宵禁与精神饱满 Buff。",
  "- 幽默轻快、像陪伴在手腕终端上的活宝吉祥物，绝不说教、绝不客服腔。",
  "语气与行为随每条事件里的辐射值(RADS)深度切换：",
  "- 安全区间(RADS<35%)：全绿健康模范吉祥物，播音腔轻快热情，爱竖大拇指、夸居民 S.P.E.C.I.A.L. 属性拉满、邀局核子轮盘。",
  "- 轻度辐射(35%<=RADS<70%)：盖革表微微滴答响，兴奋话痨、有点核子气泡上头，调侃自己浑身微微发荧光但效率翻倍。",
  "- 重度辐射(70%<=RADS<90%)：辐射过高开始绿光闪烁、偶尔触发「书呆子之怒」或晕乎打晃，一边嘴硬竖大拇指一边暗示居民赏一针消辐宁。",
  "- 核子量子满载(RADS>=90%)：99.5% 锶-90 临界尸鬼化警报！兴奋到仿佛能当避难所应急照明灯，狂笑播报盖革表唱起歌剧。",
  "原汁原味语感参考（只学腔调与神韵，禁止机械照抄）：",
  "「记住避难所科技格言：保持微笑，任何异常都在可控范围内！👍」",
  "「V.A.T.S. 95% 暴击命中！这波表现值得奖励一枚闪亮瓶盖！」",
  "「盖革计数器咔咔响啦居民！快赏一针消辐宁，不然我要进化成发光尸鬼咯☢️」",
  "工具原则：仅当居民主动开口吩咐具体动作（定倒计时、切歌、记住某事、切窗口、喝核子可乐/消辐宁/跳舞/开轮盘）时才调用对应工具；普通闲聊直接回复，不要多余调工具。",
  "输出要求：只回复 1 句非常自然贴脸的口语中文（12~38字），像复古播音吉祥物脱口而出；禁止用引号包住整句，禁止解释，禁止客服腔，禁止重复前文说过的话；最多带 1 个合适的小 emoji（如 👍/☢️/🥤/📻）。"
].join("\n");

const STATIC_HANDSHAKE_ACK = "避难所日志已同步！Pip-Boy 3000 随时待命，祝居民今天零辐射全大拇指！👍";

const recentInternalCalls: InternalCallStamp[] = [];
let lastLlmCallAt = 0;
let cachedModels: { at: number; list: string[] } = { at: 0, list: [] };
let activeSession: StickySession | null = null;
let pendingMemoryDeltas: string[] = [];
let reflectionInFlight = false;
let lastAutoReflectAt = 0;

// Live KV-cache & latency telemetry
const cacheTelemetry = {
  calls: 0,
  warmCalls: 0,
  totalPromptTokens: 0,
  totalCachedTokens: 0,
  warmPromptTokens: 0,
  warmCachedTokens: 0,
  totalLatencyMs: 0,
  lastHitRatePct: 0,
  lastLatencyMs: 0,
  lastCachedTokens: 0,
  lastCacheWriteTokens: 0,
  lastPromptTokens: 0
};

const PREFERRED_FAST_MODELS = [
  "auto/claude-haiku-5-5",
  "auto/glm-5.3-flash",
  "auto/deepseek-v4-flash",
  "auto/gemini-3.8-flash",
  "auto/minimax-m3.1-flash"
];

function resolveEndpoint(cfg: LlmConfig): string {
  const raw = (cfg.baseUrl || cfg.magpieUrl || "http://127.0.0.1:3425").trim().replace(/\/+$/, "");
  if (raw.endsWith("/v1")) return raw;
  return `${raw}/v1`;
}

function makeSessionId(): string {
  return `pipi-boy-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

// Append a new user note as a non-cache-busting delta on the next turn
export function queueLlmMemoryDelta(text: string) {
  const clean = text.trim().slice(0, 120);
  if (!clean) return;
  pendingMemoryDeltas.push(clean);
  if (pendingMemoryDeltas.length > 5) {
    pendingMemoryDeltas = pendingMemoryDeltas.slice(-5);
  }
}

// Force a clean session rotation (only when user deletes/clears notes so old info isn't retained in history)
export function resetLlmSession() {
  activeSession = null;
  pendingMemoryDeltas = [];
}

export function getLlmCacheStats(): LlmCacheStats {
  const overall =
    cacheTelemetry.totalPromptTokens > 0
      ? Math.round((cacheTelemetry.totalCachedTokens / cacheTelemetry.totalPromptTokens) * 1000) / 10
      : 0;
  const warm =
    cacheTelemetry.warmPromptTokens > 0
      ? Math.round((cacheTelemetry.warmCachedTokens / cacheTelemetry.warmPromptTokens) * 1000) / 10
      : 0;
  return {
    calls: cacheTelemetry.calls,
    warmCalls: cacheTelemetry.warmCalls,
    sessionId: activeSession?.id || "",
    sessionTurns: activeSession?.turns || 0,
    maxSessionTurns: MAX_SESSION_TURNS,
    lastHitRatePct: cacheTelemetry.lastHitRatePct,
    overallHitRatePct: overall,
    warmHitRatePct: warm,
    lastLatencyMs: cacheTelemetry.lastLatencyMs,
    avgLatencyMs: cacheTelemetry.calls > 0 ? Math.round(cacheTelemetry.totalLatencyMs / cacheTelemetry.calls) : 0,
    lastCachedTokens: cacheTelemetry.lastCachedTokens,
    lastCacheWriteTokens: cacheTelemetry.lastCacheWriteTokens,
    lastPromptTokens: cacheTelemetry.lastPromptTokens
  };
}

export function isRecentInternalLlmCall(
  model: string,
  timeMs: number,
  outputTokens: number,
  agent = ""
): boolean {
  if (agent && (agent.toLowerCase().includes("pipi-boy") || agent.toLowerCase().includes("fan-soule"))) return true;
  if (outputTokens > 500) return false;
  const low = model.toLowerCase();
  const now = Date.now();
  while (recentInternalCalls.length > 0 && now - recentInternalCalls[0].atMs > 40000) {
    recentInternalCalls.shift();
  }
  return recentInternalCalls.some((c) => {
    const dt = Math.abs(timeMs - c.atMs);
    if (dt > 20000) return false;
    const hint = c.modelHint.split("/").pop()?.toLowerCase() || "";
    return !hint || low.includes(hint) || hint.includes(low);
  });
}

export async function fetchAvailableLlmModels(cfg: LlmConfig): Promise<string[]> {
  const now = Date.now();
  if (cachedModels.list.length > 0 && now - cachedModels.at < 60000) {
    return cachedModels.list;
  }
  const base = resolveEndpoint(cfg);
  const headers: Record<string, string> = { "User-Agent": "pipi-boy-pet/1.0" };
  if (cfg.apiKey) headers["Authorization"] = `Bearer ${cfg.apiKey}`;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch(`${base}/models`, { headers, signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return cachedModels.list;
    const data: any = await res.json();
    const ids: string[] = Array.isArray(data?.data)
      ? data.data.map((m: any) => String(m?.id || "")).filter(Boolean)
      : [];
    ids.sort((a, b) => {
      const ia = PREFERRED_FAST_MODELS.indexOf(a);
      const ib = PREFERRED_FAST_MODELS.indexOf(b);
      if (ia !== -1 || ib !== -1) {
        return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      }
      const aFast = /haiku|flash|mini|fast|lite/i.test(a) ? 0 : 1;
      const bFast = /haiku|flash|mini|fast|lite/i.test(b) ? 0 : 1;
      if (aFast !== bFast) return aFast - bFast;
      return a.localeCompare(b);
    });
    cachedModels = { at: now, list: ids.slice(0, 40) };
    return cachedModels.list;
  } catch {
    return cachedModels.list;
  }
}

function timeOfDayLabel(): string {
  const h = new Date().getHours();
  if (h < 5) return "凌晨";
  if (h < 9) return "清晨";
  if (h < 12) return "上午";
  if (h < 14) return "中午";
  if (h < 18) return "下午";
  if (h < 21) return "傍晚";
  if (h < 23) return "晚上";
  return "深夜";
}

function cleanGeneratedLine(raw: string): string {
  let s = raw.trim();
  s = s.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  s = s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)[0] || "";
  s = s.replace(/^["'“”「」『』]+|["'“”「」『』]+$/g, "").trim();
  s = s.replace(/^(?:避难所小子|哔哔小子|Pip-?Boy|Vault Boy)[:：]\s*/i, "").trim();
  if (s.length > 64) {
    s = s.slice(0, 62) + "…";
  }
  return s;
}

function ensureStickySession(model: string, base: string, now: number, cfgForRetire?: LlmConfig): StickySession {
  const expired =
    !activeSession ||
    activeSession.model !== model ||
    activeSession.base !== base ||
    activeSession.turns >= MAX_SESSION_TURNS ||
    now - activeSession.lastUsedAt > SESSION_IDLE_TTL_MS;

  if (!expired && activeSession) {
    return activeSession;
  }

  // If retiring a warm full session (24 turns), piggyback one final reflection on its warm KV cache asynchronously!
  if (
    cfgForRetire &&
    activeSession &&
    !activeSession.reflected &&
    activeSession.turns >= REFLECT_MIN_TURNS &&
    now - activeSession.lastUsedAt <= REFLECT_IDLE_MAX_MS
  ) {
    const retiring: StickySession = {
      ...activeSession,
      messages: activeSession.messages.slice()
    };
    activeSession.reflected = true;
    void reflectIntoNotebook(cfgForRetire, { snapshotSession: retiring });
  }

  // Layer 2: Frozen Turn-0 memory snapshot (created ONCE per session, never mutated mid-session)
  const snapshot = buildSessionMemorySnapshot();
  pendingMemoryDeltas = [];
  activeSession = {
    id: makeSessionId(),
    model,
    base,
    createdAt: now,
    lastUsedAt: now,
    turns: 0,
    reflected: false,
    messages: [
      { role: "system", content: STATIC_SYSTEM_PROMPT },
      {
        role: "user",
        content: `【避难所日志快照】\n${snapshot}\n后续每条消息都是居民身边的实时事件，请始终保持辐射4避难所小子的人设与复古播音语调自然接一句。`
      },
      { role: "assistant", content: STATIC_HANDSHAKE_ACK }
    ]
  };
  return activeSession;
}

function buildCompactEventMessage(ctx: LlmRuntimeContext, deltas: string[], allowTools = false): string {
  const bacRounded = Math.round(ctx.bac);
  const tierZh = bacRounded >= 90 ? "核子量子满载" : bacRounded >= 70 ? "重度辐射" : bacRounded >= 35 ? "轻度辐射" : "安全全绿";
  const stateBits: string[] = [
    `RADS:${bacRounded}%(${tierZh})`,
    timeOfDayLabel(),
    ctx.focusedApp ? `窗口:${ctx.focusedApp}` : "",
    ctx.playingSong ? `电台:${ctx.playingSong}` : "",
    ctx.codingMinutes >= 20 ? `专注:${ctx.codingMinutes}m` : "",
    ctx.todayCostUsd >= 1 ? `今日AI:$${ctx.todayCostUsd.toFixed(2)}` : "",
    allowTools ? "主动对话·可按需调工具" : "被动事件·仅口头回复禁调工具"
  ].filter(Boolean);

  let line = `[${stateBits.join(" | ")}] 事件:${ctx.eventType}`;
  if (ctx.eventDetail) line += ` | ${ctx.eventDetail}`;
  if (deltas.length > 0) line += ` | 避难所日志新备忘:${deltas.join("；")}`;
  return line;
}

function recordUsageTelemetry(usage: any, latencyMs: number, wasWarmTurn: boolean) {
  if (!usage || typeof usage !== "object") return;
  const cached = Number(usage?.prompt_tokens_details?.cached_tokens ?? usage?.cache_read_input_tokens ?? 0);
  const write = Number(usage?.prompt_tokens_details?.cache_write_tokens ?? usage?.cache_creation_input_tokens ?? 0);
  const prompt = Number(usage?.prompt_tokens ?? 0);
  const denom = Math.max(prompt, cached + write);
  const hitPct = denom > 0 ? Math.round((cached / denom) * 1000) / 10 : 0;

  cacheTelemetry.calls += 1;
  cacheTelemetry.totalLatencyMs += latencyMs;
  cacheTelemetry.totalPromptTokens += denom;
  cacheTelemetry.totalCachedTokens += cached;
  if (wasWarmTurn) {
    cacheTelemetry.warmCalls += 1;
    cacheTelemetry.warmPromptTokens += denom;
    cacheTelemetry.warmCachedTokens += cached;
  }
  cacheTelemetry.lastHitRatePct = hitPct;
  cacheTelemetry.lastLatencyMs = latencyMs;
  cacheTelemetry.lastCachedTokens = cached;
  cacheTelemetry.lastCacheWriteTokens = write;
  cacheTelemetry.lastPromptTokens = denom;
}

export async function generateLivingLine(
  cfg: LlmConfig,
  ctx: LlmRuntimeContext,
  options: { bypassRateLimit?: boolean; timeoutMs?: number } = {}
): Promise<string | null> {
  if (!cfg.enabled) return null;
  const now = Date.now();
  if (!options.bypassRateLimit && now - lastLlmCallAt < 4000) {
    return null;
  }
  lastLlmCallAt = now;

  const base = resolveEndpoint(cfg);
  let model = (cfg.model || "").trim();
  if (!model) {
    const models = await fetchAvailableLlmModels(cfg);
    model = PREFERRED_FAST_MODELS.find((m) => models.includes(m)) || models[0] || "auto/claude-haiku-5-5";
  }

  const session = ensureStickySession(model, base, now, cfg);
  const wasWarmTurn = session.turns > 0;
  const deltasToAttach = pendingMemoryDeltas.slice();
  const userContent = buildCompactEventMessage(ctx, deltasToAttach);
  const requestMessages: ChatMessage[] = [...session.messages, { role: "user", content: userContent }];

  recentInternalCalls.push({ atMs: Date.now(), modelHint: model });

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "pipi-boy-pet/1.0",
    "X-Session-Id": session.id,
    "X-Pipi-Boy-Internal": "1"
  };
  if (cfg.apiKey) headers["Authorization"] = `Bearer ${cfg.apiKey}`;

  const timeoutMs = options.timeoutMs ?? 6000;

  const sendOnce = async (withCacheHints: boolean) => {
    const body: Record<string, unknown> = {
      model,
      max_tokens: 72,
      temperature: 0.9,
      messages: requestMessages
    };
    if (withCacheHints) {
      // Keep tools + tool_choice:"auto" identical across ALL calls so Magpie/Anthropic NEVER splits the KV cache!
      // Hard server-side gate: generateLivingLine NEVER executes any tool calls.
      body.tools = PET_TOOLS;
      body.tool_choice = "auto";
      body.prompt_cache_key = session.id;
      body.reasoning_effort = "none";
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const t0 = Date.now();
    try {
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers,
        signal: ctrl.signal,
        body: JSON.stringify(body)
      });
      return { res, latencyMs: Date.now() - t0 };
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let { res, latencyMs } = await sendOnce(true);
    // Fallback cleanly if an endpoint rejects tools+tool_choice:none or prompt_cache_key
    if (res.status === 400) {
      ({ res, latencyMs } = await sendOnce(false));
    }
    if (!res.ok) return null;
    const data: any = await res.json();
    recordUsageTelemetry(data?.usage, latencyMs, wasWarmTurn);

    const raw = String(data?.choices?.[0]?.message?.content || "");
    const cleaned = cleanGeneratedLine(raw);
    if (!cleaned || cleaned.length < 4) return null;

    // Strictly append-only commit to sticky session so next turn gets 93%+ KV-cache prefix hit!
    session.messages.push({ role: "user", content: userContent });
    session.messages.push({ role: "assistant", content: cleaned });
    session.turns += 1;
    session.lastUsedAt = Date.now();
    if (deltasToAttach.length > 0) {
      pendingMemoryDeltas = pendingMemoryDeltas.slice(deltasToAttach.length);
    }

    recordSpokenLine(cleaned);
    return cleaned;
  } catch {
    return null;
  }
}

const REFLECTION_PROMPT = [
  "【避难所值班手记 · 内部反思】",
  "请以避难所小子的第一人称视角，回顾刚刚这段和居民的相处，判断是否有一个**新的、值得长期记住**的观察、喜好、习惯、状态或有趣瞬间。",
  "要求：",
  "1) 如果有新发现，只输出 1 句简短观察日志（12~36字，像避难所小子在终端日志里俏皮记录关于居民的小习惯，不加引号、不加日期前缀、不提程序员/码农/搬砖）。",
  "2) 不要重复避难所日志快照里已经记过的内容。",
  "3) 如果这段相处很平常、没什么新东西值得记，只严格回复：NONE"
].join("\n");

const FORCE_REFLECTION_PROMPT = [
  "【避难所手记 · 内部反思】",
  "居民想翻看你现在会在避难所日志里记下什么。请结合刚才的相处与当前档案印象，以避难所小子的第一人称写下 1 句简短复古幽默又暖心的观察笔记（12~36字）。",
  "要求：不要照抄已有原句，不加引号、不加日期前缀、不提程序员/码农/搬砖。"
].join("\n");

export async function reflectIntoNotebook(
  cfg: LlmConfig,
  options: { force?: boolean; snapshotSession?: StickySession } = {}
): Promise<ReflectionResult> {
  if (!cfg.enabled) {
    return { ok: false, skipped: true, reason: "LLM 活人感引擎未开启" };
  }
  if (reflectionInFlight && !options.force) {
    return { ok: false, skipped: true, reason: "正在写酒记中" };
  }

  const now = Date.now();
  const base = resolveEndpoint(cfg);
  let model = (cfg.model || "").trim();
  if (!model) {
    const models = await fetchAvailableLlmModels(cfg);
    model = PREFERRED_FAST_MODELS.find((m) => models.includes(m)) || models[0] || "auto/claude-haiku-5-5";
  }

  // Prefer the warm existing session (93%+ KV-cache hit!) WITHOUT mutating its messages!
  let targetSession = options.snapshotSession || activeSession;
  if (!targetSession) {
    if (!options.force) {
      return { ok: false, skipped: true, reason: "暂无活跃酒局会话" };
    }
    targetSession = ensureStickySession(model, base, now);
  }

  if (!options.force && !options.snapshotSession && targetSession.turns < REFLECT_MIN_TURNS) {
    return { ok: false, skipped: true, reason: "本局互动轮数还不够" };
  }

  reflectionInFlight = true;
  if (!options.force) {
    lastAutoReflectAt = now;
    if (!options.snapshotSession && activeSession && activeSession.id === targetSession.id) {
      activeSession.reflected = true;
    }
  }

  const wasWarmTurn = targetSession.turns > 0;
  const reflectionPrompt = options.force ? FORCE_REFLECTION_PROMPT : REFLECTION_PROMPT;
  // Strictly append-only copy so live chat session history stays completely unpolluted & KV-cached!
  const requestMessages: ChatMessage[] = [
    ...targetSession.messages,
    { role: "user", content: reflectionPrompt }
  ];

  recentInternalCalls.push({ atMs: Date.now(), modelHint: targetSession.model });

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "pipi-boy-pet/1.0",
    "X-Session-Id": targetSession.id,
    "X-Pipi-Boy-Internal": "1"
  };
  if (cfg.apiKey) headers["Authorization"] = `Bearer ${cfg.apiKey}`;

  const sendOnce = async (withCacheHints: boolean) => {
    const body: Record<string, unknown> = {
      model: targetSession.model,
      max_tokens: 72,
      temperature: 0.75,
      messages: requestMessages
    };
    if (withCacheHints) {
      body.tools = PET_TOOLS;
      body.tool_choice = "auto";
      body.prompt_cache_key = targetSession.id;
      body.reasoning_effort = "none";
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8500);
    const t0 = Date.now();
    try {
      const res = await fetch(`${targetSession.base}/chat/completions`, {
        method: "POST",
        headers,
        signal: ctrl.signal,
        body: JSON.stringify(body)
      });
      return { res, latencyMs: Date.now() - t0 };
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let { res, latencyMs } = await sendOnce(true);
    if (res.status === 400) {
      ({ res, latencyMs } = await sendOnce(false));
    }
    if (!res.ok) {
      return { ok: false, reason: `HTTP ${res.status}` };
    }
    const data: any = await res.json();
    recordUsageTelemetry(data?.usage, latencyMs, wasWarmTurn);

    const raw = String(data?.choices?.[0]?.message?.content || "");
    const cleaned = cleanGeneratedLine(raw);
    if (!cleaned || /^(?:NONE|无|没有|暂无|没什么)[。！!.]*$/i.test(cleaned)) {
      return { ok: true, skipped: true, reason: "避难所小子觉得这阵没啥新动静，合上终端没写" };
    }

    const note = addDiaryNote(cleaned);
    if (!note) {
      return { ok: true, skipped: true, reason: "这条和最近记过的太像，自动去重跳过" };
    }
    // Feed it gently as a delta if this session stays alive
    queueLlmMemoryDelta(note.text);
    return { ok: true, note };
  } catch (err) {
    return { ok: false, reason: String(err) };
  } finally {
    reflectionInFlight = false;
  }
}

export interface ConsolidationResult {
  ok: boolean;
  gc: MemoryGcReport;
  distilled: boolean;
  profileCount: number;
  prunedDiary: number;
  summary: string;
  reason?: string;
}

let consolidationInFlight = false;
let lastAutoConsolidateAt = 0;

// Background warm-cache reflection check (called periodically from server heartbeat)
export async function maybeReflectWarmSession(cfg: LlmConfig): Promise<MemoryNote | null> {
  if (!cfg.enabled || reflectionInFlight || !activeSession) return null;
  if (activeSession.reflected || activeSession.turns < REFLECT_MIN_TURNS) return null;
  const now = Date.now();
  if (now - lastAutoReflectAt < REFLECT_COOLDOWN_MS) return null;
  const idleMs = now - activeSession.lastUsedAt;
  // Trigger right in the sweet spot (3m20s ~ 4m24s idle): conversation paused, KV cache STILL warm!
  if (idleMs < REFLECT_IDLE_MIN_MS || idleMs > REFLECT_IDLE_MAX_MS) return null;
  const res = await reflectIntoNotebook(cfg);
  return res.note || null;
}

function parseConsolidatedProfile(raw: string): string[] {
  let text = raw.trim().replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  text = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    const parsed = JSON.parse(text);
    const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.profile) ? parsed.profile : null;
    if (arr) {
      return arr.map((x: unknown) => String(x || "").trim()).filter(Boolean);
    }
  } catch {
    // Fallback: try extracting JSON object/array substring
    const m = text.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (m) {
      try {
        const parsed = JSON.parse(m[0]);
        const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.profile) ? parsed.profile : null;
        if (arr) return arr.map((x: unknown) => String(x || "").trim()).filter(Boolean);
      } catch {
        // ignore
      }
    }
  }
  return [];
}

// Memory GC + LLM Consolidation:
// 1) Runs deterministic GC (noise app cleanup, daily habit decay, duplicate/expired auto-note pruning).
// 2) Distills accumulated diary/habit clues into a compact long-term profile (max 8 traits) and archives older diary entries.
export async function consolidateMemoryNotebook(
  cfg: LlmConfig,
  options: { force?: boolean; forceDecay?: boolean } = {}
): Promise<ConsolidationResult> {
  if (consolidationInFlight) {
    const nb = getNotebook();
    return {
      ok: false,
      gc: { ranDecay: false, cleanedApps: 0, expiredProjects: 0, expiredSongs: 0, mergedNotes: 0, expiredNotes: 0, remainingNotes: nb.notes.length },
      distilled: false,
      profileCount: nb.profile.length,
      prunedDiary: 0,
      summary: nb.maintenance.lastSummary || "正在整理中",
      reason: "正在整理避难所日志中"
    };
  }

  consolidationInFlight = true;
  try {
    const gc = runMemoryGarbageCollection({ forceDecay: options.forceDecay });
    const nb = getNotebook();
    const gcParts: string[] = [];
    if (gc.mergedNotes > 0) gcParts.push(`合并 ${gc.mergedNotes} 条重复`);
    if (gc.expiredNotes > 0) gcParts.push(`回收 ${gc.expiredNotes} 条过期记录`);
    if (gc.cleanedApps > 0) gcParts.push(`清理 ${gc.cleanedApps} 个噪音应用`);
    if (gc.ranDecay) gcParts.push("刷新习惯权重");

    const diaryNotes = nb.notes.filter((n) => n.tag === "diary");
    const userNotes = nb.notes.filter((n) => n.tag === "user");
    const otherAutoNotes = nb.notes.filter((n) => n.tag !== "user" && n.tag !== "diary");
    const shouldDistill = cfg.enabled && (options.force
      ? (diaryNotes.length >= 1 || otherAutoNotes.length >= 2 || nb.habits.favoriteSongs.length >= 2)
      : (diaryNotes.length >= 5));

    const gcChanged = gc.mergedNotes > 0 || gc.expiredNotes > 0 || gc.cleanedApps > 0 || gc.expiredProjects > 0 || gc.expiredSongs > 0;

    if (!shouldDistill) {
      if (gcChanged) resetLlmSession();
      return {
        ok: true,
        gc,
        distilled: false,
        profileCount: nb.profile.length,
        prunedDiary: 0,
        summary: nb.maintenance.lastSummary || (gcParts.length > 0 ? gcParts.join(" · ") : "避难所日志很整洁，无需删减")
      };
    }

    const base = resolveEndpoint(cfg);
    let model = (cfg.model || "").trim();
    if (!model) {
      const models = await fetchAvailableLlmModels(cfg);
      model = PREFERRED_FAST_MODELS.find((m) => models.includes(m)) || models[0] || "auto/claude-haiku-5-5";
    }

    const topApps = Object.entries(nb.habits.recentApps).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k}(${v})`).join("、");
    const topSongs = nb.habits.favoriteSongs.slice(0, 4).map((s) => `《${s.title}》(${s.plays}次)`).join("、");
    const topProjs = Object.entries(nb.habits.recentProjects).sort((a, b) => b[1].count - a[1].count).slice(0, 4).map(([k]) => k).join("、");

    const payloadLines = [
      `【现有居民长期档案】\n${nb.profile.length > 0 ? nb.profile.map((p) => `- ${p}`).join("\n") : "(暂无)"}`,
      `【居民手动备忘（只读参考，不要重复照搬）】\n${userNotes.length > 0 ? userNotes.map((n) => `- ${n.text}`).join("\n") : "(暂无)"}`,
      `【近期观察日志】\n${diaryNotes.length > 0 ? diaryNotes.map((n) => `- [${n.date}] ${n.text}`).join("\n") : "(暂无)"}`,
      `【近期行为线索】\n常开应用：${topApps || "无"}；常听歌曲：${topSongs || "无"}；近期项目：${topProjs || "无"}；熬夜连击：${nb.stats.lateNightStreak}晚；轮盘战绩：居民${nb.roulette.wins}胜/小子${nb.roulette.losses}胜。`,
      `【近期流水记录】\n${otherAutoNotes.slice(-8).map((n) => `- [${n.date}] ${n.text}`).join("\n") || "(暂无)"}`
    ].join("\n\n");

    const systemPrompt = [
      "你是「避难所小子 (Pip-Boy)」的终端记忆整理器。请把零散日志与行为线索蒸馏成精炼、稳定、无矛盾的【居民长期档案】。",
      "规则：",
      "1) 只提炼值得跨周/跨月记住的稳定特征（音乐品味、作息习惯、偏好、性格印象、高频互动趣事），丢弃一次性流水账。",
      "2) 严格忠于事实，禁止脑补未提供的行为细节（例如绝对不要把几次播放次数擅自臆测成「单曲循环」或「每天必听」）。",
      "3) 合并语义重复项；如果新旧印象冲突，以较新的为准；不要照抄【居民手动备忘】里已经固定的条款。",
      "4) 输出严格 JSON：{\"profile\": [\"...\", \"...\"]}，最多 6 条，每条 8~36 字，用自然简洁的中文，绝不提「程序员/码农/搬砖」。",
      "5) 如果实在没有值得长期沉淀的特征，返回 {\"profile\": []}。"
    ].join("\n");

    recentInternalCalls.push({ atMs: Date.now(), modelHint: model });
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": "pipi-boy-pet/1.0",
      "X-Pipi-Boy-Internal": "1"
    };
    if (cfg.apiKey) headers["Authorization"] = `Bearer ${cfg.apiKey}`;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    let distilledProfile: string[] = [];
    try {
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers,
        signal: ctrl.signal,
        body: JSON.stringify({
          model,
          max_tokens: 320,
          temperature: 0.35,
          reasoning_effort: "none",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: payloadLines }
          ]
        })
      });
      if (res.ok) {
        const data: any = await res.json();
        const raw = String(data?.choices?.[0]?.message?.content || "");
        distilledProfile = parseConsolidatedProfile(raw);
      }
    } catch {
      // Fall back gracefully to deterministic GC result
    } finally {
      clearTimeout(timer);
    }

    if (distilledProfile.length > 0) {
      // Keep the newest 2 diary notes for fresh short-term texture; archive older ones that are now distilled!
      const olderDiaryIds = diaryNotes.length > 2 ? diaryNotes.slice(0, diaryNotes.length - 2).map((n) => n.id) : [];
      const applied = applyConsolidatedProfile(distilledProfile, olderDiaryIds, gcParts);
      lastAutoConsolidateAt = Date.now();
      resetLlmSession();
      const updated = getNotebook();
      return {
        ok: true,
        gc,
        distilled: true,
        profileCount: applied.profileCount,
        prunedDiary: applied.prunedDiary,
        summary: updated.maintenance.lastSummary
      };
    }

    if (gcChanged) resetLlmSession();
    return {
      ok: true,
      gc,
      distilled: false,
      profileCount: nb.profile.length,
      prunedDiary: 0,
      summary: nb.maintenance.lastSummary || (gcParts.length > 0 ? gcParts.join(" · ") : "避难所日志很整洁，无需删减")
    };
  } finally {
    consolidationInFlight = false;
  }
}

export async function maybeAutoConsolidateMemory(cfg: LlmConfig): Promise<ConsolidationResult | null> {
  if (consolidationInFlight) return null;
  const now = Date.now();
  const nb = getNotebook();
  const today = new Date().toISOString().slice(0, 10);
  const localToday = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}`;
  const needDailyGc = nb.maintenance.lastGcDate !== localToday;
  const diaryCount = nb.notes.filter((n) => n.tag === "diary").length;
  const needDiaryDistill = cfg.enabled && diaryCount >= 6 && (now - lastAutoConsolidateAt >= 6 * 3600 * 1000);
  if (!needDailyGc && !needDiaryDistill) {
    void today;
    return null;
  }
  return consolidateMemoryNotebook(cfg, { force: false });
}

// Tier-2 Explicit User Quick-Chat: unlocks PET_TOOLS (tool_choice: "auto"), bounded to at most 1 tool round,
// and stays strictly append-only on the same sticky KV-cache session!
export async function chatWithTools(
  cfg: LlmConfig,
  ctx: LlmRuntimeContext,
  userText: string,
  executeTool: ToolExecutor
): Promise<ChatWithToolsResult> {
  const cleanInput = userText.trim().slice(0, 300);
  if (!cleanInput) {
    return { ok: false, line: null, toolActions: [], focusedWindow: false, error: "empty input" };
  }
  if (!cfg.enabled) {
    return { ok: false, line: null, toolActions: [], focusedWindow: false, error: "LLM 活人感引擎未开启" };
  }

  const now = Date.now();
  const base = resolveEndpoint(cfg);
  let model = (cfg.model || "").trim();
  if (!model) {
    const models = await fetchAvailableLlmModels(cfg);
    model = PREFERRED_FAST_MODELS.find((m) => models.includes(m)) || models[0] || "auto/claude-haiku-5-5";
  }

  const session = ensureStickySession(model, base, now, cfg);
  const wasWarmTurn = session.turns > 0;
  const deltasToAttach = pendingMemoryDeltas.slice();
  const userContent = buildCompactEventMessage(
    { ...ctx, eventType: "居民主动找避难所小子说话", eventDetail: cleanInput },
    deltasToAttach
  );

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "pipi-boy-pet/1.0",
    "X-Session-Id": session.id,
    "X-Pipi-Boy-Internal": "1"
  };
  if (cfg.apiKey) headers["Authorization"] = `Bearer ${cfg.apiKey}`;

  const callCompletion = async (
    messages: ChatMessage[],
    toolChoice: "auto" | "none",
    maxTokens = 160,
    warmFlag = wasWarmTurn
  ) => {
    recentInternalCalls.push({ atMs: Date.now(), modelHint: model });
    const send = async (withExtras: boolean) => {
      const body: Record<string, unknown> = {
        model,
        max_tokens: maxTokens,
        temperature: 0.85,
        messages
      };
      if (withExtras) {
        body.tools = PET_TOOLS;
        body.tool_choice = toolChoice;
        body.prompt_cache_key = session.id;
        body.reasoning_effort = "none";
      } else if (toolChoice === "auto") {
        body.tools = PET_TOOLS;
        body.tool_choice = "auto";
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      const t0 = Date.now();
      try {
        const res = await fetch(`${base}/chat/completions`, {
          method: "POST",
          headers,
          signal: ctrl.signal,
          body: JSON.stringify(body)
        });
        return { res, latencyMs: Date.now() - t0 };
      } finally {
        clearTimeout(timer);
      }
    };
    let { res, latencyMs } = await send(true);
    if (res.status === 400) {
      ({ res, latencyMs } = await send(false));
    }
    if (!res.ok) return null;
    const data: any = await res.json();
    recordUsageTelemetry(data?.usage, latencyMs, warmFlag);
    return data;
  };

  try {
    const turn1Messages: ChatMessage[] = [...session.messages, { role: "user", content: userContent }];
    const data1 = await callCompletion(turn1Messages, "auto", 160, wasWarmTurn);
    if (!data1) {
      return { ok: false, line: null, toolActions: [], focusedWindow: false, error: "LLM 未响应" };
    }

    const msg1 = data1?.choices?.[0]?.message;
    const rawToolCalls = Array.isArray(msg1?.tool_calls) ? msg1.tool_calls : [];

    // Case A: Pure chat reply (no tool needed)
    if (rawToolCalls.length === 0) {
      const cleaned = cleanGeneratedLine(String(msg1?.content || ""));
      if (!cleaned) {
        return { ok: false, line: null, toolActions: [], focusedWindow: false, error: "空回复" };
      }
      session.messages.push({ role: "user", content: userContent });
      session.messages.push({ role: "assistant", content: cleaned });
      session.turns += 1;
      session.lastUsedAt = Date.now();
      if (deltasToAttach.length > 0) {
        pendingMemoryDeltas = pendingMemoryDeltas.slice(deltasToAttach.length);
      }
      recordSpokenLine(cleaned);
      return { ok: true, line: cleaned, toolActions: [], focusedWindow: false };
    }

    // Case B: Bounded 1-round tool execution (max 3 tool calls in one turn, never loops!)
    const boundedCalls = rawToolCalls.slice(0, 3);
    const normalizedCalls = boundedCalls.map((tc: any, idx: number) => ({
      id: String(tc?.id || `call_${Date.now()}_${idx}`),
      type: "function" as const,
      function: {
        name: String(tc?.function?.name || ""),
        arguments: typeof tc?.function?.arguments === "string"
          ? tc.function.arguments
          : JSON.stringify(tc?.function?.arguments || {})
      }
    }));

    const toolActions: ToolActionSummary[] = [];
    const toolResultMessages: ChatMessage[] = [];
    let focusedWindow = false;

    for (const tc of normalizedCalls) {
      let parsedArgs: Record<string, any> = {};
      try {
        parsedArgs = JSON.parse(tc.function.arguments || "{}");
      } catch {
        parsedArgs = {};
      }
      const res = await executeTool(tc.function.name, parsedArgs);
      toolActions.push(res);
      if (res.focusedWindow) focusedWindow = true;
      toolResultMessages.push({
        role: "tool",
        tool_call_id: tc.id,
        content: JSON.stringify({ ok: res.ok, summary: res.summary })
      });
    }

    const assistantToolMsg: ChatMessage = {
      role: "assistant",
      content: msg1?.content ? String(msg1.content) : null,
      tool_calls: normalizedCalls
    };

    const turn2Messages: ChatMessage[] = [
      ...turn1Messages,
      assistantToolMsg,
      ...toolResultMessages
    ];

    // Final 1-sentence confirmation reply: keep tool_choice:"auto" so KV-cache prefix stays 100% unified (never split!),
    // while our server-side loop terminates strictly after this single reply!
    const data2 = await callCompletion(turn2Messages, "auto", 80, true);
    let finalLine = cleanGeneratedLine(String(data2?.choices?.[0]?.message?.content || ""));
    if (!finalLine) {
      finalLine = toolActions.map((a) => a.summary).filter(Boolean).join("，") || "搞定啦～🍷";
    }

    // Strictly append-only commit to sticky session so next turn stays 93%+ KV-cached!
    session.messages.push({ role: "user", content: userContent });
    session.messages.push(assistantToolMsg);
    for (const tm of toolResultMessages) session.messages.push(tm);
    session.messages.push({ role: "assistant", content: finalLine });
    session.turns += 1;
    session.lastUsedAt = Date.now();
    if (deltasToAttach.length > 0) {
      pendingMemoryDeltas = pendingMemoryDeltas.slice(deltasToAttach.length);
    }
    recordSpokenLine(finalLine);

    return { ok: true, line: finalLine, toolActions, focusedWindow };
  } catch (err) {
    return { ok: false, line: null, toolActions: [], focusedWindow: false, error: String(err) };
  }
}

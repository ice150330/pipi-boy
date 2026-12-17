import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ServerWebSocket } from "bun";
import { focusHerdrPane, pollHerdrAgents, type HerdrAgentSnapshot } from "./herdr.ts";
import { pollT3Code } from "./t3code.ts";
import { classifyTrack, controlPlayer, pollNowPlaying, type NowPlayingInfo } from "./music.ts";
import { pollSystemHealth, type SystemHealthSnapshot } from "./system.ts";
import {
  pollMagpieLowQuotas,
  pollMagpieRecentUsage,
  pollMagpieTodaySummary,
  probeMagpieStatus,
  type MagpieStatusSnapshot
} from "./magpie.ts";
import {
  addMemoryNote,
  clearMemoryNotes,
  deleteMemoryNote,
  deleteProfileItem,
  evaluateAchievements,
  getNotebook,
  recordCocktailOrder,
  recordCommit,
  recordDrink,
  recordError,
  recordFocusedApp,
  recordModelUse,
  recordPat,
  recordProject,
  recordRouletteDecision,
  recordRouletteResult,
  recordSeenGif,
  recordSeenGifs,
  recordSoberUp,
  recordSongPlay,
  recordSpokenLine,
  unlockAllGalleryGifs
} from "./memory.ts";
import {
  ACHIEVEMENTS,
  COCKTAILS,
  GALLERY_BY_FILE,
  GALLERY_CATALOG,
  ROULETTE_ITEMS,
  applyUserRouletteDrink,
  applyUserRouletteItem,
  createRouletteMatch,
  getCocktail,
  stepPetRouletteTurn,
  type RouletteItemType,
  type RouletteMatchState
} from "./bar.ts";
import {
  chatWithTools,
  consolidateMemoryNotebook,
  fetchAvailableLlmModels,
  generateLivingLine,
  getLlmCacheStats,
  isRecentInternalLlmCall,
  maybeAutoConsolidateMemory,
  maybeReflectWarmSession,
  queueLlmMemoryDelta,
  reflectIntoNotebook,
  resetLlmSession,
  type LlmConfig,
  type ToolActionSummary
} from "./llm.ts";

const ROOT = (process.env.PIPI_BOY_RESOURCES_DIR || process.env.FAN_SOULE_RESOURCES_DIR)
  ? path.resolve((process.env.PIPI_BOY_RESOURCES_DIR || process.env.FAN_SOULE_RESOURCES_DIR)!)
  : path.resolve(import.meta.dir, "..");
const DATA_DIR = (process.env.PIPI_BOY_DATA_DIR || process.env.FAN_SOULE_DATA_DIR)
  ? path.resolve((process.env.PIPI_BOY_DATA_DIR || process.env.FAN_SOULE_DATA_DIR)!)
  : path.join(ROOT, "config");
fs.mkdirSync(DATA_DIR, { recursive: true });
const CONFIG_PATH = path.join(ROOT, "config", "states.json");
const USER_SETTINGS_PATH = path.join(DATA_DIR, "user-settings.json");
const BAC_STATE_PATH = path.join(DATA_DIR, "bac-state.json");
const LAUNCH_AGENT_PATH = path.join(os.homedir(), "Library", "LaunchAgents", "dev.pipi-boy.agent.plist");
const WEB_DIR = path.join(ROOT, "web");
const ASSETS_DIR = path.join(ROOT, "assets");

const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
const PORT = Number(process.env.PIPI_BOY_PORT || process.env.FAN_SOULE_PORT || config.port || 19528);

export interface UserSettings {
  anchorMode: "focused" | "kitty" | "edge_right" | "dock_bottom" | "free";
  windowEdge: "auto" | "top" | "bottom" | "right";
  windowXRatio: number;
  windowRightYRatio: number;
  fullscreenPolicy: "bottom_peek" | "side_peek" | "hide";
  scale: number;
  wigglePatrol: boolean;
  crawlSpeed: number;
  crawlIntervalSec: number;
  wiggleGifs: string[];
  dragEffects: boolean;
  musicEnabled: boolean;
  musicGrooveIntensity: number;
  musicIdleGifs: string[];
  musicHypeGifs: string[];
  appSceneSync: boolean;
  magpieEnabled: boolean;
  llmEnabled: boolean;
  llmModel: string;
  llmBaseUrl: string;
  llmApiKey: string;
  bubblesEnabled: boolean;
  hideFromScreenShare: boolean;
  systemAlertsEnabled: boolean;
  physicalSensorsEnabled: boolean;
  bossHotkey: string;
  chatHotkey: string;
  jumpHotkey: string;
  sedentaryMinutes: number;
  longThinkingSeconds: number;
  launchAtLogin: boolean;
}

const VALID_WIGGLE_GIFS = new Set(["pip_57.gif", "pip_58.gif", "pip_51.gif", "pip_00.gif"]);
const VALID_MUSIC_IDLE_GIFS = new Set(["pip_26.gif", "pip_18.gif", "pip_19.gif", "pip_33.gif", "pip_39.gif", "pip_17.gif"]);
const VALID_MUSIC_HYPE_GIFS = new Set(["pip_28.gif", "pip_08.gif", "pip_50.gif", "pip_29.gif", "pip_26.gif", "pip_01.gif"]);

const DEFAULT_SETTINGS: UserSettings = {
  anchorMode: "focused",
  windowEdge: "auto",
  windowXRatio: 1.0,
  windowRightYRatio: 0.42,
  fullscreenPolicy: "bottom_peek",
  scale: 1.0,
  wigglePatrol: false,
  crawlSpeed: 48,
  crawlIntervalSec: 45,
  wiggleGifs: ["pip_57.gif", "pip_58.gif"],
  dragEffects: true,
  musicEnabled: true,
  musicGrooveIntensity: 1.0,
  musicIdleGifs: ["pip_26.gif", "pip_18.gif"],
  musicHypeGifs: ["pip_26.gif", "pip_08.gif", "pip_28.gif", "pip_50.gif"],
  appSceneSync: true,
  magpieEnabled: true,
  llmEnabled: true,
  llmModel: "auto/claude-haiku-5-5",
  llmBaseUrl: "",
  llmApiKey: "",
  bubblesEnabled: true,
  hideFromScreenShare: true,
  systemAlertsEnabled: true,
  physicalSensorsEnabled: true,
  bossHotkey: "Cmd+Shift+.",
  chatHotkey: "Opt+Shift+Space",
  jumpHotkey: "Cmd+.",
  sedentaryMinutes: Number(config.sedentaryMinutes || 45),
  longThinkingSeconds: Number(config.longThinkingSeconds || 45),
  launchAtLogin: false
};

function isLaunchAgentInstalled(): boolean {
  return fs.existsSync(LAUNCH_AGENT_PATH);
}

function setLaunchAgent(enabled: boolean): boolean {
  try {
    if (enabled) {
      fs.mkdirSync(path.dirname(LAUNCH_AGENT_PATH), { recursive: true });
      const appPath = (process.env.PIPI_BOY_APP_PATH || process.env.FAN_SOULE_APP_PATH)?.trim();
      const logDir = appPath
        ? path.join(os.homedir(), "Library", "Logs", "PipiBoy")
        : path.join(ROOT, "build");
      fs.mkdirSync(logDir, { recursive: true });
      const programArgs = appPath
        ? `    <string>/usr/bin/open</string>\n    <string>-a</string>\n    <string>${appPath}</string>`
        : `    <string>/bin/bash</string>\n    <string>${path.join(ROOT, "bin", "pipi-boy")}</string>\n    <string>start</string>`;
      const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>dev.pipi-boy.agent</string>
  <key>ProgramArguments</key>
  <array>
${programArgs}
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${path.join(logDir, "launchd.out.log")}</string>
  <key>StandardErrorPath</key>
  <string>${path.join(logDir, "launchd.err.log")}</string>
</dict>
</plist>
`;
      fs.writeFileSync(LAUNCH_AGENT_PATH, plist, "utf8");
      return true;
    } else {
      if (fs.existsSync(LAUNCH_AGENT_PATH)) {
        fs.unlinkSync(LAUNCH_AGENT_PATH);
      }
      return false;
    }
  } catch {
    return isLaunchAgentInstalled();
  }
}

function loadUserSettings(): UserSettings {
  let saved: Partial<UserSettings> = {};
  try {
    if (fs.existsSync(USER_SETTINGS_PATH)) {
      saved = JSON.parse(fs.readFileSync(USER_SETTINGS_PATH, "utf8"));
    }
  } catch {
    saved = {};
  }
  const merged: UserSettings = {
    ...DEFAULT_SETTINGS,
    ...saved,
    launchAtLogin: isLaunchAgentInstalled()
  };
  const filteredWiggle = Array.isArray(merged.wiggleGifs)
    ? merged.wiggleGifs.filter((g) => VALID_WIGGLE_GIFS.has(g))
    : [];
  merged.wiggleGifs = filteredWiggle.length > 0 ? filteredWiggle : [...DEFAULT_SETTINGS.wiggleGifs];
  const filteredMusicIdle = Array.isArray(merged.musicIdleGifs)
    ? merged.musicIdleGifs.filter((g) => VALID_MUSIC_IDLE_GIFS.has(g))
    : [];
  merged.musicIdleGifs = filteredMusicIdle.length > 0 ? filteredMusicIdle : [...DEFAULT_SETTINGS.musicIdleGifs];
  const filteredMusicHype = Array.isArray(merged.musicHypeGifs)
    ? merged.musicHypeGifs.filter((g) => VALID_MUSIC_HYPE_GIFS.has(g))
    : [];
  merged.musicHypeGifs = filteredMusicHype.length > 0 ? filteredMusicHype : [...DEFAULT_SETTINGS.musicHypeGifs];
  return merged;
}

function saveUserSettings(patch: Partial<UserSettings>): UserSettings {
  const prevLaunch = userSettings.launchAtLogin;
  const next: UserSettings = {
    ...userSettings,
    ...patch
  };
  next.scale = Math.min(1.5, Math.max(0.6, Number(next.scale || 1.0)));
  if (next.windowEdge !== "auto" && next.windowEdge !== "top" && next.windowEdge !== "bottom" && next.windowEdge !== "right") {
    next.windowEdge = "auto";
  }
  next.windowXRatio = Math.min(1.0, Math.max(0.0, Number(next.windowXRatio ?? 1.0)));
  next.windowRightYRatio = Math.min(0.88, Math.max(0.05, Number(next.windowRightYRatio ?? 0.42)));
  next.crawlSpeed = Math.min(140, Math.max(24, Number(next.crawlSpeed || 48)));
  next.crawlIntervalSec = Math.min(180, Math.max(10, Number(next.crawlIntervalSec || 45)));
  next.musicGrooveIntensity = Math.min(1.6, Math.max(0, Number(next.musicGrooveIntensity ?? 1.0)));
  next.sedentaryMinutes = Math.min(180, Math.max(5, Number(next.sedentaryMinutes || 45)));
  next.longThinkingSeconds = Math.min(180, Math.max(10, Number(next.longThinkingSeconds || 45)));
  next.llmEnabled = next.llmEnabled !== false;
  next.llmModel = String(next.llmModel ?? DEFAULT_SETTINGS.llmModel).trim() || DEFAULT_SETTINGS.llmModel;
  next.llmBaseUrl = String(next.llmBaseUrl ?? "").trim();
  next.llmApiKey = String(next.llmApiKey ?? "").trim();
  next.bossHotkey = typeof next.bossHotkey === "string"
    ? next.bossHotkey.trim().slice(0, 40)
    : DEFAULT_SETTINGS.bossHotkey;
  next.chatHotkey = typeof next.chatHotkey === "string"
    ? next.chatHotkey.trim().slice(0, 40)
    : DEFAULT_SETTINGS.chatHotkey;
  next.jumpHotkey = typeof next.jumpHotkey === "string"
    ? next.jumpHotkey.trim().slice(0, 40)
    : DEFAULT_SETTINGS.jumpHotkey;
  const cleanedWiggle = Array.isArray(next.wiggleGifs)
    ? next.wiggleGifs.filter((g) => VALID_WIGGLE_GIFS.has(g))
    : [];
  next.wiggleGifs = cleanedWiggle.length > 0 ? cleanedWiggle : [...DEFAULT_SETTINGS.wiggleGifs];
  const cleanedMusicIdle = Array.isArray(next.musicIdleGifs)
    ? next.musicIdleGifs.filter((g) => VALID_MUSIC_IDLE_GIFS.has(g))
    : [];
  next.musicIdleGifs = cleanedMusicIdle.length > 0 ? cleanedMusicIdle : [...DEFAULT_SETTINGS.musicIdleGifs];
  const cleanedMusicHype = Array.isArray(next.musicHypeGifs)
    ? next.musicHypeGifs.filter((g) => VALID_MUSIC_HYPE_GIFS.has(g))
    : [];
  next.musicHypeGifs = cleanedMusicHype.length > 0 ? cleanedMusicHype : [...DEFAULT_SETTINGS.musicHypeGifs];
  if (typeof patch.launchAtLogin === "boolean" && patch.launchAtLogin !== prevLaunch) {
    next.launchAtLogin = setLaunchAgent(patch.launchAtLogin);
  }
  userSettings = next;
  musicEnabled = next.musicEnabled;
  fs.writeFileSync(USER_SETTINGS_PATH, JSON.stringify(next, null, 2), "utf8");
  return next;
}

let userSettings: UserSettings = loadUserSettings();

interface AgentRecord {
  id: string;
  label: string;
  source: string;
  status: "idle" | "working" | "blocked" | "done" | "error";
  detail?: string;
  startedWorkingAt?: number;
  lastUpdatedAt: number;
  contextPct?: number;
  focused?: boolean;
  fromHerdr?: boolean;
  fromMagpie?: boolean;
  gif: string;
}

interface AnimStep {
  mood: string;
  gif: string;
  durationMs: number;
  oneShot?: boolean;
}

export interface JumpTarget {
  id: string;
  label: string;
  reason: "done" | "blocked" | "error";
  appHints: string[];
  bundleId?: string;
  titleHint?: string;
  herdrPaneId?: string;
  createdAt: number;
  expiresAt: number;
}

interface PetSnapshot {
  mood: string;
  gif: string;
  animSeq: number;
  isOneShot: boolean;
  bac: number;
  drunkTier: "sober" | "tipsy" | "drunk" | "lifewater";
  contextPct: number | null;
  codingMinutes: number;
  ethanolWarning: boolean;
  memeCard: { file: string; tag: string } | null;
  wiggleActive: boolean;
  wiggleMessage: string;
  clones: Array<{
    id: string;
    label: string;
    status: string;
    detail?: string;
    gif: string;
  }>;
  herdrConnected: boolean;
  totalTokensToday: number;
  music: {
    enabled: boolean;
    playing: boolean;
    app: string;
    title: string;
    artist: string;
    genre: string;
    vibe: string;
    bpm: number;
  };
  focusedApp: {
    name: string;
    scene: string;
  };
  magpie: MagpieStatusSnapshot;
  timer: {
    active: boolean;
    label: string;
    remainingSec: number;
    totalSec: number;
  };
  system: SystemHealthSnapshot;
  jumpTarget: JumpTarget | null;
  settings: UserSettings;
}

const clients = new Set<ServerWebSocket<unknown>>();
const agents = new Map<string, AgentRecord>();
const lastHerdrCompletionSeq = new Map<string, number>();

let currentMood = "idle_sober";
let currentGif = "pip_33.gif";
let animSeq = 1;
let currentIsOneShot = false;
let overrideMood: string | null = null;
let overrideUntil = 0;
let seqToken = 0;
let seqTimer: ReturnType<typeof setTimeout> | null = null;

let bac = 0;
let totalTokensToday = 0;
let latestContextPct: number | null = null;
let errorStreak = 0;
let ethanolAlerted = false;
let ethanolToastUntil = 0;
let activeMemeCard: { file: string; tag: string; until: number } | null = null;
let activeRoulette: RouletteMatchState | null = null;
let bacSaveTimer: ReturnType<typeof setTimeout> | null = null;

function showMemeCard(file: string, tag: string, durationMs = 6800) {
  activeMemeCard = { file, tag, until: Date.now() + durationMs };
  recordSeenGif(file);
  if (file === "pip_62.gif") {
    ethanolToastUntil = Math.max(ethanolToastUntil, Date.now() + durationMs);
  }
}

function getActiveMemeCard(): { file: string; tag: string } | null {
  const now = Date.now();
  if (activeMemeCard && now < activeMemeCard.until) {
    return { file: activeMemeCard.file, tag: activeMemeCard.tag };
  }
  activeMemeCard = null;
  if (now < ethanolToastUntil) {
    return { file: "pip_62.gif", tag: "☢️ 核子可乐·量子 99.5% · 快扎消辐宁!" };
  }
  return null;
}

function checkAndAnnounceAchievements(delayMs = 2400) {
  const unlocked = evaluateAchievements();
  if (unlocked.length === 0) return [];
  const first = unlocked[0];
  setTimeout(() => {
    broadcast({
      type: "bubble",
      text: `🏆 解锁避难所成就「${first.icon} ${first.title}」— ${first.desc}`,
      tone: "success",
      durationMs: 5600
    });
  }, delayMs);
  return unlocked;
}

function orderCocktail(cocktailId: string, options: { silent?: boolean; source?: string } = {}) {
  const recipe = getCocktail(cocktailId);
  if (!recipe) return { ok: false as const, error: "未知补给项目" };

  ensureTodayStats();
  if (recipe.isSober) {
    bac = 0;
    errorStreak = 0;
    ethanolAlerted = false;
    ethanolToastUntil = 0;
    activeMemeCard = null;
    lifewaterEnteredAt = 0;
    lastDrunkTier = "sober";
    codingSeconds = 0;
    wiggleActive = false;
    wiggleSnoozeUntil = 0;
    scheduleSaveBacState();
    recordSoberUp();
  } else if (recipe.isLifeWater) {
    dailyStats.lifeWaterShots += 1;
    addBac(recipe.bacDelta, true);
    ethanolToastUntil = Date.now() + 6800;
    if (bac >= 90) {
      ethanolAlerted = true;
      lifewaterEnteredAt = Date.now();
    }
    recordDrink(true);
    recordCocktailOrder(recipe.id);
  } else {
    dailyStats.drinks += 1;
    addBac(recipe.bacDelta, true);
    recordDrink(false);
    recordCocktailOrder(recipe.id);
  }

  if (recipe.memeFile && recipe.memeTag) {
    showMemeCard(recipe.memeFile, recipe.memeTag, 6800);
  }

  playSequence(recipe.sequence);
  recordSeenGifs(recipe.sequence.map((s) => s.gif));

  const fallback = pick(recipe.fallbackLines, `${recipe.emoji} ${recipe.name}，干杯！`);
  if (!options.silent) {
    speakLiving(
      recipe.llmEvent,
      `${recipe.llmHint}（当前辐射值 ${Math.round(bac)}%）`,
      fallback,
      recipe.tone,
      recipe.isLifeWater ? 6500 : 5200
    );
  }

  const newlyUnlocked = checkAndAnnounceAchievements(2800);
  broadcastSnapshot();
  return {
    ok: true as const,
    cocktail: recipe,
    bac: Math.round(bac * 10) / 10,
    newlyUnlocked
  };
}

function buildGalleryPayload() {
  const nb = getNotebook();
  const seenSet = new Set(nb.collection.seenGifs);
  const items = GALLERY_CATALOG.map((item) => ({
    ...item,
    unlocked: seenSet.has(item.file)
  }));
  const achievements = ACHIEVEMENTS.map((a) => ({
    ...a,
    unlocked: Boolean(nb.collection.achievements[a.id]),
    unlockedAt: nb.collection.achievements[a.id] || ""
  }));
  return {
    totalCount: items.length,
    unlockedCount: items.filter((i) => i.unlocked).length,
    items,
    achievements,
    unlockedAchievementCount: achievements.filter((a) => a.unlocked).length,
    cocktails: COCKTAILS.map((c) => ({
      id: c.id,
      name: c.name,
      emoji: c.emoji,
      subtitle: c.subtitle,
      bacDelta: c.bacDelta,
      orderedCount: nb.collection.orderedCocktails[c.id] || 0,
      memeFile: c.memeFile || null
    })),
    roulette: nb.roulette
  };
}

function sanitizeRouletteForClient(m: RouletteMatchState | null) {
  if (!m) return null;
  const remaining = m.chamber.slice(m.cursor);
  const remLive = remaining.filter((s) => s.kind === "live").length;
  const remBlank = remaining.length - remLive;
  return {
    id: m.id,
    active: m.active,
    round: m.round,
    turn: m.turn,
    winner: m.winner,
    userHp: m.userHp,
    petHp: m.petHp,
    maxHp: m.maxHp,
    doubleActive: m.doubleActive,
    peekedResult: m.peekedResult,
    cursor: m.cursor,
    remainingTotal: remaining.length,
    remainingLive: remLive,
    remainingBlank: remBlank,
    chamber: m.chamber.map((s, idx) => ({
      index: idx,
      consumed: Boolean(s.consumed),
      revealed: Boolean(s.revealed || !m.active),
      kind: (s.consumed || s.revealed || !m.active) ? s.kind : "unknown",
      drinkName: (s.consumed || s.revealed || !m.active) ? s.drinkName : "神秘酒杯",
      drinkEmoji: (s.consumed || s.revealed || !m.active) ? s.drinkEmoji : "🍸"
    })),
    userItems: m.userItems.map((id) => ROULETTE_ITEMS[id]),
    petItemCount: m.petItems.length,
    petGif: m.petGif,
    petLine: m.petLine,
    lastOutcome: m.lastOutcome,
    logs: m.logs.slice(0, 18),
    bac: Math.round(bac * 10) / 10
  };
}

function drunkTier(val = bac): "sober" | "tipsy" | "drunk" | "lifewater" {
  if (val >= 90) return "lifewater";
  if (val >= 70) return "drunk";
  if (val >= 35) return "tipsy";
  return "sober";
}

function scheduleSaveBacState() {
  if (bacSaveTimer) return;
  bacSaveTimer = setTimeout(() => {
    bacSaveTimer = null;
    try {
      ensureTodayStats();
      fs.writeFileSync(
        BAC_STATE_PATH,
        JSON.stringify({
          savedAt: Date.now(),
          bac: Math.round(bac * 10) / 10,
          dailyStats
        }, null, 2),
        "utf8"
      );
    } catch {
      // ignore disk errors
    }
  }, 1500);
}

function loadBacState() {
  try {
    if (!fs.existsSync(BAC_STATE_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(BAC_STATE_PATH, "utf8"));
    const savedBac = Number(raw?.bac || 0);
    const savedAt = Number(raw?.savedAt || Date.now());
    const elapsedMin = Math.max(0, (Date.now() - savedAt) / 60000);
    const offlineDecay = elapsedMin * (config.bac?.decayPerMinute ?? 1.8);
    bac = Math.min(99.5, Math.max(0, Math.round((savedBac - offlineDecay) * 10) / 10));
    lastDrunkTier = drunkTier();
    lifewaterEnteredAt = bac >= 90 ? Date.now() : 0;
    if (bac >= (config.bac?.ethanolThreshold ?? 85)) {
      ethanolAlerted = true;
    }
    if (raw?.dailyStats && raw.dailyStats.date === todayKey()) {
      dailyStats = {
        ...dailyStats,
        ...raw.dailyStats,
        songs: raw.dailyStats.songs || {}
      };
    }
  } catch {
    // ignore corrupt state file
  }
}
let lateNightAlertedHour = -1;
let herdrConnected = false;
let activeJumpTarget: JumpTarget | null = null;
const lastHerdrBlockedSet = new Set<string>();

function inferAppHintsForAgent(agentOrSource: string, explicitApp?: string): string[] {
  const hints: string[] = [];
  if (explicitApp && explicitApp.trim()) {
    hints.push(explicitApp.trim());
  }
  const low = String(agentOrSource || "").toLowerCase();
  if (low.includes("t3code") || low.includes("t3 code") || low === "t3") {
    hints.push("T3 Code (Beta)", "T3 Code");
  } else if (low.includes("antigravity") || low === "agy" || low.includes("agy-cli")) {
    hints.push("Antigravity");
  } else if (low.includes("cursor")) {
    hints.push("Cursor");
  } else if (low.includes("windsurf")) {
    hints.push("Windsurf");
  } else if (low.includes("vscode") || low === "code" || low.includes("copilot")) {
    hints.push("Visual Studio Code", "Code");
  } else if (low.includes("zed")) {
    hints.push("Zed");
  } else if (low.includes("xcode")) {
    hints.push("Xcode");
  } else if (low.includes("claude-desktop") || low === "claude desktop") {
    hints.push("Claude");
  } else if (
    low.includes("herdr") ||
    low.includes("kitty") ||
    low.includes("claude") ||
    low.includes("codex") ||
    low.includes("pi") ||
    low.includes("omp") ||
    low.includes("opencode") ||
    low.includes("gemini") ||
    low.includes("shell") ||
    low.includes("git") ||
    low.includes("terminal")
  ) {
    hints.push("kitty", "Ghostty", "WezTerm", "iTerm2", "Warp", "Terminal");
  } else if (agentOrSource.trim()) {
    hints.push(agentOrSource.trim());
  }
  return [...new Set(hints)];
}

let lastJumpTarget: JumpTarget | null = null;

function getActiveJumpTarget(): JumpTarget | null {
  if (!activeJumpTarget) return null;
  if (Date.now() >= activeJumpTarget.expiresAt) {
    activeJumpTarget = null;
    return null;
  }
  return activeJumpTarget;
}

function getRecentJumpTarget(maxAgeMs = 15 * 60 * 1000): JumpTarget | null {
  const active = getActiveJumpTarget();
  if (active) return active;
  if (lastJumpTarget && Date.now() - lastJumpTarget.createdAt <= maxAgeMs) {
    return lastJumpTarget;
  }
  return null;
}

function isFocusedOnAppHints(appHints: string[]): boolean {
  if (!focusedAppName || appHints.length === 0) return false;
  const cur = focusedAppName.toLowerCase();
  return appHints.some((h) => {
    const hl = h.toLowerCase();
    return cur === hl || cur.includes(hl) || hl.includes(cur);
  });
}

function armJumpTarget(params: {
  label: string;
  reason: "done" | "blocked" | "error";
  appHints: string[];
  bundleId?: string;
  titleHint?: string;
  herdrPaneId?: string;
  alreadyFocusedPane?: boolean;
  ttlMs?: number;
}) {
  if (params.appHints.length === 0 && !params.herdrPaneId) return;
  // Don't nag user to jump to the exact window/pane they are already looking at!
  if (params.herdrPaneId) {
    if (params.alreadyFocusedPane && isFocusedOnAppHints(params.appHints)) return;
  } else if (isFocusedOnAppHints(params.appHints)) {
    return;
  }

  const now = Date.now();
  activeJumpTarget = {
    id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    label: params.label.slice(0, 26),
    reason: params.reason,
    appHints: params.appHints,
    bundleId: params.bundleId,
    titleHint: params.titleHint ? params.titleHint.slice(0, 40) : undefined,
    herdrPaneId: params.herdrPaneId,
    createdAt: now,
    expiresAt: now + (params.ttlMs ?? 45000)
  };
  lastJumpTarget = activeJumpTarget;
}

// Magpie gateway auto-discovery & telemetry state
let magpieStatus: MagpieStatusSnapshot = {
  installed: false,
  connected: false,
  version: "",
  gatewayUrl: "",
  latestAgent: "",
  latestModel: "",
  todayCostUsd: 0,
  todayInputTokens: 0,
  todayOutputTokens: 0,
  lowQuotas: []
};
let magpieUsageSeeded = false;
const seenMagpieReqKeys = new Set<string>();
const alertedMagpieQuotas = new Set<string>();
let lastMagpieBubbleAt = 0;
let lastDirectBridgeTurnAt = 0;

// Anti-sedentary tracking
let codingSeconds = 0;
let lastActivityAt = Date.now();
let wiggleActive = false;
let wiggleMessage = "";
let wiggleSnoozeUntil = 0;

// Music integration state
let musicEnabled = userSettings.musicEnabled;
let musicState: NowPlayingInfo | null = null;
let musicMockUntil = 0;
let lastAnnouncedTrack = "";
let lastMusicBubbleAt = 0;
let musicPausedSinceAt = Date.now();

// Focused-app scene awareness, AFK sleep/wake & deep-flow protection
type AppScene = "coding" | "review" | "research" | "chat" | "browser" | "media" | "design_write" | "game" | "other";
let focusedAppName = "";
let focusedAppScene: AppScene = "other";
let lastSceneBubbleAt = 0;
let userIdleSec = 0;
let isUserAfk = false;
let isScreenLocked = false;
let lastUnlockGreetAt = 0;
let continuousTypingSec = 0;
let lastAutonomousSipAt = Date.now();
let lastDrunkTier: "sober" | "tipsy" | "drunk" | "lifewater" = drunkTier();
let lastTierTransitionAt = 0;
let lastDrunkAutonomyAt = Date.now();
let lastDrunkSpeechAt = 0;
let lifewaterEnteredAt = bac >= 90 ? Date.now() : 0;

function afkThresholdForTier(tier = drunkTier()): number {
  switch (tier) {
    case "lifewater": return 45;  // 99.5% life-water: passes out quickly when idle
    case "drunk":     return 85;  // drunk: easily nods off on the bar edge
    case "tipsy":     return 140; // tipsy: relaxes faster
    default:          return 180; // sober: normal 3 min AFK threshold
  }
}
// Lightweight bubble countdown timer
let activeTimer: { label: string; startedAt: number; endsAt: number; totalSec: number } | null = null;

// System health monitor (battery / network / headphones)
let sysHealth: SystemHealthSnapshot = { hasBattery: false, batteryPct: null, charging: false, onAC: true, online: true };
let lowBatteryAlerted = false;
let wasOffline = false;
let sysSeeded = false;
let lastHeadphoneAlertAt = 0;

// Daily Tavern Closing Receipt counters (auto-resets at midnight)
function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

let dailyStats = {
  date: todayKey(),
  activeSeconds: 0,
  drinks: 0,
  lifeWaterShots: 0,
  commits: 0,
  errors: 0,
  successes: 0,
  peakBac: 0,
  timersDone: 0,
  songs: {} as Record<string, { title: string; artist: string; count: number }>
};

function ensureTodayStats() {
  const k = todayKey();
  if (dailyStats.date !== k) {
    dailyStats = {
      date: k,
      activeSeconds: 0,
      drinks: 0,
      lifeWaterShots: 0,
      commits: 0,
      errors: 0,
      successes: 0,
      peakBac: 0,
      timersDone: 0,
      songs: {}
    };
  }
}

function buildDailyReceipt() {
  ensureTodayStats();
  const nb = getNotebook();
  const totalTokens = Math.max(totalTokensToday, magpieStatus.todayInputTokens + magpieStatus.todayOutputTokens);
  const activeMins = Math.max(Math.floor(dailyStats.activeSeconds / 60), Math.floor(codingSeconds / 60));

  // Top song today (fallback to notebook favorites)
  const todaySongs = Object.values(dailyStats.songs).sort((a, b) => b.count - a.count);
  const topSong = todaySongs[0] || (nb.habits.favoriteSongs[0] ? { title: nb.habits.favoriteSongs[0].title, artist: nb.habits.favoriteSongs[0].artist, count: nb.habits.favoriteSongs[0].plays } : null);

  // Top model from notebook or Magpie
  const modelEntries = Object.entries(nb.habits.favoriteModels || {}).sort((a, b) => b[1] - a[1]);
  const topModel = magpieStatus.latestModel || (modelEntries[0]?.[0] ?? "");

  // Top projects
  const topProjects = Object.entries(nb.habits.recentProjects || {})
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 3)
    .map(([name]) => name);

  // Compute fun Vault-Tec Duty Rank & stamp
  const hour = new Date().getHours();
  let rank = "👍 模范避难所居民";
  let stamp = "合格";
  let remark = "今天 S.P.E.C.I.A.L. 状态稳稳的，收工前记得喝杯纯净水早点休息！";
  if (dailyStats.lifeWaterShots > 0 || dailyStats.peakBac >= 90) {
    rank = "☢️ 发光海核子战神";
    stamp = "99.5%";
    remark = "今天直接拉满 99.5% 核子可乐·量子！辐射爆表但笑容依旧，今晚早点休整！";
  } else if (hour >= 0 && hour <= 4) {
    rank = "🌙 避难所深夜值班员";
    stamp = "宵禁";
    remark = "这么晚还在坚守终端，Pip-Boy 给你留着一盏暖灯，快换睡衣拿精神饱满 Buff 吧！";
  } else if (dailyStats.successes >= 5 && dailyStats.errors <= 2) {
    rank = "✨ V.A.T.S. 全绿神射手";
    stamp = "全绿";
    remark = "今天顺得离谱，全绿暴击！这份战绩已正式载入避难所光荣档案！";
  } else if (dailyStats.errors >= 5) {
    rank = "🔧 废土硬核排雷工兵";
    stamp = "硬核";
    remark = "今天排了不少硬核故障，虽然盖革表响过几次但全都稳稳顶住，敬你一瓶核子可乐！";
  } else if (totalTokens >= 200000 || magpieStatus.todayCostUsd >= 3) {
    rank = "🪙 瓶盖大亨级指挥官";
    stamp = "豪气";
    remark = "今天 Token 如聚变核心般澎湃，整座避难所的终端都在为你全速运转！";
  } else if (activeMins < 20) {
    rank = "🥤 惬意联邦漫步者";
    stamp = "惬意";
    remark = "今天节奏松弛有度～晒晒太阳喝瓶核子可乐，劳逸结合最健康！";
  }

  return {
    date: dailyStats.date,
    generatedAt: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }),
    totalDaysTogether: nb.stats.totalDays,
    activeMinutes: activeMins,
    totalTokens,
    todayCostUsd: magpieStatus.todayCostUsd,
    topModel: topModel ? topModel.split("/").pop() : "—",
    topProjects,
    commits: dailyStats.commits,
    successes: dailyStats.successes,
    errors: dailyStats.errors,
    drinks: dailyStats.drinks,
    lifeWaterShots: dailyStats.lifeWaterShots,
    timersDone: dailyStats.timersDone,
    peakBac: Math.round(Math.max(dailyStats.peakBac, bac)),
    topSong,
    recentNotes: nb.notes.slice(-3).reverse(),
    rank,
    stamp,
    remark
  };
}

function buildTimerSnapshot() {
  if (!activeTimer) {
    return { active: false, label: "", remainingSec: 0, totalSec: 0 };
  }
  const remainingSec = Math.max(0, Math.ceil((activeTimer.endsAt - Date.now()) / 1000));
  return {
    active: true,
    label: activeTimer.label,
    remainingSec,
    totalSec: activeTimer.totalSec
  };
}

let lastHeadpatAt = 0;

function isInDeepFlow(): boolean {
  // User has been actively typing/clicking continuously without pausing -> stay calm & non-intrusive!
  return userIdleSec < 4 && continuousTypingSec >= 18;
}

function classifyAppScene(appName: string, bundleId: string, title: string): AppScene {
  const hay = `${appName} ${bundleId}`.toLowerCase();
  const titleLow = title.toLowerCase();

  // Check if a browser tab is actually playing video / PR review / docs research
  const isBrowser = /\b(chrome|safari|arc|firefox|edge|brave|vivaldi|orion|zen|dia|chromium)\b/.test(hay) ||
    /com\.google\.chrome|com\.apple\.safari|company\.thebrowser\.browser|org\.mozilla\.firefox/.test(hay);
  if (isBrowser) {
    if (/(bilibili|哔哩哔哩|youtube|netflix|twitch|iqiyi|youku|爱奇艺|腾讯视频|抖音|douyin|斗鱼|虎牙)/.test(titleLow)) {
      return "media";
    }
    if (/(pull request|pr #|merge request|github\.com\/.*\/pull|gitlab|code review|diff)/.test(titleLow)) {
      return "review";
    }
    if (/(mdn|stack overflow|stackoverflow|documentation|docs\.|developer\.apple|readthedocs|man7|wikipedia|arxiv)/.test(titleLow)) {
      return "research";
    }
  }

  // Coding / terminals / IDEs (also detect PR review tabs inside IDE!)
  if (/\b(kitty|wezterm|iterm|terminal|ghostty|warp|alacritty|hyper|cursor|vscode|visual studio code|antigravity|windsurf|xcode|zed|neovide|sublime|nova|trae|intellij|pycharm|webstorm|goland|clion|android studio|t3 code|t3code)\b/.test(hay) ||
      /net\.kovidgoyal\.kitty|com\.microsoft\.vscode|com\.todesktop\.230313mzl4w4u92|com\.apple\.dt\.xcode|com\.jetbrains\.|com\.t3tools\.t3code/.test(hay)) {
    if (/(pull request|code review|diff)/.test(titleLow)) return "review";
    return "coding";
  }

  // Chat / messaging / email
  if (/\b(wechat|微信|feishu|lark|飞书|slack|discord|telegram|messages|信息|qq|dingtalk|钉钉|whatsapp|mail|邮件|spark|mimestream|line)\b/.test(hay) ||
      /xinwechat|bytedance\.feishu|electron\.lark|tinyspeck\.slackmacgap|hnc\.discord|ru\.keepcoder\.telegram|com\.apple\.mobilesms/.test(hay)) {
    return "chat";
  }

  // Media / video / music players
  if (/\b(iina|vlc|quicktime|infuse|potplayer|bilibili|spotify|music|音乐|neteasemusic|网易云|qqmusic|qq音乐|apple tv|plex|mpv|douyin)\b/.test(hay) ||
      /com\.apple\.music|com\.spotify\.client|com\.netease\.163music|com\.tencent\.qqmusic|com\.colliderli\.iina|org\.videolan\.vlc/.test(hay)) {
    return "media";
  }

  // Design / notes / writing / docs
  if (/\b(figma|sketch|photoshop|illustrator|premiere|after effects|blender|affinity|obsidian|notion|typora|bear|craft|pages|keynote|word|linear|notes|备忘录|freeform|logseq|roam)\b/.test(hay) ||
      /com\.figma\.desktop|md\.obsidian|notion\.id|com\.adobe\./.test(hay)) {
    return "design_write";
  }

  // Games
  if (/\b(steam|epic|league of legends|genshin|honkai|minecraft|balatro|factorio|hollow knight|stardew|hades|valorant|dota|cs2|cyberpunk)\b/.test(hay) ||
      /com\.valvesoftware\.steam/.test(hay)) {
    return "game";
  }

  if (isBrowser) return "browser";
  return "other";
}

function pick<T>(arr: T[], fallback: T): T {
  if (!Array.isArray(arr) || arr.length === 0) return fallback;
  return arr[Math.floor(Math.random() * arr.length)];
}

function gifForState(stateKey: string): string {
  if (stateKey === "music_rock") {
    return pick<string>(userSettings.musicHypeGifs, "pip_28.gif");
  }
  if (stateKey === "music_groove" || stateKey === "music_chill" || stateKey === "music_emo") {
    return pick<string>(userSettings.musicIdleGifs, "pip_26.gif");
  }
  return pick<string>(config.states[stateKey] || config.states.idle_sober, "pip_33.gif");
}

const recentLines = new Map<string, string[]>();

function lineFor(key: string, vars: Record<string, string | number> = {}): string {
  const pool: string[] = Array.isArray(config.lines[key]) ? config.lines[key] : [];
  if (pool.length === 0) return "";
  const history = recentLines.get(key) || [];
  const candidates = pool.filter((s) => !history.includes(s));
  const chosen = pick<string>(candidates.length > 0 ? candidates : pool, pool[0]);
  history.push(chosen);
  while (history.length > Math.min(3, Math.max(1, pool.length - 1))) {
    history.shift();
  }
  recentLines.set(key, history);
  let tpl = chosen;
  for (const [k, v] of Object.entries(vars)) {
    tpl = tpl.replaceAll(`{${k}}`, String(v));
  }
  return tpl;
}

function greetForTimeOfDay(): string {
  const h = new Date().getHours();
  if (h >= 6 && h < 12) return lineFor("greet_morning") || lineFor("greet");
  if (h >= 12 && h < 18) return lineFor("greet_afternoon") || lineFor("greet");
  if (h >= 18 && h < 24) return lineFor("greet_evening") || lineFor("greet");
  return lineFor("greet_night") || lineFor("greet");
}

function broadcast(payload: unknown) {
  const msg = JSON.stringify(payload);
  for (const ws of clients) {
    try {
      ws.send(msg);
    } catch {
      clients.delete(ws);
    }
  }
}

function sendBubble(text: string, tone: "normal" | "error" | "success" | "ethanol" = "normal", durationMs = 5200) {
  if (!text || !userSettings.bubblesEnabled) return;
  recordSpokenLine(text);
  broadcast({ type: "bubble", text, tone, durationMs });
}

function getLlmConfig(): LlmConfig {
  return {
    enabled: Boolean(userSettings.llmEnabled),
    baseUrl: String(userSettings.llmBaseUrl || ""),
    apiKey: String(userSettings.llmApiKey || ""),
    model: String(userSettings.llmModel || "auto/claude-haiku-5-5"),
    magpieUrl: magpieStatus.gatewayUrl || "http://127.0.0.1:3425"
  };
}

// Living speech helper: animations fire immediately (0ms lag); LLM crafts a fresh, memory-aware,
// BAC-flavored line asynchronously, falling back cleanly to local curated lines if offline/busy!
function speakLiving(
  eventType: string,
  eventDetail: string,
  fallbackText: string,
  tone: "normal" | "error" | "success" | "ethanol" = "normal",
  durationMs = 5200,
  bypassRateLimit = false
) {
  if (!userSettings.bubblesEnabled) return;
  if (!userSettings.llmEnabled) {
    if (fallbackText) sendBubble(fallbackText, tone, durationMs);
    return;
  }
  const playingSong = musicState?.playing && musicState.title
    ? (musicState.artist ? `${musicState.title} - ${musicState.artist}` : musicState.title)
    : "";

  void generateLivingLine(
    getLlmConfig(),
    {
      eventType,
      eventDetail,
      bac,
      mood: currentMood,
      focusedApp: focusedAppName,
      focusedScene: focusedAppScene,
      playingSong,
      codingMinutes: Math.floor(codingSeconds / 60),
      todayCostUsd: magpieStatus.todayCostUsd,
      latestModel: magpieStatus.latestModel
    },
    { bypassRateLimit }
  ).then((line) => {
    const finalLine = line || fallbackText;
    if (finalLine) {
      broadcast({ type: "bubble", text: finalLine, tone, durationMs });
      if (!line) recordSpokenLine(finalLine);
    }
  });
}

function markActivity() {
  lastActivityAt = Date.now();
}

function cancelSequence() {
  seqToken += 1;
  if (seqTimer) {
    clearTimeout(seqTimer);
    seqTimer = null;
  }
  currentIsOneShot = false;
}

// Play an ordered sequence of one-shot/hold animations, then seamlessly settle into the steady-state mood!
function playSequence(steps: AnimStep[]) {
  cancelSequence();
  if (steps.length === 0) {
    overrideMood = null;
    overrideUntil = 0;
    refreshMood(true);
    broadcastSnapshot();
    return;
  }
  const myToken = seqToken;
  const totalMs = steps.reduce((acc, s) => acc + Math.max(250, s.durationMs), 0);
  overrideUntil = Date.now() + totalMs + 100;

  const runStep = (idx: number) => {
    if (myToken !== seqToken) return;
    if (idx >= steps.length) {
      seqTimer = null;
      overrideMood = null;
      overrideUntil = 0;
      currentIsOneShot = false;
      refreshMood(true);
      broadcastSnapshot();
      return;
    }
    const step = steps[idx];
    overrideMood = step.mood;
    currentMood = step.mood;
    currentGif = step.gif;
    recordSeenGif(step.gif);
    currentIsOneShot = Boolean(step.oneShot);
    if (currentIsOneShot) {
      animSeq += 1;
    }
    broadcastSnapshot();
    seqTimer = setTimeout(() => runStep(idx + 1), Math.max(250, step.durationMs));
  };

  runStep(0);
}

function setMoodOverride(mood: string, durationMs: number, customGif?: string) {
  playSequence([{ mood, gif: customGif || gifForState(mood), durationMs, oneShot: false }]);
}

function addBac(delta: number, silentTier = false) {
  bac = Math.min(99.5, Math.max(0, bac + delta));
  ensureTodayStats();
  if (bac > dailyStats.peakBac) dailyStats.peakBac = bac;
  scheduleSaveBacState();
  checkEthanolThreshold();
  syncDrunkTierTransition(!silentTier);
}

function syncDrunkTierTransition(allowAnnounce: boolean) {
  const next = drunkTier();
  const now = Date.now();
  if (next === "lifewater") {
    if (lifewaterEnteredAt === 0) lifewaterEnteredAt = now;
  } else {
    lifewaterEnteredAt = 0;
  }

  if (next === lastDrunkTier) return;
  const prev = lastDrunkTier;
  lastDrunkTier = next;

  if (!allowAnnounce || isScreenLocked || isUserAfk || wiggleActive || seqTimer || isInDeepFlow()) return;
  if (now - lastTierTransitionAt < 90_000) return;

  if (prev === "sober" && next === "tipsy") {
    lastTierTransitionAt = now;
    playSequence([{ mood: "idle_tipsy", gif: "pip_35.gif", durationMs: 2200 }]);
    speakLiving("盖革计数器嘀嗒响起进入轻度辐射状态", `RADS 刚升到 ${Math.round(bac)}%，轻微发荧光但干劲满满`, lineFor("tier_to_tipsy"), "normal", 4600);
  } else if ((prev === "tipsy" || prev === "sober") && next === "drunk") {
    lastTierTransitionAt = now;
    playSequence([
      { mood: "dizzy", gif: "pip_12.gif", durationMs: 2200, oneShot: true },
      { mood: "idle_drunk", gif: "pip_46.gif", durationMs: 2000 }
    ]);
    speakLiving("辐射值飙升进入重度辐射状态", `RADS 刚升到 ${Math.round(bac)}%，开始发绿光并濒临触发书呆子之怒`, lineFor("tier_to_drunk"), "normal", 5000);
  } else if ((prev === "drunk" || prev === "lifewater") && next === "sober") {
    lastTierTransitionAt = now;
    playSequence([{ mood: "idle_sober", gif: "pip_34.gif", durationMs: 2000 }]);
    speakLiving("辐射自然消退重新回到安全全绿区间", "辐射退散了，松了口气恢复阳光微笑", lineFor("tier_sobered"), "success", 4400);
  }
}

function maybeRunDrunkAutonomy(idleSec: number, hasActiveAgent: boolean): boolean {
  const now = Date.now();
  if (isScreenLocked || isUserAfk || hasActiveAgent || wiggleActive || seqTimer || isInDeepFlow()) {
    return false;
  }
  const tier = drunkTier();

  // Quantum rads survival instinct: after ~3.5 min stuck at >=90%, autonomously takes RadAway!
  if (tier === "lifewater") {
    if (lifewaterEnteredAt > 0 && now - lifewaterEnteredAt >= 210_000) {
      lastDrunkAutonomyAt = now;
      lastDrunkSpeechAt = now;
      bac = Math.max(70, bac - 18);
      lifewaterEnteredAt = 0;
      lastDrunkTier = drunkTier();
      ethanolToastUntil = 0;
      scheduleSaveBacState();
      playSequence([
        { mood: "drinking", gif: "pip_07.gif", durationMs: 1250, oneShot: true },
        { mood: "idle_drunk", gif: "pip_34.gif", durationMs: 2200 }
      ]);
      speakLiving("辐射太高自己偷偷喝纯净水降辐射", `99.5%核子量子顶太久了，自己喝了纯净水降到 ${Math.round(bac)}%`, lineFor("auto_self_sober"), "normal", 5200);
      return true;
    }
    if (idleSec >= 6 && now - lastDrunkAutonomyAt >= 85_000) {
      lastDrunkAutonomyAt = now;
      playSequence([{ mood: "ethanol", gif: Math.random() < 0.5 ? "pip_16.gif" : "pip_46.gif", durationMs: 2000 }]);
      if (now - lastDrunkSpeechAt >= 200_000) {
        lastDrunkSpeechAt = now;
        speakLiving("99.5%核子量子超辐射状态下自言自语", "盖革表狂响、浑身发蓝绿荧光，用50年代复古播音腔强装乐观", lineFor("auto_drunk_truth"), "ethanol", 4800);
      }
      return true;
    }
    return false;
  }

  // High rads (70-89%): periodic startle OR candid wasteland remark
  if (tier === "drunk") {
    if (idleSec >= 8 && now - lastDrunkAutonomyAt >= 120_000) {
      lastDrunkAutonomyAt = now;
      if (Math.random() < 0.52) {
        playSequence([
          { mood: "sleepy", gif: "pip_25.gif", durationMs: 2100 },
          { mood: "idle_drunk", gif: "pip_40.gif", durationMs: 1700 }
        ]);
        if (now - lastDrunkSpeechAt >= 210_000) {
          lastDrunkSpeechAt = now;
          sendBubble(lineFor("auto_drunk_nod"), "normal", 4400);
        }
      } else {
        playSequence([{ mood: "idle_drunk", gif: "pip_46.gif", durationMs: 2000 }]);
        if (now - lastDrunkSpeechAt >= 210_000) {
          lastDrunkSpeechAt = now;
          speakLiving("高辐射状态忍不住跟居民说句暖心废土心里话", `当前辐射值 ${Math.round(bac)}%，嘴硬竖大拇指顺便吐露真心话`, lineFor("auto_drunk_truth"), "normal", 5000);
        }
      }
      return true;
    }
    return false;
  }

  // Mild rads (35-69%): cozy mug or warm candid remark
  if (tier === "tipsy") {
    if (idleSec >= 10 && idleSec <= 115 && now - lastDrunkAutonomyAt >= 240_000) {
      lastDrunkAutonomyAt = now;
      playSequence([{ mood: "drinking", gif: "pip_03.gif", durationMs: 1370, oneShot: true }]);
      if (now - lastDrunkSpeechAt >= 300_000) {
        lastDrunkSpeechAt = now;
        speakLiving("轻度辐射放松主动搭话", `当前辐射值 ${Math.round(bac)}%，顺着当前窗口或电台音乐轻松地搭一句复古播音闲聊`, lineFor("auto_tipsy"), "normal", 4800);
      }
      return true;
    }
    return false;
  }

  return false;
}

function checkEthanolThreshold() {
  const thresh = config.bac?.ethanolThreshold ?? 85;
  const pct = latestContextPct ?? Math.round(bac);
  if ((bac >= thresh || (latestContextPct !== null && latestContextPct >= thresh)) && !ethanolAlerted) {
    ethanolAlerted = true;
    ethanolToastUntil = Date.now() + 6500;
    sendBubble(lineFor("ethanol_warning", { pct: Math.round(pct) }), "ethanol", 6500);
  } else if (bac < thresh - 15 && (latestContextPct === null || latestContextPct < thresh - 15)) {
    ethanolAlerted = false;
  }
}

function cloneGifForStatus(status: AgentRecord["status"]): string {
  switch (status) {
    case "working": return gifForState("clone_working");
    case "blocked": return gifForState("clone_blocked");
    case "done":    return gifForState("clone_done");
    case "error":   return gifForState("clone_error");
    default:        return gifForState("clone_idle");
  }
}

function shortLabel(raw?: string, fallback = "agent"): string {
  if (!raw) return fallback;
  const base = raw.includes("/") ? path.basename(raw) : raw;
  return base.slice(0, 16);
}

const LONG_THINK_USER_IDLE_SEC = 45;

function computePrimaryMood(): string {
  const now = Date.now();
  if (overrideMood && now < overrideUntil) {
    return overrideMood;
  }
  overrideMood = null;

  const live = [...agents.values()];
  // Priority 1: blocked / waiting approval
  const blocked = live.find((a) => a.status === "blocked");
  if (blocked) return "waiting_approval";

  // Priority 2: working (calm desk-chin-rest fan_25 -> fan_27; only crawl on long_thinking when BOTH thinking long AND user has been idle >= 45s!)
  const working = live.find((a) => a.status === "working");
  if (working) {
    const elapsedSec = working.startedWorkingAt ? (now - working.startedWorkingAt) / 1000 : 0;
    const longThinkSec = userSettings.longThinkingSeconds ?? 45;
    if (elapsedSec >= longThinkSec && userIdleSec >= LONG_THINK_USER_IDLE_SEC) {
      return "long_thinking";
    }
    if (working.detail && /tool:|bash|edit|write|run/i.test(working.detail)) {
      return "tool_calling";
    }
    if (elapsedSec >= 8) {
      return "thinking_deep";
    }
    return "thinking";
  }

  // Priority 3: error streak dizzy
  if (errorStreak >= 3) return "dizzy";

  // Priority 3.2: User stepped away (AFK > 3 min) -> peacefully doze off!
  if (isUserAfk) {
    return "afk_sleep";
  }

  // Priority 3.5: Music vibe when coding is idle & music is playing!
  if (musicEnabled && musicState?.playing) {
    return `music_${musicState.vibe}`;
  }

  // Priority 4: late night sleepy or high-BAC drunk
  const hour = new Date().getHours();
  if (hour >= 0 && hour <= 4 && bac < 75) {
    return "sleepy";
  }
  if (bac >= (config.bac?.drunkThreshold ?? 70) || (latestContextPct ?? 0) >= (config.bac?.ethanolThreshold ?? 85)) {
    return "idle_drunk";
  }

  // Priority 5: Focused application scene (when user is not drunk / not in active AI turn / not listening to music)
  if (userSettings.appSceneSync && focusedAppScene !== "other") {
    if (focusedAppScene === "coding" && bac >= (config.bac?.tipsyThreshold ?? 35)) {
      return "idle_tipsy";
    }
    return `scene_${focusedAppScene}`;
  }

  if (bac >= (config.bac?.tipsyThreshold ?? 35)) {
    return "idle_tipsy";
  }
  return "idle_sober";
}

function refreshMood(forceNewGif = false) {
  const next = computePrimaryMood();
  if (next !== currentMood || forceNewGif) {
    const prev = currentMood;
    currentMood = next;
    currentGif = gifForState(next);
    if (next === "long_thinking" && prev !== "long_thinking") {
      sendBubble(lineFor("long_thinking"), "normal", 4800);
    }
  }
}

function buildSnapshot(): PetSnapshot {
  const live = [...agents.values()].sort((a, b) => {
    // Active / blocked first, then most recently updated
    const rank = (s: string) => (s === "blocked" ? 0 : s === "error" ? 1 : s === "working" ? 2 : s === "done" ? 3 : 4);
    return rank(a.status) - rank(b.status) || b.lastUpdatedAt - a.lastUpdatedAt;
  });

  // Keep only ONE global Fan Xun'er on screen (multi-agent telemetry still drives her primary mood/BAC/bubbles)
  const showClones: AgentRecord[] = [];

  recordSeenGif(currentGif);
  const memeCard = getActiveMemeCard();
  return {
    mood: currentMood,
    gif: currentGif,
    animSeq,
    isOneShot: currentIsOneShot,
    bac: Math.round(bac * 10) / 10,
    drunkTier: drunkTier(),
    contextPct: latestContextPct,
    codingMinutes: Math.floor(codingSeconds / 60),
    ethanolWarning: Date.now() < ethanolToastUntil,
    memeCard,
    wiggleActive,
    wiggleMessage,
    clones: showClones.map((a) => ({
      id: a.id,
      label: a.label,
      status: a.status,
      detail: a.detail,
      gif: a.gif
    })),
    herdrConnected,
    totalTokensToday,
    music: {
      enabled: musicEnabled,
      playing: Boolean(musicEnabled && musicState?.playing),
      app: musicState?.app || "",
      title: musicState?.title || "",
      artist: musicState?.artist || "",
      genre: musicState?.genre || "",
      vibe: musicState?.vibe || "groove",
      bpm: musicState?.bpm || 114
    },
    focusedApp: {
      name: focusedAppName,
      scene: focusedAppScene
    },
    magpie: magpieStatus,
    timer: buildTimerSnapshot(),
    system: sysHealth,
    jumpTarget: getActiveJumpTarget(),
    settings: userSettings
  };
}

function broadcastSnapshot() {
  broadcast({ type: "snapshot", state: buildSnapshot() });
}

function upsertAgent(id: string, patch: Partial<AgentRecord> & { label?: string; source?: string }) {
  const now = Date.now();
  const prev = agents.get(id);
  const nextStatus = patch.status ?? prev?.status ?? "idle";
  const statusChanged = !prev || prev.status !== nextStatus;
  const rec: AgentRecord = {
    id,
    label: patch.label || prev?.label || id,
    source: patch.source || prev?.source || "unknown",
    status: nextStatus,
    detail: patch.detail !== undefined ? patch.detail : prev?.detail,
    startedWorkingAt:
      nextStatus === "working"
        ? (prev?.status === "working" ? prev.startedWorkingAt || now : now)
        : undefined,
    lastUpdatedAt: now,
    contextPct: patch.contextPct ?? prev?.contextPct,
    focused: patch.focused ?? prev?.focused,
    fromHerdr: patch.fromHerdr ?? prev?.fromHerdr,
    fromMagpie: patch.fromMagpie ?? prev?.fromMagpie,
    gif: statusChanged ? cloneGifForStatus(nextStatus) : (prev?.gif || cloneGifForStatus(nextStatus))
  };
  agents.set(id, rec);
  return { prev, rec, statusChanged };
}

function triggerWiggleBreak(customMsg?: string) {
  wiggleActive = true;
  const mins = Math.max(1, Math.floor(codingSeconds / 60));
  const tier = drunkTier();
  const fallbackKey = (tier === "drunk" || tier === "lifewater") ? "sedentary_drunk" : "sedentary";
  wiggleMessage = customMsg || lineFor(fallbackKey, { mins }) || lineFor("sedentary", { mins });
  currentMood = "wiggle_break";
  currentGif = gifForState("wiggle_break");
  broadcastSnapshot();
}

function handleEvent(ev: Record<string, any>) {
  const type = String(ev.type || "");
  const source = String(ev.source || "external");
  const agentId = String(ev.paneId || ev.sessionId || ev.agentId || source);
  const label = ev.label || `${source}${ev.project ? "·" + shortLabel(ev.project) : ""}`;
  markActivity();

  switch (type) {
    case "session_start": {
      upsertAgent(agentId, { label, source, status: "idle", detail: "在线" });
      refreshMood();
      broadcastSnapshot();
      break;
    }

    case "session_end": {
      agents.delete(agentId);
      refreshMood();
      broadcastSnapshot();
      break;
    }

    case "agent_start":
    case "thinking": {
      const wasIdle = ![...agents.values()].some((a) => a.status === "working");
      upsertAgent(agentId, { label, source, status: "working", detail: ev.detail || "思考中" });
      if (wasIdle && !seqTimer) {
        // Wake up lift-head one-shot (fan_02) -> settles smoothly into desk chin-rest thinking (fan_25)!
        playSequence([{ mood: "thinking", gif: "pip_02.gif", durationMs: 1430, oneShot: true }]);
      } else {
        refreshMood();
        broadcastSnapshot();
      }
      if (Math.random() < 0.35) {
        sendBubble(lineFor("thinking"), "normal", 3600);
      }
      break;
    }

    case "tool_start": {
      const toolName = String(ev.toolName || "tool");
      if (toolName === "ask") {
        upsertAgent(agentId, { label, source, status: "blocked", detail: ev.detail || "等待回答" });
        refreshMood(true);
        sendBubble(lineFor("waiting_approval"), "normal", 6500);
      } else {
        upsertAgent(agentId, { label, source, status: "working", detail: `tool:${toolName}` });
        refreshMood();
        if (currentMood !== "tool_calling") {
          currentMood = "tool_calling";
          currentGif = gifForState("tool_calling");
        }
      }
      broadcastSnapshot();
      break;
    }

    case "tool_end": {
      const toolName = String(ev.toolName || "tool");
      const isError = Boolean(ev.isError);
      if (toolName === "ask") {
        upsertAgent(agentId, { label, source, status: "working", detail: "继续施工" });
      }
      if (isError) {
        errorStreak += 1;
        addBac(3);
        upsertAgent(agentId, { label, source, status: "error", detail: `${toolName} 报错` });
        if (errorStreak >= 3) {
          playSequence([
            { mood: "dizzy", gif: "pip_21.gif", durationMs: 1540, oneShot: true },
            { mood: "dizzy", gif: "pip_46.gif", durationMs: 3600 }
          ]);
          sendBubble(lineFor("error_streak"), "error", 5800);
        } else {
          playSequence([
            { mood: "error", gif: "pip_47.gif", durationMs: 1800 },
            { mood: "error", gif: "pip_52.gif", durationMs: 1800 }
          ]);
          sendBubble(ev.message ? `报错啦：${String(ev.message).slice(0, 48)}` : lineFor("error"), "error", 4800);
        }
      } else if (ev.testPassed) {
        errorStreak = 0;
        playSequence([
          { mood: "success", gif: "pip_29.gif", durationMs: 960, oneShot: true },
          { mood: "success", gif: "pip_50.gif", durationMs: 2800 }
        ]);
        sendBubble(lineFor("success"), "success", 4800);
      } else {
        refreshMood();
        broadcastSnapshot();
      }
      break;
    }

    case "approval_requested": {
      upsertAgent(agentId, { label, source, status: "blocked", detail: ev.detail || "等你点 Approve" });
      armJumpTarget({
        label: `${label} 等审批`,
        reason: "blocked",
        appHints: inferAppHintsForAgent(source || label, ev.app),
        bundleId: ev.bundleId ? String(ev.bundleId) : undefined,
        titleHint: ev.cwd ? shortLabel(String(ev.cwd)) : (ev.title ? String(ev.title) : undefined),
        herdrPaneId: ev.paneId ? String(ev.paneId) : undefined,
        ttlMs: 60000
      });
      playSequence([{ mood: "waiting_approval", gif: "pip_17.gif", durationMs: 660, oneShot: true }]);
      sendBubble(ev.detail ? `审批请求：${String(ev.detail).slice(0, 44)}` : lineFor("waiting_approval"), "normal", 7000);
      break;
    }

    case "approval_resolved": {
      upsertAgent(agentId, { label, source, status: "working", detail: "已批准" });
      refreshMood();
      broadcastSnapshot();
      break;
    }

    case "turn_end":
    case "agent_end": {
      lastDirectBridgeTurnAt = Date.now();
      const tokens = Number(ev.tokens || 0);
      if (tokens > 0) {
        totalTokensToday += tokens;
        const perPct = config.bac?.tokensPerPercent ?? 45000;
        // Gentle cap per AI turn and soft ceiling (65%) so background AI usage never spikes her straight to 99.5%!
        if (bac < 65) {
          addBac(Math.min(2.5, Math.max(0, 65 - bac), tokens / perPct));
        }
      }
      if (typeof ev.contextPct === "number" && Number.isFinite(ev.contextPct)) {
        latestContextPct = Math.min(100, Math.max(0, ev.contextPct));
        // Only jump to life-water zone when Context is genuinely overloaded (>= 85%)
        if (latestContextPct >= 85 && latestContextPct * 0.9 > bac) {
          bac = Math.min(95, latestContextPct * 0.9);
        }
        checkEthanolThreshold();
      }

      if (ev.isError) {
        errorStreak += 1;
        upsertAgent(agentId, { label, source, status: "error", detail: ev.errorMessage || "执行出错", contextPct: latestContextPct ?? undefined });
        armJumpTarget({
          label: `${label} 报错`,
          reason: "error",
          appHints: inferAppHintsForAgent(source || label, ev.app),
          bundleId: ev.bundleId ? String(ev.bundleId) : undefined,
          titleHint: ev.cwd ? shortLabel(String(ev.cwd)) : (ev.title ? String(ev.title) : undefined),
          herdrPaneId: ev.paneId ? String(ev.paneId) : undefined
        });
        if (errorStreak >= 3) {
          playSequence([
            { mood: "dizzy", gif: "pip_21.gif", durationMs: 1540, oneShot: true },
            { mood: "dizzy", gif: "pip_46.gif", durationMs: 3800 }
          ]);
          sendBubble(lineFor("error_streak"), "error", 5800);
        } else {
          playSequence([
            { mood: "error", gif: "pip_47.gif", durationMs: 1900 },
            { mood: "error", gif: "pip_20.gif", durationMs: 1370, oneShot: true },
            { mood: "error", gif: "pip_46.gif", durationMs: 1600 }
          ]);
          sendBubble(lineFor("error"), "error", 5000);
        }
      } else {
        errorStreak = 0;
        upsertAgent(agentId, { label, source, status: "done", detail: "刚完工", contextPct: latestContextPct ?? undefined });
        if (type === "agent_end") {
          armJumpTarget({
            label: `${label} 完工`,
            reason: "done",
            appHints: inferAppHintsForAgent(source || label, ev.app),
            bundleId: ev.bundleId ? String(ev.bundleId) : undefined,
            titleHint: ev.cwd ? shortLabel(String(ev.cwd)) : (ev.title ? String(ev.title) : undefined),
            herdrPaneId: ev.paneId ? String(ev.paneId) : undefined
          });
          playSequence([
            { mood: "success", gif: "pip_29.gif", durationMs: 960, oneShot: true },
            { mood: "success", gif: "pip_50.gif", durationMs: 2800 }
          ]);
          sendBubble(ev.summary || lineFor("success"), "success", 4800);
        } else {
          refreshMood();
          broadcastSnapshot();
        }
      }
      break;
    }

    case "git_commit": {
      ensureTodayStats();
      dailyStats.commits += 1;
      const msg = String(ev.message || "").trim();
      const ins = Number(ev.insertions || 0);
      const del = Number(ev.deletions || 0);
      const diffStat = String(ev.diffStat || "").trim().slice(0, 220);
      const project = ev.project ? shortLabel(String(ev.project)) : "";
      const isSloppy = msg.length <= 4 || /^(wip|fix|test|tmp|update|asdf|111|aaa|misc|save|commit)\b/i.test(msg);
      recordCommit(msg, ins, del, isSloppy, project);

      const tier = drunkTier();
      const detail = `项目:${project || "当前仓库"}, commit:"${msg}", +${ins}/-${del}行${diffStat ? `, 改动:${diffStat}` : ""}`;
      if (isSloppy) {
        addBac(4, true);
        playSequence([
          { mood: "deadpan", gif: bac >= 55 ? "pip_16.gif" : "pip_14.gif", durationMs: 620, oneShot: true },
          { mood: "deadpan", gif: "pip_44.gif", durationMs: 3600 }
        ]);
        speakLiving("敷衍提交吐槽", detail, lineFor("sloppy_commit", { msg: msg || "(空)" }), "normal", 5800);
      } else if (del > ins + 20) {
        addBac(6, true);
        playSequence(
          tier === "drunk" || tier === "lifewater"
            ? [
                { mood: "drinking", gif: "pip_03.gif", durationMs: 1370, oneShot: true },
                { mood: "ethanol", gif: "pip_01.gif", durationMs: 2200 }
              ]
            : [
                { mood: "success", gif: "pip_06.gif", durationMs: 3430, oneShot: true },
                { mood: "success", gif: "pip_50.gif", durationMs: 2200 }
              ]
        );
        speakLiving("漂亮重构净删代码庆祝", detail, lineFor("clean_refactor", { net: del - ins }), "success", 5800);
      } else {
        addBac(3, true);
        playSequence(
          tier === "drunk" || tier === "lifewater"
            ? [
                { mood: "drinking", gif: "pip_03.gif", durationMs: 1370, oneShot: true },
                { mood: "idle_drunk", gif: "pip_15.gif", durationMs: 1800 }
              ]
            : [
                { mood: "drinking", gif: "pip_04.gif", durationMs: 2000, oneShot: true },
                { mood: "success", gif: "pip_38.gif", durationMs: 1800 }
              ]
        );
        const fallback = tier === "drunk" || tier === "lifewater"
          ? `嗝～提交「${msg.slice(0, 22)}」成功！这把必须满上！🍷`
          : `提交成功「${msg.slice(0, 26)}」，喝一小口庆祝～`;
        speakLiving("新提交完成庆祝", detail, fallback, "success", 4800);
      }
      break;
    }

    case "shell_cmd": {
      const cmd = String(ev.cmd || "");
      const code = Number(ev.exitCode ?? 0);
      const dur = Number(ev.durationSec ?? 0);

      if (/git\s+push.*(--force|\s-f\b)/i.test(cmd) || /rm\s+-rf\s+/i.test(cmd)) {
        addBac(18);
        playSequence([
          { mood: "fatal", gif: "pip_43.gif", durationMs: 1200 },
          { mood: "fatal", gif: "pip_24.gif", durationMs: 3800 }
        ]);
        sendBubble(lineFor("force_push"), "ethanol", 6000);
        break;
      }

      const isTestOrBuild = /\b(test|vitest|jest|pytest|cargo\s+test|bun\s+test|npm\s+run\s+build|tsc|cargo\s+build|swiftc)\b/i.test(cmd);
      if (code !== 0) {
        errorStreak += 1;
        addBac(3);
        if (isTestOrBuild || dur >= 3) {
          armJumpTarget({
            label: `终端报错 (${cmd.slice(0, 14)})`,
            reason: "error",
            appHints: inferAppHintsForAgent("shell", ev.app),
            titleHint: ev.cwd ? shortLabel(String(ev.cwd)) : undefined,
            herdrPaneId: ev.paneId ? String(ev.paneId) : undefined
          });
        }
        if (errorStreak >= 3) {
          playSequence([
            { mood: "dizzy", gif: "pip_21.gif", durationMs: 1540, oneShot: true },
            { mood: "dizzy", gif: "pip_46.gif", durationMs: 3200 }
          ]);
          sendBubble(lineFor("error_streak"), "error", 5200);
        } else if (isTestOrBuild || dur >= 3) {
          playSequence([
            { mood: "error", gif: "pip_47.gif", durationMs: 1800 },
            { mood: "error", gif: "pip_52.gif", durationMs: 1800 }
          ]);
          sendBubble(`命令翻车了 (exit ${code})：${cmd.slice(0, 32)}`, "error", 4800);
        }
      } else if (isTestOrBuild || dur >= 10) {
        errorStreak = 0;
        armJumpTarget({
          label: `命令跑完 (${cmd.slice(0, 14)})`,
          reason: "done",
          appHints: inferAppHintsForAgent("shell", ev.app),
          titleHint: ev.cwd ? shortLabel(String(ev.cwd)) : undefined,
          herdrPaneId: ev.paneId ? String(ev.paneId) : undefined
        });
        playSequence([
          { mood: "success", gif: "pip_29.gif", durationMs: 960, oneShot: true },
          { mood: "success", gif: "pip_50.gif", durationMs: 2600 }
        ]);
        sendBubble(isTestOrBuild ? lineFor("success") : `耗时 ${Math.round(dur)}s 的命令跑完啦！🍷`, "success", 4600);
      }
      break;
    }

    case "drink": {
      if (ev.cocktailId && typeof ev.cocktailId === "string" && ev.cocktailId !== "house_wine") {
        orderCocktail(ev.cocktailId, { silent: Boolean(ev.silent), source });
        break;
      }
      ensureTodayStats();
      dailyStats.drinks += 1;
      const prevTier = drunkTier();
      addBac(8, true);
      recordDrink(false);
      recordCocktailOrder("house_wine");
      if (prevTier === "lifewater" || prevTier === "drunk") {
        playSequence([
          { mood: "dizzy", gif: "pip_12.gif", durationMs: 2600, oneShot: true },
          { mood: "idle_drunk", gif: "pip_37.gif", durationMs: 1800 }
        ]);
        if (!ev.silent) {
          speakLiving(
            "高辐射状态下又喝了一瓶核子可乐",
            `当前辐射值 ${Math.round(bac)}%，全身发绿光却依然乐观点赞`,
            lineFor("drink_drunk") || "呃…辐射表快转冒烟了居民！快赏一针消辐宁吧…☢️",
            "normal",
            4800
          );
        }
      } else if (prevTier === "tipsy") {
        playSequence([
          { mood: "drinking", gif: "pip_10.gif", durationMs: 2200, oneShot: true }
        ]);
        if (!ev.silent) {
          speakLiving("轻度辐射状态下又喝了一瓶核子可乐", `当前辐射值 ${Math.round(bac)}%，核子气泡上头干劲十足`, lineFor("drink_tipsy") || lineFor("drink"), "normal", 4800);
        }
      } else {
        playSequence([
          { mood: "drinking", gif: "pip_03.gif", durationMs: 1370, oneShot: true },
          { mood: "drinking", gif: "pip_06.gif", durationMs: 2600, oneShot: true }
        ]);
        if (!ev.silent) {
          speakLiving("安全状态下喝了一瓶经典核子可乐", `刚喝完核子可乐喜提瓶盖，当前辐射值 ${Math.round(bac)}%`, lineFor("drink"), "normal", 4800);
        }
      }
      checkAndAnnounceAchievements(2800);
      break;
    }

    case "cocktail": {
      const cid = String(ev.cocktailId || ev.id || "house_wine");
      orderCocktail(cid, { silent: Boolean(ev.silent), source });
      break;
    }

    case "ethanol_shot": {
      ensureTodayStats();
      dailyStats.lifeWaterShots += 1;
      addBac(38, true);
      ethanolToastUntil = Date.now() + 6500;
      showMemeCard("pip_62.gif", "☢️ 99.5% 核子可乐·量子 · +38% RADS 暴击！", 6500);
      if (bac >= 90) {
        ethanolAlerted = true;
        lifewaterEnteredAt = Date.now();
      }
      recordDrink(true);
      recordCocktailOrder("life_water");
      if (Math.random() < 0.5) {
        const hypeGif = Math.random() < 0.5 ? "pip_09.gif" : "pip_11.gif";
        const hypeDur = hypeGif === "pip_09.gif" ? 2600 : 2400;
        playSequence([
          { mood: "ethanol", gif: hypeGif, durationMs: hypeDur, oneShot: true },
          { mood: "ethanol", gif: "pip_01.gif", durationMs: 2600 }
        ]);
      } else {
        playSequence([
          { mood: "ethanol", gif: "pip_13.gif", durationMs: 2800, oneShot: true },
          { mood: "ethanol", gif: "pip_01.gif", durationMs: 1800 }
        ]);
      }
      if (!ev.silent) {
        speakLiving("被灌了一整瓶99.5%核子可乐·量子", "全身发出炫目蓝绿荧光、盖革表狂响，用50年代复古播音腔强装乐观", lineFor("ethanol_shot"), "ethanol", 6500);
      }
      checkAndAnnounceAchievements(2800);
      break;
    }

    case "ethanol_dismiss": {
      ethanolToastUntil = 0;
      activeMemeCard = null;
      broadcastSnapshot();
      break;
    }

    case "sober_up": {
      bac = 0;
      errorStreak = 0;
      ethanolAlerted = false;
      ethanolToastUntil = 0;
      activeMemeCard = null;
      lifewaterEnteredAt = 0;
      lastDrunkTier = "sober";
      codingSeconds = 0;
      wiggleActive = false;
      wiggleSnoozeUntil = 0;
      scheduleSaveBacState();
      recordSoberUp();
      playSequence([
        { mood: "drinking", gif: "pip_07.gif", durationMs: 1250, oneShot: true },
        { mood: "idle_sober", gif: "pip_31.gif", durationMs: 780, oneShot: true }
      ]);
      if (!ev.silent) {
        speakLiving("居民给避难所小子注射了消辐宁并递上纯净水", "开心汇报辐射清零、全绿健康重启", lineFor("sober_up"), "success", 4400);
      }
      checkAndAnnounceAchievements(2800);
      break;
    }

    case "pet": {
      recordPat();
      checkAndAnnounceAchievements(2200);
      const tier = drunkTier();
      if (ev.doubleClick) {
        if (tier === "lifewater") {
          playSequence([{ mood: "ethanol", gif: "pip_01.gif", durationMs: 2200 }]);
          speakLiving("99.5%核子量子超辐射状态下被居民双击互动", "浑身发光兴奋播报盖革表唱起歌剧", lineFor("pet_lifewater") || "哈哈哈！！99.5% 核子量子满载！我已经进化成发光避难所小子啦！☢️", "ethanol", 4000);
        } else if (tier === "drunk") {
          playSequence([
            { mood: "dizzy", gif: "pip_13.gif", durationMs: 2400, oneShot: true },
            { mood: "idle_drunk", gif: "pip_46.gif", durationMs: 1500 }
          ]);
          speakLiving("高辐射状态时被居民双击互动", "全身泛绿光但依然倔强竖大拇指", lineFor("pet_drunk") || "嘿嘿…虽然身上发绿光了，但我的大拇指依然稳如磐石！👍", "normal", 4000);
        } else if (tier === "tipsy") {
          playSequence([{ mood: "drinking", gif: "pip_06.gif", durationMs: 2400, oneShot: true }]);
          speakLiving("轻度辐射状态下被居民双击干杯", "活力满满举起核子可乐点赞", lineFor("pet_tipsy") || "轻度辐射反而干劲十足！再来一瓶核子可乐吧居民！🥤", "success", 3800);
        } else {
          playSequence([{ mood: "success", gif: "pip_54.gif", durationMs: 2100, oneShot: true }]);
          speakLiving("安全状态下被居民双击互动", "避难所小子灿烂微笑竖起大拇指给居民打气", lineFor("double_click") || "铛铛——避难所小子闪现点赞！👍✨", "success", 3600);
        }
      } else {
        if (tier === "lifewater") {
          playSequence([
            { mood: "ethanol", gif: "pip_16.gif", durationMs: 1200 },
            { mood: "ethanol", gif: "pip_01.gif", durationMs: 1600 }
          ]);
          speakLiving("99.5%核子量子满载时被居民轻戳", "笑称自己不插电就能当避难所应急照明灯", lineFor("pet_lifewater") || "盖革计数器拉满啦！居民快看，我不插电都能照亮桌面！☢️", "ethanol", 3800);
        } else if (tier === "drunk") {
          playSequence([
            { mood: "idle_drunk", gif: "pip_37.gif", durationMs: 1500 },
            { mood: "idle_drunk", gif: "pip_46.gif", durationMs: 1400 }
          ]);
          speakLiving("高辐射状态时被居民戳了一下", "晃悠着提醒居民准备一针消辐宁", lineFor("pet_drunk") || "呜哇…辐射值偏高眼前全在泛绿光啦！快赏一针消辐宁吧…☢️", "normal", 3600);
        } else if (tier === "tipsy") {
          playSequence([
            { mood: "idle_tipsy", gif: "pip_35.gif", durationMs: 1200 },
            { mood: "petted", gif: "pip_36.gif", durationMs: 1400 }
          ]);
          speakLiving("轻度辐射状态被居民戳了一下", "乐观播报魅力临时加一", lineFor("pet_tipsy") || "嘿嘿，轻度辐射亢奋中～被居民戳到笑得更灿烂啦！👍", "normal", 3500);
        } else {
          const r = Math.random();
          if (r < 0.45) {
            playSequence([
              { mood: "petted", gif: "pip_49.gif", durationMs: 950, oneShot: true },
              { mood: "petted", gif: "pip_38.gif", durationMs: 1450 }
            ]);
          } else if (r < 0.75) {
            playSequence([{ mood: "petted", gif: "pip_26.gif", durationMs: 1900 }]);
          } else {
            playSequence([{ mood: "petted", gif: "pip_48.gif", durationMs: 1900 }]);
          }
          speakLiving("安全状态被居民戳了戳", "避难所小子开心互动并提到狗肉或大拇指认证", lineFor("petted"), "normal", 3400);
        }
      }
      break;
    }

    case "poke_combo": {
      addBac(4);
      recordPat();
      checkAndAnnounceAchievements(2200);
      const tier = drunkTier();
      if (tier === "drunk" || tier === "lifewater") {
        playSequence([
          { mood: "dizzy", gif: "pip_21.gif", durationMs: 1540, oneShot: true },
          { mood: "dizzy", gif: "pip_46.gif", durationMs: 2400 }
        ]);
        speakLiving("高辐射状态时被连续快速戳了4下", "头晕目眩抗议高辐射下禁止剧烈摇晃吉祥物", lineFor("poke_drunk") || "哇别连戳啦居民！！辐射值这么高再晃真要核爆咯！💫", "normal", 4400);
      } else {
        playSequence([
          { mood: "dizzy", gif: "pip_56.gif", durationMs: 1000, oneShot: true },
          { mood: "deadpan", gif: "pip_45.gif", durationMs: 2400 }
        ]);
        speakLiving("连续快速戳了避难所小子4下把弹簧头戳晕了", "又好气又好笑地发出一份避难所免责抗议", lineFor("poke_combo") || "哇别连戳啦居民！！我的弹簧头都要转圈圈啦！！💫", "normal", 4400);
      }
      break;
    }

    case "app_focus": {
      const appName = String(ev.app || "").trim();
      const bundleId = String(ev.bundleId || "").trim();
      const title = String(ev.title || "").trim();
      if (!appName) break;

      const prevApp = focusedAppName;
      const prevScene = focusedAppScene;
      const nextScene = classifyAppScene(appName, bundleId, title);
      focusedAppName = appName;
      focusedAppScene = nextScene;
      if (appName !== prevApp) {
        recordFocusedApp(appName);
      }
      // If user manually switched to the target window, dismiss the jump badge automatically
      if (activeJumpTarget && !activeJumpTarget.herdrPaneId && isFocusedOnAppHints(activeJumpTarget.appHints)) {
        activeJumpTarget = null;
      }

      if (!userSettings.appSceneSync) {
        broadcastSnapshot();
        break;
      }

      const sceneChanged = nextScene !== prevScene;
      const now = Date.now();
      const hasActiveAgent = [...agents.values()].some((a) => a.status === "working" || a.status === "blocked");
      const canReact = sceneChanged && nextScene !== "other" && !wiggleActive && !seqTimer && !hasActiveAgent && !isInDeepFlow() && !isUserAfk;

      if (canReact && (now - lastSceneBubbleAt >= 45000)) {
        lastSceneBubbleAt = now;
        const fallback = lineFor(`scene_${nextScene}`, { app: appName.slice(0, 18) });
        const detail = `对方刚切到「${appName}」${title ? `（标题：${title.slice(0, 36)}）` : ""}，场景分类：${nextScene}`;
        speakLiving("对方切换了当前聚焦的软件", detail, fallback, nextScene === "game" ? "success" : "normal", 4600);

        // Brief fitting 1-shot transition when switching into a new scene (never spammy!)
        if (nextScene === "coding") {
          playSequence([{ mood: "scene_coding", gif: "pip_02.gif", durationMs: 1430, oneShot: true }]);
          break;
        } else if (nextScene === "chat") {
          playSequence([{ mood: "scene_chat", gif: "pip_31.gif", durationMs: 780, oneShot: true }]);
          break;
        } else if (nextScene === "media" && !musicState?.playing) {
          playSequence([{ mood: "scene_media", gif: "pip_03.gif", durationMs: 1370, oneShot: true }]);
          break;
        } else if (nextScene === "game") {
          playSequence([{ mood: "scene_game", gif: "pip_29.gif", durationMs: 960, oneShot: true }]);
          break;
        }
      }

      refreshMood(sceneChanged);
      broadcastSnapshot();
      break;
    }

    case "audio_output_changed": {
      if (!userSettings.systemAlertsEnabled) break;
      const device = String(ev.device || "").trim();
      const isHeadphones = Boolean(ev.isHeadphones);
      const now = Date.now();
      if (isHeadphones && device && !musicState?.playing && now - lastHeadphoneAlertAt > 45000 && !isInDeepFlow()) {
        lastHeadphoneAlertAt = now;
        const tier = drunkTier();
        if (!seqTimer && !wiggleActive) {
          playSequence([{ mood: tier === "drunk" || tier === "lifewater" ? "idle_drunk" : "idle_sober", gif: tier === "drunk" || tier === "lifewater" ? "pip_46.gif" : "pip_02.gif", durationMs: 1430, oneShot: tier === "sober" || tier === "tipsy" }]);
        }
        const msg = tier === "drunk" || tier === "lifewater"
          ? `🎧 连上「${device.slice(0, 20)}」啦…快打开钻石城电台一起听歌压压辐射！`
          : `🎧 连上「${device.slice(0, 22)}」啦，要不要打开联邦电台放首歌？`;
        sendBubble(msg, "normal", 4400);
      }
      break;
    }

    case "screen_locked": {
      isScreenLocked = true;
      continuousTypingSec = 0;
      break;
    }

    case "screen_unlocked": {
      isScreenLocked = false;
      isUserAfk = false;
      userIdleSec = 0;
      lastUnlockGreetAt = Date.now();
      markActivity();

      const awaySec = Math.max(0, Number(ev.awaySec ?? 0));
      const awayMins = Math.max(1, Math.round(awaySec / 60));
      if (awaySec >= 480) {
        codingSeconds = 0;
        bac = Math.max(0, bac - Math.min(25, awayMins * 0.8));
        syncDrunkTierTransition(false);
        scheduleSaveBacState();
      }

      const tier = drunkTier();
      const hour = new Date().getHours();
      let greetLine: string;
      if (tier === "drunk" || tier === "lifewater") {
        greetLine = lineFor("unlock_drunk") || "唔哇！居民回来啦？我真没变尸鬼，只是有点发绿光而已！☢️";
      } else if (tier === "tipsy" && awaySec < 1800) {
        greetLine = lineFor("unlock_tipsy") || "欢迎回来居民！我正带着一点健康微辐射等你呢👍";
      } else if (hour >= 0 && hour <= 4) {
        greetLine = lineFor("unlock_night", { hour }) || `深夜 ${hour} 点欢迎归队！避难所宵禁提醒：记得早点睡哦 🌙`;
      } else if (awaySec >= 1800) {
        greetLine = lineFor("unlock_long", { mins: awayMins }) || `久违啦居民，欢迎重返避难所！👍`;
      } else if (awaySec >= 480) {
        greetLine = lineFor("unlock_rest", { mins: awayMins }) || `休息了 ${awayMins} 分钟归来！久坐计时已清零！👍`;
      } else {
        greetLine = lineFor("unlock_short", { mins: awayMins }) || "终端解锁成功！Pip-Boy 一直为您站岗呢 👍";
      }

      const hasActiveAgent = [...agents.values()].some((a) => a.status === "working" || a.status === "blocked");
      if (!wiggleActive && !hasActiveAgent) {
        if (tier === "drunk" || tier === "lifewater") {
          playSequence([
            { mood: "idle_drunk", gif: "pip_46.gif", durationMs: 1200 },
            { mood: "idle_drunk", gif: "pip_40.gif", durationMs: 1700 }
          ]);
        } else if (tier === "tipsy") {
          playSequence([
            { mood: "idle_tipsy", gif: "pip_02.gif", durationMs: 1430, oneShot: true },
            { mood: "idle_tipsy", gif: "pip_35.gif", durationMs: 1700 }
          ]);
        } else if (awaySec >= 480) {
          playSequence([
            { mood: "idle_sober", gif: "pip_02.gif", durationMs: 1430, oneShot: true },
            { mood: "drinking", gif: "pip_03.gif", durationMs: 1600, oneShot: true }
          ]);
        } else {
          playSequence([
            { mood: "idle_sober", gif: "pip_02.gif", durationMs: 1430, oneShot: true },
            { mood: "idle_sober", gif: "pip_38.gif", durationMs: 1700 }
          ]);
        }
      }
      sendBubble(greetLine, tier === "drunk" || tier === "lifewater" ? "normal" : "success", 4800);
      broadcastSnapshot();
      break;
    }

    case "user_activity": {
      const idleSec = Number(ev.idleSec ?? 0);
      const prevIdle = Number(ev.prevIdleSec ?? userIdleSec);
      userIdleSec = idleSec;

      if (idleSec < 4) {
        continuousTypingSec = Math.min(600, continuousTypingSec + 2);
        markActivity();
      } else if (idleSec >= 10) {
        continuousTypingSec = 0;
      }

      const afkThresh = afkThresholdForTier();
      const wasAfk = isUserAfk;
      const nowAfk = idleSec >= afkThresh;
      isUserAfk = nowAfk;

      const hasActiveAgent = [...agents.values()].some((a) => a.status === "working" || a.status === "blocked");

      // Just returned from an AFK doze -> wake up naturally (drunk startles awake vs sober lift-head!)
      if (wasAfk && !nowAfk && prevIdle >= afkThresh && (Date.now() - lastUnlockGreetAt > 8000)) {
        if (prevIdle >= 480) {
          codingSeconds = 0; // Reward real 8+ min break by resetting sedentary timer
        }
        if (!wiggleActive && !seqTimer && !hasActiveAgent) {
          const tier = drunkTier();
          if (tier === "drunk" || tier === "lifewater") {
            playSequence([
              { mood: "idle_drunk", gif: "pip_46.gif", durationMs: 1100 },
              { mood: "idle_drunk", gif: "pip_40.gif", durationMs: 1700 }
            ]);
            speakLiving("高辐射打盹时被居民动鼠标惊醒", `辐射值 ${Math.round(bac)}%，迷糊睁眼嘴硬说自己在测试护目镜模式`, lineFor("unlock_drunk"), "normal", 4600);
          } else {
            playSequence([
              { mood: "idle_sober", gif: "pip_02.gif", durationMs: 1430, oneShot: true },
              { mood: tier === "tipsy" ? "idle_tipsy" : "idle_sober", gif: tier === "tipsy" ? "pip_35.gif" : "pip_34.gif", durationMs: 1800 }
            ]);
            speakLiving("居民离开一会儿终于回到终端前", `居民离开了约 ${Math.max(1, Math.round(prevIdle / 60))} 分钟刚刚回来，避难所小子热情竖大拇指迎候`, lineFor("welcome_back"), "success", 4600);
          }
          break;
        }
      }

      if (wasAfk !== nowAfk) {
        refreshMood(true);
        broadcastSnapshot();
        break;
      }

      // React promptly when user resumes input during long_thinking crawl, or crosses idle threshold while AI is thinking
      if (hasActiveAgent) {
        const shouldLongCrawl = userIdleSec >= LONG_THINK_USER_IDLE_SEC;
        if ((currentMood === "long_thinking" && !shouldLongCrawl) || (currentMood !== "long_thinking" && shouldLongCrawl)) {
          const prevMood = currentMood;
          refreshMood();
          if (currentMood !== prevMood) {
            broadcastSnapshot();
          }
        }
      }

      // Drunk-state autonomous micro-behaviors (lifewater self-sober, drunk micro-nap/truth, tipsy toast)
      if (maybeRunDrunkAutonomy(idleSec, hasActiveAgent)) {
        break;
      }

      // Autonomous quiet evening sip when relaxed (between 12s..120s pause, low BAC, every ~14 min)
      const now = Date.now();
      const hour = new Date().getHours();
      if (
        !nowAfk &&
        !hasActiveAgent &&
        !wiggleActive &&
        !seqTimer &&
        !musicState?.playing &&
        (hour >= 19 || hour <= 3) &&
        bac < 28 &&
        idleSec >= 12 &&
        idleSec <= 120 &&
        now - lastAutonomousSipAt >= 14 * 60 * 1000
      ) {
        lastAutonomousSipAt = now;
        addBac(4);
        playSequence([{ mood: "drinking", gif: "pip_07.gif", durationMs: 1250, oneShot: true }]);
        break;
      }
      break;
    }

    case "headpat": {
      const now = Date.now();
      if (now - lastHeadpatAt < 3800) break;
      lastHeadpatAt = now;
      recordPat();
      checkAndAnnounceAchievements(2200);
      const tier = drunkTier();
      if (tier === "lifewater") {
        playSequence([
          { mood: "ethanol", gif: "pip_01.gif", durationMs: 1400 },
          { mood: "idle_drunk", gif: "pip_37.gif", durationMs: 1600 }
        ]);
        speakLiving("99.5%核子量子超辐射时被摸头", "兴奋播报居民耐力满点，顺便夸自己发着蓝光很酷", lineFor("headpat_drunk") || "嘿嘿…发着蓝光还敢摸头，居民耐力拉满啦！☢️✨", "ethanol", 3800);
      } else if (tier === "drunk") {
        playSequence([
          { mood: "idle_drunk", gif: "pip_37.gif", durationMs: 1400 },
          { mood: "idle_drunk", gif: "pip_46.gif", durationMs: 1400 }
        ]);
        speakLiving("高辐射状态时被轻轻摸头", "感动称自己快变友善尸鬼了，顺便讨一针消辐宁", lineFor("headpat_drunk") || "唔嗯…全身绿油油还被温柔顺毛，记得赏我一针消辐宁呀…☢️", "normal", 3800);
      } else if (tier === "tipsy") {
        playSequence([
          { mood: "petted", gif: "pip_49.gif", durationMs: 1100, oneShot: true },
          { mood: "idle_tipsy", gif: "pip_35.gif", durationMs: 1500 }
        ]);
        speakLiving("轻度辐射状态被摸头", "开心回应辐射焦虑减半", lineFor("headpat_tipsy") || "嘿嘿好舒服～感觉辐射焦虑瞬间降了一半！👍", "normal", 3800);
      } else {
        playSequence([
          { mood: "petted", gif: "pip_38.gif", durationMs: 1200 },
          { mood: "petted", gif: "pip_48.gif", durationMs: 1500 }
        ]);
        speakLiving("安全状态被居民轻轻摸头", "避难所小子超开心，连狗肉都摇起尾巴，宣布幸运加一", lineFor("headpat"), "normal", 3800);
      }
      break;
    }

    case "dance_tv": {
      recordSeenGif("pip_59.gif");
      broadcast({ type: "dance_tv", durationMs: 14000 });
      sendBubble("📺 避难所舞厅时间到～看小子来段战前霹雳舞！", "success", 4200);
      checkAndAnnounceAchievements(2800);
      break;
    }

    case "wiggle_break": {
      cancelSequence();
      triggerWiggleBreak(ev.message);
      break;
    }

    case "wiggle_dismiss": {
      wiggleActive = false;
      if (ev.action === "snooze") {
        wiggleSnoozeUntil = Date.now() + 10 * 60 * 1000;
        playSequence([
          { mood: "deadpan", gif: "pip_14.gif", durationMs: 620, oneShot: true },
          { mood: "deadpan", gif: "pip_45.gif", durationMs: 2800 }
        ]);
        sendBubble("好吧居民，延后 10 分钟！但监督官盯着您的耐力条呢！", "normal", 4400);
      } else {
        codingSeconds = 0;
        wiggleSnoozeUntil = 0;
        bac = Math.max(0, bac - 15);
        playSequence([
          { mood: "drinking", gif: "pip_07.gif", durationMs: 1800, oneShot: true },
          { mood: "success", gif: "pip_50.gif", durationMs: 1800 }
        ]);
        sendBubble("太棒了居民！喝水拉伸已完成，S.P.E.C.I.A.L. 活力满格！👍💧", "success", 4800);
      }
      break;
    }

    case "bubble": {
      if (ev.mood) setMoodOverride(String(ev.mood), Number(ev.durationMs || 4500));
      sendBubble(String(ev.text || ""), ev.tone || "normal", Number(ev.durationMs || 5000));
      break;
    }

    case "sensor_lid_closing": {
      if (!userSettings.physicalSensorsEnabled) break;
      const angle = Number(ev.angle || 65);
      playSequence([{ mood: "peek", gif: "pip_42.gif", durationMs: 3200 }]);
      speakLiving(
        "居民正在把笔记本屏幕缓缓合低",
        `当前屏幕开合角约 ${angle}°，避难所小子扒着窗口边架起望远镜张望`,
        `屏幕盖压到 ${angle}° 啦…居民这是准备封闭避难所大门了吗？👀`,
        "normal",
        4600
      );
      break;
    }

    case "sensor_lid_opened": {
      if (!userSettings.physicalSensorsEnabled) break;
      const angle = Number(ev.angle || 105);
      playSequence([
        { mood: "petted", gif: "pip_49.gif", durationMs: 950, oneShot: true },
        { mood: "idle_sober", gif: "pip_31.gif", durationMs: 1400, oneShot: true }
      ]);
      speakLiving(
        "居民突然掀开了笔记本屏幕盖子",
        `屏幕一下掀到了 ${angle}°，避难所小子先吓一跳随后热情挥手欢迎`,
        "避难所大门开启！欢迎回到联邦桌面，居民！👍",
        "success",
        4600
      );
      break;
    }

    case "sensor_overheat": {
      if (!userSettings.physicalSensorsEnabled) break;
      const tempText = ev.tempC ? `电池温度约 ${ev.tempC}°C` : `系统热状态 ${ev.thermalState || "serious"}`;
      playSequence([
        { mood: "dizzy", gif: "pip_13.gif", durationMs: 2200 },
        { mood: "idle_drunk", gif: "pip_37.gif", durationMs: 2200 }
      ]);
      speakLiving(
        "居民的 Mac 机身明显发烫了",
        `${tempText}，避难所小子满头大汗调侃核聚变核心快过热了`,
        ev.tempC
          ? `警报！核心温度已达 ${ev.tempC}°C！这台终端快堪比发光海高温啦🥵`
          : "呜哇电脑好烫！核聚变核心冷却风扇快撑不住啦🥵",
        "ethanol",
        5400
      );
      break;
    }

    case "sensor_cooled": {
      if (!userSettings.physicalSensorsEnabled) break;
      playSequence([{ mood: "petted", gif: "pip_38.gif", durationMs: 2200 }]);
      speakLiving(
        "刚才发烫的 Mac 终于降温凉快下来了",
        "避难所小子舒了口气，播报冷却系统运行良好",
        "呼～终端终于降温啦！避难所恒温系统恢复绿灯👍🧊",
        "success",
        4200
      );
      break;
    }

    case "sensor_dim_ambient": {
      if (!userSettings.physicalSensorsEnabled) break;
      const pct = Number(ev.brightnessPct ?? 15);
      playSequence([{ mood: "idle_tipsy", gif: "pip_35.gif", durationMs: 2400 }]);
      speakLiving(
        "居民把屏幕调得很暗，周围进入暗夜模式",
        `当前屏幕亮度仅 ${pct}%，Pip-Boy 夜视模式开启`,
        "环境光线变暗啦…Pip-Boy 夜视模式已就绪，注意保护眼睛哦居民🌙",
        "normal",
        4800
      );
      break;
    }

    case "sensor_bright_flash": {
      if (!userSettings.physicalSensorsEnabled) break;
      playSequence([
        { mood: "error", gif: "pip_21.gif", durationMs: 1200 },
        { mood: "deadpan", gif: "pip_18.gif", durationMs: 2000 }
      ]);
      speakLiving(
        "居民突然把屏幕亮度拉满，强光晃眼",
        "避难所小子连忙戴上黑超墨镜吐槽像刚走出避难所见太阳",
        "哇好刺眼！！刚出 111 号避难所见到太阳都没这么亮，快递副墨镜☀️🕶️",
        "normal",
        4600
      );
      break;
    }

    case "sensor_force_squish": {
      if (!userSettings.physicalSensorsEnabled) break;
      recordPat();
      checkAndAnnounceAchievements(2200);
      playSequence([
        { mood: "petted", gif: "pip_49.gif", durationMs: 1200 },
        { mood: "petted", gif: "pip_48.gif", durationMs: 1800 }
      ]);
      speakLiving(
        "居民用触控板 Force Touch 用力深按把避难所小子按扁了",
        "搞笑播报检测到高强度物理压力测试",
        "啪唧！！别再用力深按啦，避难所小子可不是防核压扁测试样本！！💫",
        "normal",
        4200
      );
      break;
    }

    case "music_toggle": {
      const nextEnabled = ev.enabled !== undefined ? Boolean(ev.enabled) : !musicEnabled;
      saveUserSettings({ musicEnabled: nextEnabled });
      if (!musicEnabled) {
        sendBubble("📻 已暂停电台联动，静默站岗模式～", "normal", 3200);
      } else {
        sendBubble("📻 钻石城电台联动已开启！放首歌让小子摇起来！", "success", 3600);
        void syncMusic();
      }
      refreshMood(true);
      broadcastSnapshot();
      break;
    }

    case "music_mock": {
      if (ev.playing === false) {
        musicMockUntil = 0;
        musicState = null;
        lastAnnouncedTrack = "";
        refreshMood(true);
        broadcastSnapshot();
        break;
      }
      const title = String(ev.title || "夜に駆ける");
      const artist = String(ev.artist || "YOASOBI");
      const genre = String(ev.genre || "J-Pop");
      const rawBpm = Number(ev.bpm || 0);
      const { vibe, bpm } = classifyTrack(title, artist, genre, rawBpm);
      const effectiveVibe = ev.vibe || vibe;
      musicState = {
        playing: true,
        app: String(ev.app || "Music"),
        title,
        artist,
        album: String(ev.album || ""),
        genre,
        vibe: effectiveVibe,
        bpm: rawBpm > 0 ? rawBpm : bpm,
        position: 0,
        duration: 210
      };
      musicMockUntil = Date.now() + Number(ev.durationMs || 25000);
      announceTrackIfChanged(musicState, true);
      refreshMood(true);
      broadcastSnapshot();
      break;
    }

    case "t3code_badge": {
      const badgeCount = Number(ev.badgeCount || 1);
      notifyT3CodeTransition(
        "done",
        badgeCount > 1 ? `T3 Code (${badgeCount}条待看)` : "T3 Code 完工",
        "T3 Code 后台任务刚跑完或有新回复"
      );
      break;
    }

    case "t3code_badge_cleared": {
      if (activeJumpTarget?.bundleId === "com.t3tools.t3code") {
        activeJumpTarget = null;
        broadcastSnapshot();
      }
      break;
    }

    default: {
      refreshMood();
      broadcastSnapshot();
    }
  }
}

// Poll Herdr socket every 2s for live multi-agent discovery ("避难所吧台开趴分身术")
async function syncHerdr() {
  const snap = await pollHerdrAgents();
  herdrConnected = snap.connected;
  if (!snap.connected) return;

  const seenPaneIds = new Set<string>();
  for (const a of snap.agents) {
    seenPaneIds.add(a.paneId);
    const prev = agents.get(a.paneId);
    const label = a.workspaceLabel
      ? `${a.agent}·${shortLabel(a.workspaceLabel)}`
      : `${a.agent}·${a.paneId}`;

    const mappedStatus: AgentRecord["status"] =
      a.status === "working" ? "working" :
      a.status === "blocked" ? "blocked" :
      a.status === "done" ? "done" : "idle";

    // Detect fresh Herdr completion transition
    if (typeof a.completionSeq === "number") {
      const prevSeq = lastHerdrCompletionSeq.get(a.paneId);
      if (prevSeq !== undefined && a.completionSeq > prevSeq) {
        markActivity();
        armJumpTarget({
          label: `${label} 完工`,
          reason: "done",
          appHints: inferAppHintsForAgent("herdr"),
          titleHint: a.workspaceLabel || (a.cwd ? shortLabel(a.cwd) : undefined),
          herdrPaneId: a.paneId,
          alreadyFocusedPane: a.focused,
          ttlMs: 55000
        });
        const hTier = drunkTier();
        playSequence(
          hTier === "drunk" || hTier === "lifewater"
            ? [
                { mood: "drinking", gif: "pip_03.gif", durationMs: 1370, oneShot: true },
                { mood: "idle_drunk", gif: "pip_15.gif", durationMs: 2400 }
              ]
            : [
                { mood: "success", gif: "pip_29.gif", durationMs: 960, oneShot: true },
                { mood: "success", gif: "pip_50.gif", durationMs: 2600 }
              ]
        );
        sendBubble(
          hTier === "drunk" || hTier === "lifewater" ? `${label} 完工啦！！嗝——必须满上！🍷` : `${label} 完工啦！🍷`,
          "success",
          4800
        );
      }
      lastHerdrCompletionSeq.set(a.paneId, a.completionSeq);
    }

    // Detect fresh Herdr blocked/approval transition
    if (mappedStatus === "blocked") {
      if (!lastHerdrBlockedSet.has(a.paneId)) {
        lastHerdrBlockedSet.add(a.paneId);
        armJumpTarget({
          label: `${label} 等审批`,
          reason: "blocked",
          appHints: inferAppHintsForAgent("herdr"),
          titleHint: a.workspaceLabel || (a.cwd ? shortLabel(a.cwd) : undefined),
          herdrPaneId: a.paneId,
          alreadyFocusedPane: a.focused,
          ttlMs: 65000
        });
      }
    } else {
      lastHerdrBlockedSet.delete(a.paneId);
    }
    // Auto-clear Herdr jump target if user already focused that pane
    if (activeJumpTarget?.herdrPaneId === a.paneId && a.focused && isFocusedOnAppHints(activeJumpTarget.appHints)) {
      activeJumpTarget = null;
    }

    // Don't clobber rich tool detail from pi/omp extension if it updated in the last 3s
    const recentlyUpdatedByBridge = prev && !prev.fromHerdr && (Date.now() - prev.lastUpdatedAt < 3000);
    if (!recentlyUpdatedByBridge) {
      upsertAgent(a.paneId, {
        label,
        source: "herdr",
        status: mappedStatus,
        detail: a.title || (mappedStatus === "blocked" ? "等你审批" : undefined),
        focused: a.focused,
        fromHerdr: true
      });
    } else if (prev) {
      prev.focused = a.focused;
      prev.label = label;
    }

    if (mappedStatus === "working" || mappedStatus === "blocked") {
      markActivity();
    }
  }

  // Prune closed Herdr panes
  for (const [id, rec] of agents.entries()) {
    if (rec.fromHerdr && !seenPaneIds.has(id)) {
      agents.delete(id);
    }
  }

  refreshMood();
  broadcastSnapshot();
}

// 1-second heartbeat: sedentary timer, BAC gentle decay, stale non-herdr prune, late-night check
setInterval(() => {
  const now = Date.now();
  const hasActiveAgent = [...agents.values()].some((a) => a.status === "working" || a.status === "blocked");
  const idleSinceSec = (now - lastActivityAt) / 1000;

  if (!isScreenLocked && (hasActiveAgent || idleSinceSec < 180)) {
    codingSeconds += 1;
    ensureTodayStats();
    dailyStats.activeSeconds += 1;
    if (bac > dailyStats.peakBac) dailyStats.peakBac = bac;
  } else if (idleSinceSec > 480) {
    // Auto-reset sedentary timer if user actually took an 8+ min break
    codingSeconds = 0;
  }

  // Lightweight bubble countdown timer tick & completion
  if (activeTimer) {
    if (now >= activeTimer.endsAt) {
      const doneLabel = activeTimer.label || "倒计时";
      activeTimer = null;
      ensureTodayStats();
      dailyStats.timersDone += 1;
      const tTier = drunkTier();
      if (tTier === "drunk" || tTier === "lifewater") {
        playSequence([
          { mood: "idle_drunk", gif: "pip_40.gif", durationMs: 1100 },
          { mood: "drinking", gif: "pip_03.gif", durationMs: 1400, oneShot: true }
        ]);
        broadcast({ type: "timer_done", label: doneLabel });
        sendBubble(lineFor("timer_done_drunk", { label: doneLabel }) || `滴——！差点被辐射晃迷糊了！「${doneLabel}」时间到啦居民！⏰`, "success", 7000);
      } else {
        playSequence([
          { mood: "drinking", gif: "pip_03.gif", durationMs: 1370, oneShot: true },
          { mood: "success", gif: "pip_50.gif", durationMs: 2400 }
        ]);
        broadcast({ type: "timer_done", label: doneLabel });
        sendBubble(`⏰ 居民，「${doneLabel}」倒计时到点啦！大拇指提醒👍`, "success", 7000);
      }
      broadcastSnapshot();
    } else {
      // Push 1s timer countdown update cleanly
      broadcastSnapshot();
    }
  }

  // Natural sobering metabolism per second (faster recovery when very drunk!)
  if (bac > 0) {
    const basePerMin = config.bac?.decayPerMinute ?? 1.8;
    const ratePerMin = bac >= 70 ? basePerMin * 1.45 : (hasActiveAgent ? basePerMin * 0.6 : basePerMin);
    bac = Math.max(0, bac - ratePerMin / 60);
    syncDrunkTierTransition(true);
  }

  // Trigger anti-sedentary tactical wiggle when threshold reached
  const targetSec = (userSettings.sedentaryMinutes ?? 45) * 60;
  if (!wiggleActive && codingSeconds >= targetSec && now >= wiggleSnoozeUntil) {
    triggerWiggleBreak();
  }

  // Prune stale non-herdr agents (4 min for Magpie clones, 30 min for direct bridges)
  for (const [id, rec] of agents.entries()) {
    if (rec.fromMagpie && now - rec.lastUpdatedAt > 4 * 60 * 1000) {
      agents.delete(id);
    } else if (!rec.fromHerdr && !rec.fromMagpie && now - rec.lastUpdatedAt > 30 * 60 * 1000) {
      agents.delete(id);
    }
  }

  // Late-night gentle reminder once per hour between 00:00 and 04:59
  const hour = new Date().getHours();
  if (hour >= 0 && hour <= 4 && hour !== lateNightAlertedHour && idleSinceSec < 120) {
    lateNightAlertedHour = hour;
    sendBubble(lineFor("late_night", { hour }), "normal", 6000);
  }

  const prevMood = currentMood;
  const hadJump = Boolean(activeJumpTarget);
  const liveJump = getActiveJumpTarget();
  const ethanolJustExpired = ethanolToastUntil > 0 && now >= ethanolToastUntil;
  if (ethanolJustExpired) ethanolToastUntil = 0;
  refreshMood();
  if (codingSeconds % 20 === 0 && (bac > 0 || dailyStats.activeSeconds > 0)) {
    scheduleSaveBacState();
  }
  if (prevMood !== currentMood || (hadJump && !liveJump) || ethanolJustExpired || codingSeconds % 15 === 0) {
    broadcastSnapshot();
  }
}, 1000);

// Warm-cache autonomous diary reflection check (runs every 15s; only fires in the 3m20s~4m24s idle sweet spot before 5m KV-cache TTL)
setInterval(() => {
  if (!userSettings.llmEnabled || isScreenLocked) return;
  void maybeReflectWarmSession(getLlmConfig()).then((note) => {
    if (note && !isUserAfk && !wiggleActive) {
      broadcast({ type: "bubble", text: `📓 避难所小子在日志记了一笔：${note.text}`, tone: "normal", durationMs: 5200 });
    }
  });
}, 15000);

// Scheduled daily Memory GC + periodic LLM consolidation (runs 20s after boot & every 30 min)
setTimeout(() => {
  if (!isScreenLocked) {
    void maybeAutoConsolidateMemory(getLlmConfig());
  }
}, 20_000);

setInterval(() => {
  if (isScreenLocked) return;
  void maybeAutoConsolidateMemory(getLlmConfig());
}, 30 * 60 * 1000);

function announceTrackIfChanged(info: NowPlayingInfo, isMock = false, resumedFromLongSilence = false) {
  const key = `${info.app}:${info.title}:${info.artist}`;
  if (key === lastAnnouncedTrack) return;
  lastAnnouncedTrack = key;
  if (!isMock) {
    recordSongPlay(info.title, info.artist);
    ensureTodayStats();
    const sk = `${info.title}||${info.artist}`;
    dailyStats.songs[sk] = {
      title: info.title,
      artist: info.artist,
      count: (dailyStats.songs[sk]?.count || 0) + 1
    };
  }
  // Routine playlist track changes stay silent (she just grooves to the new BPM/vibe!).
  // Only occasionally comment when explicitly testing, or starting a fresh music session after >=20m quiet,
  // or very rarely (>=30m cooldown & not in deep flow / AFK / locked).
  const now = Date.now();
  const canChatter =
    isMock ||
    (
      !isScreenLocked &&
      !isUserAfk &&
      !wiggleActive &&
      !isInDeepFlow() &&
      now - lastMusicBubbleAt >= 30 * 60 * 1000 &&
      (resumedFromLongSilence || Math.random() < 0.2)
    );
  if (!canChatter) return;
  lastMusicBubbleAt = now;
  const lineKey = `music_${info.vibe}`;
  const artistStr = info.artist ? ` — ${info.artist}` : "";
  const fallback = lineFor(lineKey, { title: info.title.slice(0, 24), artist: artistStr });
  speakLiving(
    "正在播放的音乐切歌了",
    `歌名《${info.title}》${artistStr}，氛围：${info.vibe}`,
    fallback,
    "normal",
    5000
  );
}

async function syncMusic() {
  if (!musicEnabled) return;
  if (Date.now() < musicMockUntil) return;

  const info = await pollNowPlaying();
  const prevPlaying = Boolean(musicState?.playing);
  const prevKey = musicState ? `${musicState.app}:${musicState.title}:${musicState.artist}` : "";
  musicState = info;

  if (info?.playing) {
    const resumedFromLongSilence = !prevPlaying && (Date.now() - musicPausedSinceAt >= 20 * 60 * 1000);
    const nextKey = `${info.app}:${info.title}:${info.artist}`;
    if (nextKey !== prevKey) {
      announceTrackIfChanged(info, false, resumedFromLongSilence);
      refreshMood(true);
      broadcastSnapshot();
    } else if (!prevPlaying) {
      refreshMood(true);
      broadcastSnapshot();
    }
  } else if (prevPlaying) {
    musicPausedSinceAt = Date.now();
    // Keep lastAnnouncedTrack intact across pause/resume so resuming the same track never double-counts!
    refreshMood(true);
    broadcastSnapshot();
  }
}

// Poll local battery & network health every 15s (zero permissions, zero external requests)
async function syncSystemHealth() {
  const next = await pollSystemHealth();
  const prev = sysHealth;
  sysHealth = next;

  if (!sysSeeded) {
    sysSeeded = true;
    lowBatteryAlerted = Boolean(next.hasBattery && !next.onAC && (next.batteryPct ?? 100) <= 15);
    wasOffline = !next.online;
    return;
  }

  if (!userSettings.systemAlertsEnabled || isScreenLocked) return;

  // Battery low alert (once per discharge cycle)
  if (next.hasBattery && next.batteryPct !== null) {
    if (!next.onAC && next.batteryPct <= 15 && !lowBatteryAlerted) {
      lowBatteryAlerted = true;
      if (!seqTimer && !wiggleActive) {
        playSequence([{ mood: "sleepy", gif: "pip_40.gif", durationMs: 2200 }]);
      }
      sendBubble(`🔋 电量只剩 ${next.batteryPct}% 啦，快插上电源吧，别半路黑屏咯～`, "error", 6200);
    } else if (next.onAC && !prev.onAC && (lowBatteryAlerted || (prev.batteryPct ?? 100) <= 25)) {
      lowBatteryAlerted = false;
      if (!seqTimer && !wiggleActive) {
        playSequence([{ mood: "success", gif: "pip_48.gif", durationMs: 2000 }]);
      }
      sendBubble("⚡ 插上电源啦！满血回电，继续愉快整活～", "success", 4200);
    } else if (next.onAC && next.batteryPct >= 30) {
      lowBatteryAlerted = false;
    }
  }

  // Network offline / back online
  if (!next.online && !wasOffline) {
    wasOffline = true;
    if (!seqTimer && !wiggleActive) {
      playSequence([{ mood: "error", gif: "pip_47.gif", durationMs: 2000 }]);
    }
    sendBubble("📡 欸，断网啦！要是 Agent 一直转圈不是模型卡了，是网掉了～", "error", 6200);
  } else if (next.online && wasOffline) {
    wasOffline = false;
    if (!seqTimer && !wiggleActive) {
      playSequence([{ mood: "idle_sober", gif: "pip_38.gif", durationMs: 1800 }]);
    }
    sendBubble("🌐 网络恢复啦！又满格复活咯～", "success", 4200);
  }
}

setInterval(() => {
  void syncSystemHealth();
}, 15000);

// Poll Magpie gateway (auto-discovered on host; completely silent no-op if Magpie isn't installed/running)
async function syncMagpieStatusAndQuota() {
  if (!userSettings.magpieEnabled) {
    if (magpieStatus.connected) {
      magpieStatus = { ...magpieStatus, connected: false, lowQuotas: [] };
      broadcastSnapshot();
    }
    return;
  }

  const probe = await probeMagpieStatus();
  magpieStatus.installed = probe.installed;
  magpieStatus.connected = probe.running;
  magpieStatus.version = probe.version;
  magpieStatus.gatewayUrl = probe.url;
  if (!probe.running) return;

  const [today, lows] = await Promise.all([
    pollMagpieTodaySummary(),
    pollMagpieLowQuotas(15)
  ]);

  if (today) {
    magpieStatus.todayCostUsd = Math.round(today.costUsd * 1000) / 1000;
    magpieStatus.todayInputTokens = today.inputTokens;
    magpieStatus.todayOutputTokens = today.outputTokens;
    const sumTokens = today.inputTokens + today.outputTokens;
    if (sumTokens > totalTokensToday) {
      totalTokensToday = sumTokens;
    }
  }

  magpieStatus.lowQuotas = lows.slice(0, 4);

  // One-time gentle alert per low-quota provider/window (never spams!)
  const now = Date.now();
  if (!isInDeepFlow() && !isUserAfk && !wiggleActive) {
    for (const q of lows) {
      const qKey = `${q.provider}:${q.window}`;
      if (!alertedMagpieQuotas.has(qKey) && now - lastMagpieBubbleAt >= 25000) {
        alertedMagpieQuotas.add(qKey);
        lastMagpieBubbleAt = now;
        sendBubble(
          lineFor("magpie_quota_low", { provider: q.provider, window: q.window, rem: q.remainingPct }),
          "ethanol",
          6000
        );
        break;
      }
    }
  }

  broadcastSnapshot();
}

interface PendingMagpieSession {
  key: string;
  agent: string;
  session: string;
  model: string;
  firstAt: number;
  lastRowAt: number;
  calls: number;
  totalDurationMs: number;
  lastStop: string;
}

const pendingMagpieSessions = new Map<string, PendingMagpieSession>();
const alertedAgStepBySession = new Map<string, number>();

function inspectAntigravityTranscript(sessionId: string): { state: "working" | "done" | "unknown"; stepIndex: number } {
  const cleanId = sessionId.trim();
  if (!cleanId || !/^[a-zA-Z0-9_-]{8,64}$/.test(cleanId)) {
    return { state: "unknown", stepIndex: 0 };
  }
  const p = path.join(os.homedir(), ".gemini", "antigravity", "brain", cleanId, ".system_generated", "logs", "transcript.jsonl");
  try {
    const st = fs.statSync(p);
    if (st.size === 0) return { state: "unknown", stepIndex: 0 };
    const readLen = Math.min(st.size, 32768);
    const fd = fs.openSync(p, "r");
    let tail = "";
    try {
      const buf = Buffer.allocUnsafe(readLen);
      fs.readSync(fd, buf, 0, readLen, st.size - readLen);
      tail = buf.toString("utf8");
    } finally {
      fs.closeSync(fd);
    }
    const lines = tail.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      try {
        const obj = JSON.parse(lines[i]);
        const stepIndex = Number(obj?.step_index || 0);
        const type = String(obj?.type || "");
        const status = String(obj?.status || "");
        const hasToolCalls = Array.isArray(obj?.tool_calls) && obj.tool_calls.length > 0;
        const hasContent = typeof obj?.content === "string" && obj.content.trim().length > 0;
        if (type === "PLANNER_RESPONSE" && status === "DONE" && !hasToolCalls && hasContent) {
          return { state: "done", stepIndex };
        }
        return { state: "working", stepIndex };
      } catch {
        // incomplete first chunk line if truncated; continue upward
      }
    }
    return { state: "unknown", stepIndex: 0 };
  } catch {
    return { state: "unknown", stepIndex: 0 };
  }
}

function finalizeMagpieSessionDone(s: PendingMagpieSession) {
  const shortSess = s.session ? s.session.slice(0, 4) : "live";
  const agentId = `magpie:${s.agent}:${shortSess}`;
  upsertAgent(agentId, {
    label: `${s.agent}·${shortSess}`,
    source: "magpie",
    status: "done",
    detail: s.model,
    fromMagpie: true
  });

  const magpieHints = inferAppHintsForAgent(s.agent);
  const labelName = s.agent.toLowerCase() === "antigravity" ? "Antigravity" : s.agent;
  armJumpTarget({
    label: `${labelName} 完工`,
    reason: "done",
    appHints: magpieHints,
    ttlMs: 60000
  });

  const now = Date.now();
  const canSpeak = !wiggleActive && !seqTimer && !isUserAfk && (now - lastMagpieBubbleAt >= 18000);
  if (!isFocusedOnAppHints(magpieHints) && canSpeak && !isInDeepFlow()) {
    lastMagpieBubbleAt = now;
    const totalSec = Math.max(1, Math.round(s.totalDurationMs / 1000));
    playSequence([
      { mood: "success", gif: "pip_29.gif", durationMs: 960, oneShot: true },
      { mood: "success", gif: "pip_48.gif", durationMs: 1800 }
    ]);
    speakLiving(
      "后台AI助手终于把任务全部跑完了",
      `${labelName} 刚把一整轮任务跑完（共 ${s.calls} 步，累计耗时 ${totalSec} 秒），自然提醒朋友点一下避难所小子切回去看看`,
      `🍷 ${labelName} 终于跑完啦！点我一下切回去验收～`,
      "success",
      5200
    );
  }
  refreshMood();
  broadcastSnapshot();
}

function settleMagpieAgentStatus(s: PendingMagpieSession, status: "done" | "idle" = "done") {
  const shortSess = s.session ? s.session.slice(0, 4) : "live";
  const agentId = `magpie:${s.agent}:${shortSess}`;
  upsertAgent(agentId, {
    label: `${s.agent}·${shortSess}`,
    source: "magpie",
    status,
    detail: s.model,
    fromMagpie: true
  });
  refreshMood();
  broadcastSnapshot();
}

function checkSettledMagpieSessions() {
  if (pendingMagpieSessions.size === 0) return;
  const now = Date.now();
  const TOOL_STOPS = new Set(["tool_use", "tool_calls", "function_call"]);
  const FINAL_STOPS = new Set(["end_turn", "stop"]);

  for (const [key, s] of [...pendingMagpieSessions.entries()]) {
    const quietMs = now - s.lastRowAt;
    const isAg = s.agent.toLowerCase().includes("antigravity");

    if (isAg && s.session) {
      const tr = inspectAntigravityTranscript(s.session);
      if (tr.state === "done") {
        const prevAlerted = alertedAgStepBySession.get(s.session) ?? -1;
        pendingMagpieSessions.delete(key);
        if (tr.stepIndex > prevAlerted) {
          alertedAgStepBySession.set(s.session, tr.stepIndex);
          finalizeMagpieSessionDone(s);
        } else {
          settleMagpieAgentStatus(s, "done");
        }
        continue;
      }
      if (tr.state === "working") {
        // Still executing tool calls or thinking! Keep working unless truly abandoned (>180s quiet)
        if (quietMs > 180_000) {
          pendingMagpieSessions.delete(key);
          settleMagpieAgentStatus(s, "idle");
        }
        continue;
      }
      // Fallback if transcript file unavailable: require 28s of complete silence
      if (quietMs >= 28_000) {
        pendingMagpieSessions.delete(key);
        finalizeMagpieSessionDone(s);
      }
      continue;
    }

    // Non-Antigravity Magpie agents (Cursor / Claude / Codex / Zed / etc.)
    if (TOOL_STOPS.has(s.lastStop)) {
      if (quietMs > 150_000) {
        pendingMagpieSessions.delete(key);
        settleMagpieAgentStatus(s, "idle");
      }
      continue;
    }
    if (FINAL_STOPS.has(s.lastStop) && quietMs >= 3500) {
      pendingMagpieSessions.delete(key);
      finalizeMagpieSessionDone(s);
      continue;
    }
    if (!s.lastStop && quietMs >= 25_000) {
      pendingMagpieSessions.delete(key);
      if (s.totalDurationMs >= 4000 || s.calls >= 2) {
        finalizeMagpieSessionDone(s);
      } else {
        settleMagpieAgentStatus(s, "idle");
      }
    }
  }
}

async function syncMagpieUsage() {
  if (!userSettings.magpieEnabled || !magpieStatus.connected) return;
  const rows = await pollMagpieRecentUsage("10m");
  if (rows.length === 0) {
    magpieUsageSeeded = true;
    return;
  }

  // First poll: seed seen keys without firing retro-bubbles, just capture latest model & recent active sessions
  if (!magpieUsageSeeded) {
    magpieUsageSeeded = true;
    const now = Date.now();
    for (const r of rows) {
      seenMagpieReqKeys.add(r.key);
    }
    const latest = rows[rows.length - 1];
    if (latest) {
      magpieStatus.latestAgent = latest.agent;
      magpieStatus.latestModel = latest.servedModel || latest.model;
    }
    // Seed active clones from last 2 minutes
    for (const r of rows) {
      if (now - r.timeMs <= 2 * 60 * 1000 && r.agent) {
        const shortSess = r.session ? r.session.slice(0, 4) : "live";
        const id = `magpie:${r.agent}:${shortSess}`;
        upsertAgent(id, {
          label: `${r.agent}·${shortSess}`,
          source: "magpie",
          status: r.isError ? "error" : "done",
          detail: r.servedModel || r.model,
          fromMagpie: true
        });
      }
    }
    broadcastSnapshot();
    return;
  }

  // Prevent unbounded set growth
  if (seenMagpieReqKeys.size > 600) {
    const recent = rows.map((r) => r.key);
    seenMagpieReqKeys.clear();
    for (const k of recent) seenMagpieReqKeys.add(k);
  }

  let anyNew = false;
  const now = Date.now();
  for (const r of rows) {
    if (seenMagpieReqKeys.has(r.key)) continue;
    seenMagpieReqKeys.add(r.key);

    // CRITICAL: Skip 避难所小子's own internal LLM brain calls so she NEVER self-loops!
    if (isRecentInternalLlmCall(r.servedModel || r.model, r.timeMs, r.outputTokens, r.agent)) {
      continue;
    }

    anyNew = true;

    magpieStatus.latestAgent = r.agent;
    magpieStatus.latestModel = r.servedModel || r.model;
    recordModelUse(r.servedModel || r.model);
    magpieStatus.todayCostUsd = Math.round((magpieStatus.todayCostUsd + r.costUsd) * 1000) / 1000;
    markActivity();

    // Update BAC gently from Magpie tokens (capped at +1.5%/req and soft ceiling 65% so AI chatter never pins her at 99%!)
    const turnTokens = r.inputTokens + r.outputTokens + r.reasoningTokens;
    if (turnTokens > 0 && now - lastDirectBridgeTurnAt > 2500 && bac < 65) {
      totalTokensToday += turnTokens;
      const perPct = (config.bac?.tokensPerPercent ?? 45000) * 1.3;
      addBac(Math.min(1.5, Math.max(0, 65 - bac), turnTokens / perPct));
    }

    // Track cross-agent live state: while requests arrive, agent is WORKING (unless delayed Antigravity log for an already-settled step!)
    const shortSess = r.session ? r.session.slice(0, 4) : "live";
    const id = `magpie:${r.agent}:${shortSess}`;
    const isAgRow = r.agent.toLowerCase().includes("antigravity");
    let alreadySettledAg = false;
    if (!r.isError && isAgRow && r.session) {
      const trNow = inspectAntigravityTranscript(r.session);
      const prevAlerted = alertedAgStepBySession.get(r.session) ?? -1;
      if (trNow.state === "done" && trNow.stepIndex <= prevAlerted) {
        alreadySettledAg = true;
      }
    }
    upsertAgent(id, {
      label: `${r.agent}·${shortSess}`,
      source: "magpie",
      status: r.isError ? "error" : (alreadySettledAg ? "done" : "working"),
      detail: r.servedModel || r.model,
      fromMagpie: true
    });

    // Smart non-spammy reactions to meaningful Magpie events
    const canSpeak = !wiggleActive && !seqTimer && !isUserAfk && (now - lastMagpieBubbleAt >= 20000);
    const magpieHints = inferAppHintsForAgent(r.agent);
    if (r.isError) {
      errorStreak += 1;
      recordError();
      pendingMagpieSessions.delete(id);
      armJumpTarget({
        label: `${r.agent} 报错`,
        reason: "error",
        appHints: magpieHints
      });
      if (canSpeak) {
        lastMagpieBubbleAt = now;
        const errShort = (r.errorType || r.errorMessage || "请求失败").slice(0, 28);
        playSequence([
          { mood: "error", gif: "pip_47.gif", durationMs: 1800 },
          { mood: "error", gif: "pip_46.gif", durationMs: 1600 }
        ]);
        speakLiving(
          "AI助手请求出错了",
          `助手 ${r.agent} 报错：${errShort}`,
          lineFor("magpie_error", { agent: r.agent, err: errShort }),
          "error",
          5200
        );
      }
    } else if (!alreadySettledAg) {
      errorStreak = 0;
      // Record active turn into pendingMagpieSessions — completion is ONLY announced once the full task truly settles!
      const prevSess = pendingMagpieSessions.get(id);
      pendingMagpieSessions.set(id, {
        key: id,
        agent: r.agent,
        session: r.session,
        model: r.servedModel || r.model,
        firstAt: prevSess ? prevSess.firstAt : now,
        lastRowAt: now,
        calls: (prevSess?.calls || 0) + 1,
        totalDurationMs: (prevSess?.totalDurationMs || 0) + r.durationMs,
        lastStop: r.upstreamStop || ""
      });

      if (r.swapped && canSpeak && !isInDeepFlow()) {
        lastMagpieBubbleAt = now;
        playSequence([{ mood: "idle_sober", gif: "pip_40.gif", durationMs: 1400 }]);
        speakLiving(
          "Magpie自动切换了模型",
          `${r.agent} 被无缝切换到了 ${r.servedModel || r.model}`,
          lineFor("magpie_swap", { agent: r.agent, model: r.servedModel || r.model }),
          "normal",
          4800
        );
      } else if (r.costUsd >= 0.35 && canSpeak && !isInDeepFlow()) {
        lastMagpieBubbleAt = now;
        speakLiving(
          "这一轮AI调用花了不少钱",
          `${r.agent} 这一轮消耗了 $${r.costUsd.toFixed(2)}`,
          lineFor("magpie_costly", { agent: r.agent, cost: r.costUsd.toFixed(2) }),
          "ethanol",
          4800
        );
      }
    }
  }

  if (anyNew) {
    refreshMood();
    broadcastSnapshot();
  }
}

let lastT3NotifyAt = 0;

function notifyT3CodeTransition(kind: "done" | "blocked" | "error", label: string, detail?: string) {
  const now = Date.now();
  // Deduplicate if SQLite + trace + Dock badge fire within 4s for the same completion
  if (now - lastT3NotifyAt < 4000) return;
  lastT3NotifyAt = now;

  markActivity();
  const suffix = kind === "blocked" ? "等审批" : kind === "error" ? "报错" : "完工";
  const jumpLabel = label.includes(suffix) || label.includes("待看") ? label : `${label} ${suffix}`;
  armJumpTarget({
    label: jumpLabel,
    reason: kind,
    appHints: ["T3 Code (Beta)", "T3 Code"],
    bundleId: "com.t3tools.t3code",
    ttlMs: 65000
  });

  // If user is already focused on T3 Code, don't nag with a jump-back bubble
  if (isFocusedOnAppHints(["T3 Code (Beta)", "T3 Code"])) {
    broadcastSnapshot();
    return;
  }

  if (kind === "blocked") {
    playSequence([{ mood: "waiting_approval", gif: "pip_17.gif", durationMs: 660, oneShot: true }]);
    sendBubble(`⏳ ${jumpLabel}！点避难所小子立刻切回 T3 Code～`, "normal", 6500);
  } else if (kind === "error") {
    playSequence([
      { mood: "error", gif: "pip_47.gif", durationMs: 1800 },
      { mood: "error", gif: "pip_46.gif", durationMs: 1600 }
    ]);
    speakLiving(
      "T3 Code 后台任务报错了",
      `${label} 出错了：${detail || "执行失败"}，提醒朋友点避难所小子切回 T3 Code 看看`,
      `⚠️ ${jumpLabel}！点避难所小子切回 T3 Code 瞅瞅～`,
      "error",
      5800
    );
  } else {
    const tTier = drunkTier();
    playSequence(
      tTier === "drunk" || tTier === "lifewater"
        ? [
            { mood: "drinking", gif: "pip_03.gif", durationMs: 1370, oneShot: true },
            { mood: "idle_drunk", gif: "pip_15.gif", durationMs: 2400 }
          ]
        : [
            { mood: "success", gif: "pip_29.gif", durationMs: 960, oneShot: true },
            { mood: "success", gif: "pip_50.gif", durationMs: 2600 }
          ]
    );
    speakLiving(
      "T3 Code 后台任务完工了",
      `${label} 刚跑完（${detail || "任务完成"}），自然提醒朋友点一下避难所小子就能切回 T3 Code`,
      `🍷 ${jumpLabel}啦！点我一下直接切回 T3 Code～`,
      "success",
      6000
    );
  }
  broadcastSnapshot();
}

function syncT3Code() {
  const snap = pollT3Code();
  if (!snap.installed) return;

  const activeIds = new Set<string>();
  for (const a of snap.active) {
    const id = `t3code:${a.threadId}`;
    activeIds.add(id);
    upsertAgent(id, {
      label: a.label,
      source: "t3code",
      status: a.kind === "blocked" ? "blocked" : "working",
      detail: a.detail
    });
    markActivity();
  }

  for (const [id, rec] of agents.entries()) {
    if (rec.source === "t3code" && !activeIds.has(id)) {
      agents.delete(id);
    }
  }

  for (const tr of snap.transitions) {
    if (tr.kind === "done" || tr.kind === "blocked" || tr.kind === "error") {
      notifyT3CodeTransition(tr.kind, tr.label, tr.detail);
    }
  }
}

setInterval(() => {
  void syncHerdr();
  syncT3Code();
  checkSettledMagpieSessions();
}, 2000);

setInterval(() => {
  void syncMusic();
}, 2200);

setInterval(() => {
  void syncMagpieUsage();
}, 4500);

setInterval(() => {
  void syncMagpieStatusAndQuota();
}, 45000);

// Periodically vary idle/music/scene base expression every 22s (only within seamless Live2D loops, never during sequences!)
setInterval(() => {
  if (!wiggleActive && !overrideMood && !seqTimer && (currentMood.startsWith("idle_") || currentMood.startsWith("music_") || currentMood.startsWith("scene_"))) {
    currentGif = gifForState(currentMood);
    broadcastSnapshot();
  }
}, 22000);

function mimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".js") return "application/javascript; charset=utf-8";
  if (ext === ".gif") return "image/gif";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".png") return "image/png";
  if (ext === ".json") return "application/json; charset=utf-8";
  return "application/octet-stream";
}

function serveFile(filePath: string): Response {
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(WEB_DIR) && !resolved.startsWith(ASSETS_DIR)) {
    return new Response("Forbidden", { status: 403 });
  }
  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    return new Response("Not Found", { status: 404 });
  }
  const file = Bun.file(resolved);
  return new Response(file, {
    headers: {
      "Content-Type": mimeType(resolved),
      "Cache-Control": resolved.includes("/gifs/") ? "public, max-age=86400" : "no-cache"
    }
  });
}

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  async fetch(req, srv) {
    const url = new URL(req.url);

    if (url.pathname === "/ws") {
      if (srv.upgrade(req)) return undefined;
      return new Response("Upgrade failed", { status: 400 });
    }

    if (url.pathname === "/health" || url.pathname === "/status") {
      return Response.json({ ok: true, port: PORT, state: buildSnapshot() });
    }

    if (url.pathname === "/event" && req.method === "POST") {
      try {
        const body = await req.json();
        handleEvent(body || {});
        return Response.json({ ok: true, state: buildSnapshot() });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/music/control" && req.method === "POST") {
      try {
        const body = await req.json();
        const action = String(body?.action || "playpause");
        if (action === "toggle") {
          handleEvent({ type: "music_toggle" });
          return Response.json({ ok: true, state: buildSnapshot() });
        }
        if (action === "playpause" || action === "next" || action === "previous") {
          const ok = await controlPlayer(action, musicState?.app);
          setTimeout(() => { void syncMusic(); }, 450);
          return Response.json({ ok, state: buildSnapshot() });
        }
        return Response.json({ ok: false, error: "unknown action" }, { status: 400 });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/settings" && req.method === "GET") {
      return Response.json({
        ok: true,
        focusedApp: {
      name: focusedAppName,
      scene: focusedAppScene
    },
    magpie: magpieStatus,
    settings: userSettings,
        defaults: DEFAULT_SETTINGS,
        wiggleChoices: [
          { gif: "pip_57.gif", name: "携黑猫沿边巡逻（推荐）" },
          { gif: "pip_58.gif", name: "活力跳绳防久坐巡游" },
          { gif: "pip_51.gif", name: "蒙面游侠快步巡逻" },
          { gif: "pip_00.gif", name: "狙击手潜行匍匐" }
        ],
        musicIdleChoices: [
          { gif: "pip_26.gif", name: "潇洒律动摇摆（推荐）" },
          { gif: "pip_18.gif", name: "墨镜双指帅气摇（推荐）" },
          { gif: "pip_19.gif", name: "神秘人风衣爵士" },
          { gif: "pip_33.gif", name: "招牌大拇指轻晃" },
          { gif: "pip_39.gif", name: "星空睡衣舒缓慢歌" },
          { gif: "pip_17.gif", name: "开心拍手打节拍" }
        ],
        musicHypeChoices: [
          { gif: "pip_26.gif", name: "潇洒律动摇摆（必选·衔接锚点）" },
          { gif: "pip_08.gif", name: "派对小子灯罩狂欢（推荐）" },
          { gif: "pip_28.gif", name: "双枪鸣枪高燃打 Call（推荐）" },
          { gif: "pip_50.gif", name: "高举全绿对勾庆祝（推荐）" },
          { gif: "pip_29.gif", name: "双臂高举元气欢呼" },
          { gif: "pip_01.gif", name: "尸鬼化辐射核爆炸场（重燃）" }
        ]
      });
    }

    if (url.pathname === "/settings" && req.method === "POST") {
      try {
        const body = await req.json();
        const patch = body?.reset ? { ...DEFAULT_SETTINGS } : (body || {});
        const updated = saveUserSettings(patch);
        refreshMood(Boolean(patch.musicIdleGifs || patch.musicHypeGifs));
        broadcastSnapshot();
        return Response.json({ ok: true, settings: updated });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/memory" && req.method === "GET") {
      return Response.json({ ok: true, notebook: getNotebook(), cacheStats: getLlmCacheStats() });
    }

    if (url.pathname === "/memory/note" && req.method === "POST") {
      try {
        const body = await req.json();
        const text = String(body?.text || "").trim();
        if (!text) return Response.json({ ok: false, error: "empty note" }, { status: 400 });
        const note = addMemoryNote(body?.tag || "user", text);
        // Append delta on next turn instead of busting live KV-cache prefix!
        queueLlmMemoryDelta(text);
        return Response.json({ ok: true, note, notebook: getNotebook(), cacheStats: getLlmCacheStats() });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/memory/note" && req.method === "DELETE") {
      const id = url.searchParams.get("id") || "";
      const deleted = deleteMemoryNote(id);
      if (deleted) resetLlmSession();
      return Response.json({ ok: deleted, notebook: getNotebook(), cacheStats: getLlmCacheStats() });
    }

    if (url.pathname === "/memory/clear" && req.method === "POST") {
      try {
        const body = await req.json().catch(() => ({}));
        clearMemoryNotes(Boolean(body?.keepUser));
        resetLlmSession();
        return Response.json({ ok: true, notebook: getNotebook(), cacheStats: getLlmCacheStats() });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/memory/reflect" && req.method === "POST") {
      try {
        const body = await req.json().catch(() => ({}));
        const force = body?.force !== false;
        const result = await reflectIntoNotebook(getLlmConfig(), { force });
        if (result.note) {
          broadcast({ type: "bubble", text: `📓 避难所小子在日志记了一笔：${result.note.text}`, tone: "success", durationMs: 5600 });
        }
        return Response.json({
          ...result,
          notebook: getNotebook(),
          cacheStats: getLlmCacheStats()
        });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 500 });
      }
    }

    if (url.pathname === "/memory/consolidate" && req.method === "POST") {
      try {
        const body = await req.json().catch(() => ({}));
        const result = await consolidateMemoryNotebook(getLlmConfig(), {
          force: body?.force !== false,
          forceDecay: Boolean(body?.forceDecay)
        });
        if (result.ok && result.summary && !wiggleActive) {
          broadcast({ type: "bubble", text: `🧹 避难所日志整理好啦居民：${result.summary}`, tone: "success", durationMs: 5200 });
        }
        return Response.json({
          ...result,
          notebook: getNotebook(),
          cacheStats: getLlmCacheStats()
        });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 500 });
      }
    }

    if (url.pathname === "/memory/profile" && req.method === "DELETE") {
      const idx = Number(url.searchParams.get("index"));
      const deleted = deleteProfileItem(idx);
      if (deleted) resetLlmSession();
      return Response.json({ ok: deleted, notebook: getNotebook(), cacheStats: getLlmCacheStats() });
    }

    if (url.pathname === "/llm/stats" && req.method === "GET") {
      return Response.json({ ok: true, cacheStats: getLlmCacheStats() });
    }

    if (url.pathname === "/llm/models" && req.method === "GET") {
      const models = await fetchAvailableLlmModels(getLlmConfig());
      return Response.json({ ok: true, models, activeModel: userSettings.llmModel });
    }

    if (url.pathname === "/llm/test" && req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const promptHint = String(body?.hint || "像50年代复古乐观的避难所小子一样随口播报一句打招呼，可结合当前时间或避难所日志记忆");
      const line = await generateLivingLine(
        getLlmConfig(),
        {
          eventType: "居民想听避难所小子随口播报一句",
          eventDetail: promptHint,
          bac,
          mood: currentMood,
          focusedApp: focusedAppName,
          focusedScene: focusedAppScene,
          playingSong: musicState?.playing ? musicState.title : "",
          codingMinutes: Math.floor(codingSeconds / 60),
          todayCostUsd: magpieStatus.todayCostUsd,
          latestModel: magpieStatus.latestModel
        },
        { bypassRateLimit: true, timeoutMs: 8500 }
      );
      if (line) {
        broadcast({ type: "bubble", text: line, tone: "success", durationMs: 5600 });
        return Response.json({ ok: true, line, cacheStats: getLlmCacheStats() });
      }
      return Response.json({ ok: false, error: "LLM 未响应（请检查 Magpie 网关或模型配置）", cacheStats: getLlmCacheStats() }, { status: 502 });
    }

    if (url.pathname === "/timer" && req.method === "POST") {
      try {
        const body = await req.json();
        const action = String(body?.action || "start");
        if (action === "cancel") {
          if (activeTimer) {
            const oldLabel = activeTimer.label;
            activeTimer = null;
            sendBubble(`🛑 已取消「${oldLabel}」倒计时～`, "normal", 2800);
            broadcastSnapshot();
          }
          return Response.json({ ok: true, timer: buildTimerSnapshot() });
        }
        const seconds = Math.max(5, Math.min(12 * 3600, Math.round(Number(body?.seconds || 0))));
        const label = String(body?.label || "倒计时").trim().slice(0, 24) || "倒计时";
        const now = Date.now();
        activeTimer = { label, startedAt: now, endsAt: now + seconds * 1000, totalSec: seconds };
        const humanDur = seconds >= 3600
          ? `${(seconds / 3600).toFixed(1).replace(/\.0$/, "")} 小时`
          : seconds >= 60
            ? `${Math.round(seconds / 60)} 分钟`
            : `${seconds} 秒`;
        sendBubble(`⏱ 已开始「${label}」倒计时（${humanDur}），到点 Pip-Boy 叫你👍`, "normal", 3800);
        broadcastSnapshot();
        return Response.json({ ok: true, timer: buildTimerSnapshot() });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/receipt" && req.method === "GET") {
      return Response.json({ ok: true, receipt: buildDailyReceipt() });
    }

    if (url.pathname === "/receipt/comment" && req.method === "POST") {
      const rec = buildDailyReceipt();
      const line = await generateLivingLine(
        getLlmConfig(),
        {
          eventType: "准备收工，给今天写一句简短的避难所值班结算点评",
          eventDetail: `今日活跃${rec.activeMinutes}分钟，Token ${rec.totalTokens}，花费$${rec.todayCostUsd}，提交${rec.commits}次，报错${rec.errors}次，核子可乐${rec.drinks}瓶，最常听《${rec.topSong?.title || "无"}》，称号：${rec.rank}`,
          bac,
          mood: currentMood,
          focusedApp: focusedAppName,
          focusedScene: focusedAppScene,
          playingSong: rec.topSong?.title || "",
          codingMinutes: rec.activeMinutes,
          todayCostUsd: rec.todayCostUsd,
          latestModel: rec.topModel
        },
        { bypassRateLimit: true, timeoutMs: 7500 }
      );
      return Response.json({ ok: Boolean(line), comment: line || rec.remark });
    }

    if (url.pathname === "/chat" && req.method === "POST") {
      try {
        const body = await req.json();
        const text = String(body?.text || "").trim();
        if (!text) return Response.json({ ok: false, error: "empty text" }, { status: 400 });

        markActivity();
        const executePetTool = async (name: string, args: Record<string, any>): Promise<ToolActionSummary> => {
          switch (name) {
            case "save_memory": {
              const noteText = String(args?.text || "").trim();
              if (!noteText) return { name, ok: false, summary: "记忆内容为空" };
              addMemoryNote("user", noteText);
              queueLlmMemoryDelta(noteText);
              return { name, ok: true, summary: `已记进避难所日志：${noteText}` };
            }
            case "set_timer": {
              const action = String(args?.action || "start");
              if (action === "cancel") {
                if (!activeTimer) return { name, ok: true, summary: "当前没有进行中的倒计时" };
                const oldLabel = activeTimer.label;
                activeTimer = null;
                broadcastSnapshot();
                return { name, ok: true, summary: `已取消「${oldLabel}」倒计时` };
              }
              const seconds = Math.max(5, Math.min(12 * 3600, Math.round(Number(args?.seconds || 0))));
              if (!seconds) return { name, ok: false, summary: "缺少有效倒计时秒数" };
              const label = String(args?.label || "倒计时").trim().slice(0, 24) || "倒计时";
              const now = Date.now();
              activeTimer = { label, startedAt: now, endsAt: now + seconds * 1000, totalSec: seconds };
              broadcastSnapshot();
              const humanDur = seconds >= 3600
                ? `${(seconds / 3600).toFixed(1).replace(/\.0$/, "")}小时`
                : seconds >= 60 ? `${Math.round(seconds / 60)}分钟` : `${seconds}秒`;
              return { name, ok: true, summary: `已开启「${label}」倒计时（${humanDur}）` };
            }
            case "control_music": {
              const action = String(args?.action || "playpause");
              if (action !== "playpause" && action !== "next" && action !== "previous") {
                return { name, ok: false, summary: "未知音乐指令" };
              }
              const ok = await controlPlayer(action, musicState?.app);
              setTimeout(() => { void syncMusic(); }, 450);
              const desc = action === "next" ? "已切下一首" : action === "previous" ? "已切上一首" : "已切换播放/暂停";
              return { name, ok, summary: ok ? desc : "当前没有检测到在运行的播放器" };
            }
            case "bar_action": {
              const action = String(args?.action || "drink");
              if (action === "drink") {
                handleEvent({ type: "drink", source: "chat_tool", silent: true });
                return { name, ok: true, summary: `开了一瓶经典核子可乐，当前辐射值 ${Math.round(bac)}%` };
              }
              if (action === "cola_mix" || action === "iced_tea" || action === "hell_martini") {
                const res = orderCocktail(action, { silent: true, source: "chat_tool" });
                return { name, ok: res.ok, summary: res.ok ? `补给了${res.cocktail.name}，当前辐射值 ${Math.round(bac)}%` : "补给失败" };
              }
              if (action === "life_water") {
                handleEvent({ type: "ethanol_shot", source: "chat_tool", silent: true });
                return { name, ok: true, summary: "灌了一瓶 99.5% 核子可乐·量子" };
              }
              if (action === "sober") {
                handleEvent({ type: "sober_up", source: "chat_tool", silent: true });
                return { name, ok: true, summary: "注射了消辐宁，辐射值清零" };
              }
              if (action === "dance_tv") {
                recordSeenGif("pip_59.gif");
                broadcast({ type: "dance_tv", durationMs: 14000 });
                return { name, ok: true, summary: "打开避难所舞厅小电视开始跳霹雳舞" };
              }
              if (action === "open_roulette") {
                broadcast({ type: "open_window", window: "roulette" });
                return { name, ok: true, summary: "已打开避难所核子轮盘对赌局" };
              }
              if (action === "open_gallery") {
                broadcast({ type: "open_window", window: "gallery" });
                return { name, ok: true, summary: "已打开 63 张避难所小子彩色图鉴与成就" };
              }
              return { name, ok: false, summary: "未知动作" };
            }
            case "focus_window": {
              const requested = String(args?.app_name || "").trim();
              if (requested) {
                const target = {
                  label: requested,
                  appHints: inferAppHintsForAgent(requested, requested)
                };
                broadcast({ type: "focus_window", target });
                return { name, ok: true, summary: `正在切到 ${requested}`, focusedWindow: true };
              }
              const jt = getActiveJumpTarget();
              if (!jt) return { name, ok: false, summary: "最近没有刚完工的后台窗口" };
              activeJumpTarget = null;
              if (jt.herdrPaneId) {
                await focusHerdrPane(jt.herdrPaneId);
              }
              broadcast({ type: "focus_window", target: jt });
              broadcastSnapshot();
              return { name, ok: true, summary: `已切回 ${jt.label}`, focusedWindow: true };
            }
            default:
              return { name, ok: false, summary: "未支持的动作" };
          }
        };

        const result = await chatWithTools(
          getLlmConfig(),
          {
            eventType: "居民主动找避难所小子说话",
            eventDetail: text,
            bac,
            mood: currentMood,
            focusedApp: focusedAppName,
            focusedScene: focusedAppScene,
            playingSong: musicState?.playing ? musicState.title : "",
            codingMinutes: Math.floor(codingSeconds / 60),
            todayCostUsd: magpieStatus.todayCostUsd,
            latestModel: magpieStatus.latestModel
          },
          text,
          executePetTool
        );

        if (result.ok && result.line) {
          broadcast({ type: "bubble", text: result.line, tone: "success", durationMs: 6000 });
        }
        return Response.json({ ...result, cacheStats: getLlmCacheStats() });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 500 });
      }
    }

    if (url.pathname === "/jump/focus" && req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      const target = body?.allowRecent ? getRecentJumpTarget() : getActiveJumpTarget();
      if (!target) {
        return Response.json({ ok: false, error: "no active jump target" });
      }
      activeJumpTarget = null;
      let herdrFocused = false;
      if (target.herdrPaneId) {
        herdrFocused = await focusHerdrPane(target.herdrPaneId);
      }
      broadcastSnapshot();
      return Response.json({ ok: true, target, herdrFocused });
    }

    if (url.pathname === "/jump/clear" && req.method === "POST") {
      activeJumpTarget = null;
      broadcastSnapshot();
      return Response.json({ ok: true });
    }

    // === Bar / Cocktails / Gallery / Achievements / Pandemonium Roulette ===
    if (url.pathname === "/bar/menu" && req.method === "GET") {
      const nb = getNotebook();
      return Response.json({
        ok: true,
        bac: Math.round(bac * 10) / 10,
        cocktails: COCKTAILS.map((c) => ({
          id: c.id,
          name: c.name,
          emoji: c.emoji,
          subtitle: c.subtitle,
          bacDelta: c.bacDelta,
          memeFile: c.memeFile || null,
          orderedCount: nb.collection.orderedCocktails[c.id] || 0
        }))
      });
    }

    if (url.pathname === "/bar/order" && req.method === "POST") {
      try {
        const body = await req.json();
        const cid = String(body?.cocktailId || body?.id || "house_wine");
        const res = orderCocktail(cid, { silent: Boolean(body?.silent), source: "api" });
        return Response.json(res, { status: res.ok ? 200 : 400 });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/gallery" && req.method === "GET") {
      evaluateAchievements();
      return Response.json({ ok: true, gallery: buildGalleryPayload() });
    }

    if (url.pathname === "/gallery/preview" && req.method === "POST") {
      try {
        const body = await req.json();
        const file = String(body?.file || "").trim();
        const item = GALLERY_BY_FILE.get(file);
        if (!item) return Response.json({ ok: false, error: "未找到该图鉴资源" }, { status: 404 });
        recordSeenGif(file);
        if (file === "pip_59.gif") {
          broadcast({ type: "dance_tv", durationMs: 14000 });
          sendBubble(`📺 现场表演「${item.title}」～`, "success", 3800);
        } else if (item.isMeme) {
          showMemeCard(file, `🖼️ ${item.title}`, 6200);
          playSequence([{ mood: "petted", gif: "pip_48.gif", durationMs: 2400 }]);
          sendBubble(`✨ 端出限定梗图「${item.title}」！`, "normal", 4200);
          broadcastSnapshot();
        } else if (item.mainSafe) {
          playSequence([{ mood: item.category === "drunk" ? "idle_drunk" : "petted", gif: file, durationMs: 3600, oneShot: false }]);
          sendBubble(`✨ 现场演绎「${item.title}」— ${item.caption}`, "normal", 4000);
        } else {
          sendBubble(`✨ 「${item.title}」：${item.caption}`, "normal", 4000);
        }
        checkAndAnnounceAchievements(2200);
        return Response.json({ ok: true, item });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/gallery/unlock-all" && req.method === "POST") {
      const added = unlockAllGalleryGifs(GALLERY_CATALOG.map((g) => g.file));
      const newlyUnlocked = checkAndAnnounceAchievements(600);
      return Response.json({ ok: true, added, newlyUnlocked, gallery: buildGalleryPayload() });
    }

    if (url.pathname === "/roulette/state" && req.method === "GET") {
      const nb = getNotebook();
      return Response.json({
        ok: true,
        match: sanitizeRouletteForClient(activeRoulette),
        career: nb.roulette,
        bac: Math.round(bac * 10) / 10
      });
    }

    if (url.pathname === "/roulette/start" && req.method === "POST") {
      activeRoulette = createRouletteMatch();
      recordSeenGifs(["pip_32.gif", "pip_55.gif"]);
      playSequence([{ mood: "petted", gif: "pip_32.gif", durationMs: 2200 }]);
      sendBubble("🎲 避难所核子轮盘开局啦！居民敢不敢接这第一瓶？👍", "normal", 4500);
      broadcastSnapshot();
      return Response.json({
        ok: true,
        match: sanitizeRouletteForClient(activeRoulette),
        career: getNotebook().roulette
      });
    }

    if (url.pathname === "/roulette/action" && req.method === "POST") {
      try {
        const body = await req.json();
        const action = String(body?.action || "");
        if (!activeRoulette) {
          return Response.json({ ok: false, error: "请先开一局核子轮盘" }, { status: 400 });
        }

        const applyEffect = (effect: ReturnType<typeof stepPetRouletteTurn>) => {
          if (!effect) return;
          if (effect.seenGifs.length > 0) recordSeenGifs(effect.seenGifs);
          if (effect.bacDelta !== 0) {
            addBac(effect.bacDelta, true);
          }
          if (effect.petSeq && effect.petSeq.length > 0) {
            playSequence(effect.petSeq);
          } else {
            playSequence([{ mood: effect.petMood, gif: effect.petGif, durationMs: 2400 }]);
          }
          sendBubble(effect.bubbleText, effect.bubbleTone, 4600);
          if (effect.matchEnded) {
            recordRouletteResult(effect.matchEnded);
            if (effect.matchEnded === "user") {
              speakLiving(
                "核子轮盘输给了居民，被辐射灌满举白旗",
                "带着复古播音腔不服气地夸居民运气值满分，约定下局赢回瓶盖",
                activeRoulette?.petLine || "呜哇…输给居民啦，下局一定把瓶盖赢回来！💫",
                "success",
                5600,
                true
              );
            } else {
              speakLiving(
                "核子轮盘赢了居民，把居民灌爆辐射值",
                "得意竖大拇指笑纳瓶盖，用避难所科技式幽默祝贺居民下次好运",
                activeRoulette?.petLine || "哈哈哈！赢得瓶盖大奖，下次继续来战吧居民！👍☢️",
                "ethanol",
                5600,
                true
              );
            }
          }
          checkAndAnnounceAchievements(2200);
          broadcastSnapshot();
        };

        if (action === "use_item") {
          const item = String(body?.item || "") as RouletteItemType;
          const res = applyUserRouletteItem(activeRoulette, item);
          if (!res.ok) return Response.json({ ok: false, error: res.error, match: sanitizeRouletteForClient(activeRoulette) }, { status: 400 });
          if (res.effect) applyEffect(res.effect);
        } else if (action === "drink_self" || action === "drink_pet") {
          const res = applyUserRouletteDrink(activeRoulette, action === "drink_self" ? "self" : "pet");
          if (!res.ok) return Response.json({ ok: false, error: res.error, match: sanitizeRouletteForClient(activeRoulette) }, { status: 400 });
          if (res.effect) applyEffect(res.effect);
        } else if (action === "pet_step") {
          const eff = stepPetRouletteTurn(activeRoulette, bac);
          if (eff) applyEffect(eff);
        } else {
          return Response.json({ ok: false, error: "未知轮盘操作" }, { status: 400 });
        }

        return Response.json({
          ok: true,
          match: sanitizeRouletteForClient(activeRoulette),
          career: getNotebook().roulette
        });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/roulette/decide" && req.method === "POST") {
      try {
        const body = await req.json();
        const topic = String(body?.topic || "纠结决断").trim().slice(0, 40) || "纠结决断";
        const rawOptions = Array.isArray(body?.options) ? body.options : [];
        const options = rawOptions
          .map((x: unknown) => String(x || "").trim().slice(0, 32))
          .filter(Boolean)
          .slice(0, 8);
        if (options.length < 2) {
          return Response.json({ ok: false, error: "至少输入 2 个选项才能转轮盘哦" }, { status: 400 });
        }
        const winnerIndex = Math.floor(Math.random() * options.length);
        const winner = options[winnerIndex];
        recordRouletteDecision(winner);
        recordSeenGifs(["pip_50.gif", "pip_55.gif"]);
        playSequence([
          { mood: "drinking", gif: "pip_06.gif", durationMs: 1400, oneShot: true },
          { mood: "success", gif: "pip_50.gif", durationMs: 2400 }
        ]);
        const fallbackVerdict = `🎰 S.P.E.C.I.A.L. 幸运转盘拍板啦——就选「${winner}」！大拇指认证👍`;
        let verdict = fallbackVerdict;
        if (userSettings.llmEnabled) {
          const line = await generateLivingLine(
            getLlmConfig(),
            {
              eventType: "居民用 S.P.E.C.I.A.L. 命运转盘选出了结果",
              eventDetail: `主题：${topic}；候选：${options.join(" / ")}；转盘最终选定：「${winner}」。请替居民复古播报拍板并俏皮点评一句`,
              bac,
              mood: currentMood,
              focusedApp: focusedAppName,
              focusedScene: focusedAppScene,
              playingSong: musicState?.playing ? musicState.title : "",
              codingMinutes: Math.floor(codingSeconds / 60),
              todayCostUsd: magpieStatus.todayCostUsd,
              latestModel: magpieStatus.latestModel
            },
            { bypassRateLimit: true, timeoutMs: 4500 }
          );
          if (line) verdict = line;
        }
        sendBubble(verdict, "success", 5400);
        const newlyUnlocked = checkAndAnnounceAchievements(2200);
        broadcastSnapshot();
        return Response.json({
          ok: true,
          topic,
          options,
          winnerIndex,
          winner,
          verdict,
          newlyUnlocked,
          career: getNotebook().roulette
        });
      } catch (err) {
        return Response.json({ ok: false, error: String(err) }, { status: 400 });
      }
    }

    if (url.pathname === "/roulette.html") {
      return serveFile(path.join(WEB_DIR, "roulette.html"));
    }

    if (url.pathname === "/gallery.html") {
      return serveFile(path.join(WEB_DIR, "gallery.html"));
    }

    if (url.pathname === "/receipt.html") {
      return serveFile(path.join(WEB_DIR, "receipt.html"));
    }

    if (url.pathname === "/settings.html") {
      return serveFile(path.join(WEB_DIR, "settings.html"));
    }

    if (url.pathname === "/" || url.pathname === "/index.html") {
      return serveFile(path.join(WEB_DIR, "index.html"));
    }

    if (url.pathname === "/style.css" || url.pathname === "/app.js" || url.pathname === "/gif-player.js") {
      return serveFile(path.join(WEB_DIR, url.pathname.slice(1)));
    }

    if (url.pathname.startsWith("/assets/")) {
      const rel = url.pathname.slice("/assets/".length);
      return serveFile(path.join(ASSETS_DIR, rel));
    }

    return new Response("Not Found", { status: 404 });
  },
  websocket: {
    open(ws) {
      clients.add(ws);
      if (!seqTimer && !wiggleActive && currentMood.startsWith("idle_")) {
        playSequence([{ mood: "idle_sober", gif: "pip_31.gif", durationMs: 780, oneShot: true }]);
      } else {
        ws.send(JSON.stringify({ type: "snapshot", state: buildSnapshot() }));
      }
      speakLiving("刚在屏幕边向居民报到上线", "像50年代复古乐观的辐射4避难所小子一样热情挥手竖大拇指打招呼，可结合当前时段或避难所日志记忆", greetForTimeOfDay(), "normal", 5000);
    },
    close(ws) {
      clients.delete(ws);
    },
    message() {}
  }
});

loadBacState();
refreshMood(true);
console.log(`[pipi-boy] daemon listening on http://127.0.0.1:${server.port} (restored RADS: ${bac}%)`);
void syncHerdr();
syncT3Code();
void syncMusic();
void syncSystemHealth();
void syncMagpieStatusAndQuota().then(() => syncMagpieUsage());

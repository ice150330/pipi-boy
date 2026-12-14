// Fan Soule (梵醺儿桌宠) unified bridge extension for BOTH `pi` and `omp` (oh-my-pi).
// Symlink or copy into:
//   ~/.pi/agent/extensions/fan-soule.ts
//   ~/.omp/agent/extensions/fan-soule.ts
// @ts-nocheck

import path from "node:path";

const PORT = process.env.FAN_SOULE_PORT || "19527";
const ENDPOINT = `http://127.0.0.1:${PORT}/event`;

function detectRuntime(): "omp" | "pi" {
  const argv0 = (process.argv[0] || "") + " " + (process.argv[1] || "");
  if (argv0.toLowerCase().includes("omp") || process.env.OMP_PROFILE) return "omp";
  return "pi";
}

function getContextPct(ctx: any): number | undefined {
  try {
    const usage = ctx?.getContextUsage?.();
    if (typeof usage?.percent === "number" && Number.isFinite(usage.percent)) {
      return usage.percent;
    }
    if (typeof usage?.tokens === "number" && typeof usage?.contextWindow === "number" && usage.contextWindow > 0) {
      return (usage.tokens / usage.contextWindow) * 100;
    }
  } catch {
    // ignore
  }
  return undefined;
}

function extractTokens(messages: unknown[]): number {
  if (!Array.isArray(messages)) return 0;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i] as any;
    if (m?.role === "assistant" && m?.usage) {
      const u = m.usage;
      return Number(u.totalTokens || (u.input || 0) + (u.output || 0) || 0);
    }
  }
  return 0;
}

function extractAssistantError(messages: unknown[]): { isError: boolean; errorMessage?: string } {
  if (!Array.isArray(messages)) return { isError: false };
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i] as any;
    if (m?.role === "assistant") {
      if (m.stopReason === "error") {
        return { isError: true, errorMessage: String(m.errorMessage || "assistant error") };
      }
      return { isError: false };
    }
  }
  return { isError: false };
}

function emit(payload: Record<string, unknown>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 400);
  timer.unref?.();
  fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: controller.signal
  })
    .catch(() => {})
    .finally(() => clearTimeout(timer));
}

export default function fanSouleBridge(pi: any) {
  const runtime = detectRuntime();
  const paneId = process.env.HERDR_PANE_ID || undefined;
  const kittyWin = process.env.KITTY_WINDOW_ID || undefined;
  const project = path.basename(process.cwd() || "code");
  let sessionId = `${runtime}:${paneId || kittyWin || process.pid}`;

  function basePayload(ctx?: any) {
    try {
      const sid = ctx?.sessionManager?.getSessionId?.();
      if (typeof sid === "string" && sid.length > 0 && !paneId) {
        sessionId = `${runtime}:${sid.slice(0, 8)}`;
      }
    } catch {
      // ignore
    }
    return {
      source: runtime,
      paneId,
      sessionId,
      project,
      label: `${runtime}·${project}`
    };
  }

  pi.on("session_start", (_ev: any, ctx: any) => {
    emit({ ...basePayload(ctx), type: "session_start", contextPct: getContextPct(ctx) });
  });

  pi.on("session_switch", (_ev: any, ctx: any) => {
    emit({ ...basePayload(ctx), type: "session_start", contextPct: getContextPct(ctx) });
  });

  pi.on("agent_start", (_ev: any, ctx: any) => {
    emit({ ...basePayload(ctx), type: "agent_start", contextPct: getContextPct(ctx) });
  });

  pi.on("tool_approval_requested", (ev: any, ctx: any) => {
    const detail = ev?.reason || `${ev?.toolName || "Tool"} 需要批准`;
    emit({ ...basePayload(ctx), type: "approval_requested", toolName: ev?.toolName, detail });
  });

  pi.on("tool_approval_resolved", (_ev: any, ctx: any) => {
    emit({ ...basePayload(ctx), type: "approval_resolved" });
  });

  pi.on("tool_execution_start", (ev: any, ctx: any) => {
    const toolName = ev?.toolName || "tool";
    let detail: string | undefined;
    if (toolName === "ask") {
      const q = Array.isArray(ev?.args?.questions) ? ev.args.questions[0]?.question : undefined;
      detail = q || "等你回复问题";
    }
    emit({ ...basePayload(ctx), type: "tool_start", toolName, detail });
  });

  pi.on("tool_execution_end", (ev: any, ctx: any) => {
    const toolName = ev?.toolName || "tool";
    const isError = Boolean(ev?.isError);
    const cmdText = typeof ev?.args?.command === "string" ? ev.args.command : "";
    const testPassed = !isError && /\b(test|vitest|jest|pytest|cargo\s+test|bun\s+test)\b/i.test(cmdText);
    emit({
      ...basePayload(ctx),
      type: "tool_end",
      toolName,
      isError,
      testPassed,
      contextPct: getContextPct(ctx)
    });
  });

  pi.on("turn_end", (ev: any, ctx: any) => {
    const msg = ev?.message;
    const u = msg?.usage;
    const tokens = u ? Number(u.totalTokens || (u.input || 0) + (u.output || 0) || 0) : 0;
    emit({
      ...basePayload(ctx),
      type: "turn_end",
      tokens,
      contextPct: getContextPct(ctx)
    });
  });

  pi.on("agent_end", (ev: any, ctx: any) => {
    const messages = Array.isArray(ev?.messages) ? ev.messages : [];
    const tokens = extractTokens(messages);
    const err = extractAssistantError(messages);
    emit({
      ...basePayload(ctx),
      type: "agent_end",
      tokens,
      contextPct: getContextPct(ctx),
      isError: err.isError,
      errorMessage: err.errorMessage
    });
  });

  pi.on("session_shutdown", (_ev: any, ctx: any) => {
    emit({ ...basePayload(ctx), type: "session_end" });
  });
}

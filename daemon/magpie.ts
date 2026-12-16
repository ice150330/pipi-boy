import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface MagpieRequestRow {
  key: string;
  timeMs: number;
  agent: string;
  model: string;
  servedModel: string;
  swapped: boolean;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  reasoningTokens: number;
  costUsd: number;
  durationMs: number;
  isError: boolean;
  errorType: string;
  errorMessage: string;
  session: string;
  upstreamStop: string;
}

export interface MagpieLowQuota {
  provider: string;
  window: string;
  remainingPct: number;
  usedPct: number;
}

export interface MagpieStatusSnapshot {
  installed: boolean;
  connected: boolean;
  version: string;
  gatewayUrl: string;
  latestAgent: string;
  latestModel: string;
  todayCostUsd: number;
  todayInputTokens: number;
  todayOutputTokens: number;
  lowQuotas: MagpieLowQuota[];
}

const CANDIDATE_BINS = [
  path.join(os.homedir(), ".local", "bin", "magpie"),
  "/Applications/magpie.app/Contents/MacOS/magpie",
  "/opt/homebrew/bin/magpie",
  "/usr/local/bin/magpie"
];

let cachedBinPath: string | null | undefined = undefined;

export function findMagpieBinary(): string | null {
  if (cachedBinPath !== undefined) return cachedBinPath;
  for (const p of CANDIDATE_BINS) {
    try {
      if (fs.existsSync(p)) {
        cachedBinPath = p;
        return p;
      }
    } catch {
      // ignore permission errors
    }
  }
  const found = Bun.which("magpie");
  cachedBinPath = found || null;
  return cachedBinPath;
}

async function execMagpie(args: string[], timeoutMs = 3500): Promise<string | null> {
  const bin = findMagpieBinary();
  if (!bin) return null;
  try {
    const proc = Bun.spawn([bin, ...args], {
      stdout: "pipe",
      stderr: "ignore",
      env: {
        ...process.env,
        PATH: `${path.join(os.homedir(), ".local", "bin")}:/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ""}`
      }
    });
    const timer = setTimeout(() => {
      try { proc.kill(); } catch { /* ignore */ }
    }, timeoutMs);
    const out = await new Response(proc.stdout).text();
    const code = await proc.exited;
    clearTimeout(timer);
    if (code !== 0) return null;
    return out;
  } catch {
    return null;
  }
}

export async function probeMagpieStatus(): Promise<{
  installed: boolean;
  running: boolean;
  version: string;
  url: string;
}> {
  const bin = findMagpieBinary();
  if (!bin) return { installed: false, running: false, version: "", url: "" };
  const raw = await execMagpie(["status", "--json"], 2500);
  if (!raw) return { installed: true, running: false, version: "", url: "" };
  try {
    const data = JSON.parse(raw);
    return {
      installed: true,
      running: Boolean(data?.running),
      version: String(data?.version || ""),
      url: String(data?.url || "")
    };
  } catch {
    return { installed: true, running: false, version: "", url: "" };
  }
}

// Parse RFC-4180 CSV line safely (handles quoted fields with commas)
function parseCsvLine(line: string): string[] {
  const cols: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        cols.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
  }
  cols.push(cur);
  return cols;
}

export async function pollMagpieRecentUsage(windowStr = "10m"): Promise<MagpieRequestRow[]> {
  const raw = await execMagpie(["usage", "--csv", "--last", windowStr], 3500);
  if (!raw) return [];
  const lines = raw.trim().split(/\r?\n/);
  if (lines.length < 2) return [];

  const header = parseCsvLine(lines[0]);
  const idx = (name: string) => header.indexOf(name);
  const iTime = idx("time");
  const iAgent = idx("agent");
  const iModel = idx("model");
  const iServed = idx("served_model");
  const iSwapped = idx("swapped");
  const iIn = idx("input_tokens");
  const iOut = idx("output_tokens");
  const iCacheRead = idx("cache_read_tokens");
  const iReason = idx("reasoning_tokens");
  const iCost = idx("cost_usd");
  const iDur = idx("duration_ms");
  const iErr = idx("error");
  const iErrType = idx("error_type");
  const iErrMsg = idx("error_message");
  const iSession = idx("session");
  const iReqId = idx("request_id");
  const iStop = idx("upstream_stop");

  const rows: MagpieRequestRow[] = [];
  for (let r = 1; r < lines.length; r++) {
    const line = lines[r];
    if (!line) continue;
    const c = parseCsvLine(line);
    const timeStr = c[iTime] || "";
    const timeMs = Date.parse(timeStr) || 0;
    const agent = (c[iAgent] || "agent").trim();
    const model = (c[iModel] || "").trim();
    const servedModel = (c[iServed] || model).trim();
    const swapped = (c[iSwapped] || "").toLowerCase() === "true";
    const inputTokens = Number(c[iIn] || 0) || 0;
    const outputTokens = Number(c[iOut] || 0) || 0;
    const cacheReadTokens = Number(c[iCacheRead] || 0) || 0;
    const reasoningTokens = Number(c[iReason] || 0) || 0;
    const costUsd = Number(c[iCost] || 0) || 0;
    const durationMs = Number(c[iDur] || 0) || 0;
    const isError = (c[iErr] || "").toLowerCase() === "true";
    const errorType = (c[iErrType] || "").trim();
    const errorMessage = (c[iErrMsg] || "").trim();
    const session = (c[iSession] || "").trim();
    const reqId = (c[iReqId] || "").trim();
    const upstreamStop = iStop >= 0 ? (c[iStop] || "").trim().toLowerCase() : "";

    const key = reqId || `${timeStr}|${agent}|${session}|${inputTokens}|${outputTokens}|${durationMs}`;
    rows.push({
      key,
      timeMs,
      agent,
      model,
      servedModel,
      swapped,
      inputTokens,
      outputTokens,
      cacheReadTokens,
      reasoningTokens,
      costUsd,
      durationMs,
      isError,
      errorType,
      errorMessage,
      session,
      upstreamStop
    });
  }

  // Chronological order (oldest first so we process newest last)
  rows.sort((a, b) => a.timeMs - b.timeMs);
  return rows;
}

export async function pollMagpieTodaySummary(): Promise<{
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
} | null> {
  const raw = await execMagpie(["sessions", "--days", "1", "--json"], 4000);
  if (!raw) return null;
  try {
    const d = JSON.parse(raw);
    return {
      costUsd: Number(d?.cost || 0) || 0,
      inputTokens: Number(d?.input || 0) || 0,
      outputTokens: Number(d?.output || 0) || 0
    };
  } catch {
    return null;
  }
}

export async function pollMagpieLowQuotas(thresholdPct = 15): Promise<MagpieLowQuota[]> {
  const raw = await execMagpie(["quota", "--json"], 4500);
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    const lows: MagpieLowQuota[] = [];
    for (const acc of list) {
      if (!acc || typeof acc !== "object" || acc.error) continue;
      const provider = String(acc.provider || "provider");
      const windows = Array.isArray(acc.windows) ? acc.windows : [];
      for (const w of windows) {
        const used = Number(w?.used ?? 0);
        const remaining = Number(w?.remaining ?? 100);
        // Only warn on actively used windows running low (ignore untouched or 0-used accounts)
        if (used > 0 && Number.isFinite(remaining) && remaining <= thresholdPct) {
          lows.push({
            provider,
            window: String(w?.name || "window"),
            remainingPct: Math.round(remaining),
            usedPct: Math.round(used)
          });
        }
      }
    }
    return lows;
  } catch {
    return [];
  }
}

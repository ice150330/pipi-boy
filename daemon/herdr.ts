import net from "node:net";
import os from "node:os";
import path from "node:path";

export interface HerdrAgentSnapshot {
  paneId: string;
  workspaceId: string;
  workspaceLabel?: string;
  agent: string;
  status: "idle" | "working" | "blocked" | "done" | "unknown";
  focused: boolean;
  title?: string;
  cwd?: string;
  completionSeq?: number | null;
}

const DEFAULT_SOCKET = path.join(os.homedir(), ".config", "herdr", "herdr.sock");

function getSocketPath(): string {
  return process.env.PIPI_BOY_HERDR_SOCKET || process.env.FAN_SOULE_HERDR_SOCKET || process.env.HERDR_SOCKET_PATH || DEFAULT_SOCKET;
}

function querySocket(method: string, params: Record<string, unknown> = {}, timeoutMs = 650): Promise<any | null> {
  const sockPath = getSocketPath();
  return new Promise((resolve) => {
    let settled = false;
    let buf = "";
    const socket = net.createConnection(sockPath);

    const finish = (val: any | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(val);
    };

    const timer = setTimeout(() => finish(null), timeoutMs);

    socket.on("error", () => finish(null));
    socket.on("connect", () => {
      const req = {
        id: `pipi-boy:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
        method,
        params
      };
      socket.write(`${JSON.stringify(req)}\n`);
    });
    socket.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      const nl = buf.indexOf("\n");
      if (nl !== -1) {
        const line = buf.slice(0, nl).trim();
        try {
          finish(JSON.parse(line));
        } catch {
          finish(null);
        }
      }
    });
    socket.on("end", () => finish(null));
  });
}

export async function pollHerdrAgents(): Promise<{ connected: boolean; agents: HerdrAgentSnapshot[]; focusedPaneId?: string | null }> {
  const resp = await querySocket("session.snapshot", {});
  const result = resp?.result;
  if (!result || typeof result !== "object") {
    return { connected: false, agents: [] };
  }

  const wsLabels = new Map<string, string>();
  if (Array.isArray(result.workspaces)) {
    for (const w of result.workspaces) {
      if (w?.workspace_id) {
        wsLabels.set(w.workspace_id, w.label || w.name || w.workspace_id);
      }
    }
  }

  const agents: HerdrAgentSnapshot[] = [];
  if (Array.isArray(result.agents)) {
    for (const a of result.agents) {
      if (!a?.pane_id) continue;
      const agentKind = a.display_agent || a.agent || a.name || "agent";
      const wsId = a.workspace_id || "";
      agents.push({
        paneId: String(a.pane_id),
        workspaceId: wsId,
        workspaceLabel: wsLabels.get(wsId),
        agent: String(agentKind),
        status: a.agent_status || "unknown",
        focused: Boolean(a.focused || a.pane_id === result.focused_pane_id),
        title: a.title || undefined,
        cwd: a.cwd || undefined,
        completionSeq: a.completion_seq ?? null
      });
    }
  }

  return {
    connected: true,
    agents,
    focusedPaneId: result.focused_pane_id ?? null
  };
}

export async function focusHerdrPane(paneId: string): Promise<boolean> {
  const clean = String(paneId || "").trim();
  if (!clean) return false;
  try {
    const proc = Bun.spawn(["herdr", "agent", "focus", clean], {
      stdout: "ignore",
      stderr: "ignore"
    });
    const code = await proc.exited;
    if (code === 0) return true;
  } catch {
    // fall through to socket RPC
  }
  const resp = await querySocket("pane.focus", { pane_id: clean }, 800);
  return Boolean(resp && !resp.error);
}

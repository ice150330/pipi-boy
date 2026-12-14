import { execFile } from "node:child_process";

export interface SystemHealthSnapshot {
  hasBattery: boolean;
  batteryPct: number | null;
  charging: boolean;
  onAC: boolean;
  online: boolean;
}

function runCmd(cmd: string, args: string[], timeoutMs = 1500): Promise<string> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs }, (err, stdout) => {
      if (err) return resolve("");
      resolve(String(stdout || ""));
    });
  });
}

async function readBattery(): Promise<{ hasBattery: boolean; batteryPct: number | null; charging: boolean; onAC: boolean }> {
  const out = await runCmd("pmset", ["-g", "batt"]);
  if (!out) return { hasBattery: false, batteryPct: null, charging: false, onAC: true };

  const onAC = /AC Power/i.test(out);
  const pctMatch = out.match(/(\d{1,3})%/);
  if (!pctMatch) {
    return { hasBattery: false, batteryPct: null, charging: false, onAC };
  }
  const batteryPct = Math.min(100, Math.max(0, Number(pctMatch[1])));
  const charging = /\bcharging\b/i.test(out) && !/\bdischarging\b/i.test(out);
  return { hasBattery: true, batteryPct, charging, onAC };
}

async function readNetworkOnline(): Promise<boolean> {
  const out = await runCmd("scutil", ["-nwi"]);
  if (!out) return true; // fail open if scutil unavailable
  if (/No network configuration/i.test(out)) return false;
  // Look for at least one reachable IPv4 or IPv6 interface with an address
  const hasIPv4 = /IPv4 network interface information:\s*\n\s*[a-z0-9]+/i.test(out);
  const hasIPv6 = /IPv6 network interface information:\s*\n\s*[a-z0-9]+/i.test(out);
  const reachable = /flags\s*:\s*0x[0-9a-f]+\s*\([^)]*Reachable/i.test(out);
  return (hasIPv4 || hasIPv6) && reachable;
}

export async function pollSystemHealth(): Promise<SystemHealthSnapshot> {
  const [batt, online] = await Promise.all([readBattery(), readNetworkOnline()]);
  return { ...batt, online };
}

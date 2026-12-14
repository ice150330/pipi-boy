import { execFile } from "node:child_process";

export type MusicVibe = "rock" | "chill" | "emo" | "groove";

export interface NowPlayingInfo {
  playing: boolean;
  app: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  bpm: number;
  vibe: MusicVibe;
  position: number;
  duration: number;
}

// Supported native desktop clients ONLY (no Chrome / web browsers):
// Apple Music, Spotify, 网易云音乐 (NeteaseMusic), QQ音乐 (QQMusic).
// Each player runs in its own isolated AppleScript so an uninstalled app never causes compile errors (-2741).
const RUNNING_APPS_SCRIPT = `
tell application "System Events"
  set names to name of every application process whose background only is false
  set AppleScript's text item delimiters to "||"
  return names as string
end tell
`;

const APPLE_MUSIC_SCRIPT = `
try
  tell application "Music"
    set pState to (player state as string)
    if pState is "playing" then
      set tName to ""
      set tArtist to ""
      set tAlbum to ""
      set tGenre to ""
      set tBpm to 0
      set tPos to 0
      set tDur to 0
      try
        set tName to name of current track
      end try
      try
        set tArtist to artist of current track
      end try
      try
        set tAlbum to album of current track
      end try
      try
        set tGenre to genre of current track
      end try
      try
        set tBpm to bpm of current track
      end try
      try
        set tPos to player position
      end try
      try
        set tDur to duration of current track
      end try
      return "PLAYING||Music||" & tName & "||" & tArtist & "||" & tAlbum & "||" & tGenre & "||" & tBpm & "||" & tPos & "||" & tDur
    end if
  end tell
end try
return "NONE"
`;

const SPOTIFY_SCRIPT = `
try
  tell application "Spotify"
    set pState to (player state as string)
    if pState is "playing" then
      set tName to ""
      set tArtist to ""
      set tAlbum to ""
      set tPos to 0
      set tDur to 0
      try
        set tName to name of current track
      end try
      try
        set tArtist to artist of current track
      end try
      try
        set tAlbum to album of current track
      end try
      try
        set tPos to player position
      end try
      try
        set tDur to (duration of current track) / 1000
      end try
      return "PLAYING||Spotify||" & tName & "||" & tArtist & "||" & tAlbum & "||||0||" & tPos & "||" & tDur
    end if
  end tell
end try
return "NONE"
`;

// Native desktop clients without AppleScript playback dictionaries (NeteaseMusic / QQMusic):
// Inspect menu bar playback state ("暂停" / "Pause" => playing) + window title ("歌名 - 歌手") via System Events.
function buildNativeMenuClientPollScript(procName: string, displayApp: string, defaultTitle: string): string {
  return `
try
  tell application "System Events"
    if exists process "${procName}" then
      tell process "${procName}"
        set isPlaying to false
        try
          repeat with mbi in menu bar items of menu bar 1
            try
              set m to menu 1 of mbi
              if (exists menu item "暂停" of m) or (exists menu item "Pause" of m) then
                set isPlaying to true
                exit repeat
              end if
            end try
          end repeat
        end try
        if isPlaying then
          set winTitle to ""
          try
            repeat with w in windows
              set t to name of w
              if t is not "" and t is not "${defaultTitle}" and t is not "${procName}" then
                set winTitle to t
                exit repeat
              end if
            end repeat
          end try
          if winTitle is "" then set winTitle to "${displayApp} 正在播放"
          return "CLIENT||${displayApp}||" & winTitle & "||||||0||0||0"
        end if
      end tell
    end if
  end tell
end try
return "NONE"
`;
}

function buildNativeMenuClientControlScript(procName: string, action: "playpause" | "next" | "previous"): string {
  const candidates =
    action === "next"
      ? ["下一首", "下一曲", "Next", "Next Track"]
      : action === "previous"
        ? ["上一首", "上一曲", "Previous", "Previous Track"]
        : ["暂停", "播放", "Pause", "Play"];
  const checks = candidates
    .map(
      (lbl) => `
              if exists menu item "${lbl}" of m then
                click menu item "${lbl}" of m
                return "OK"
              end if`
    )
    .join("");
  return `
try
  tell application "System Events"
    if exists process "${procName}" then
      tell process "${procName}"
        repeat with mbi in menu bar items of menu bar 1
          try
            set m to menu 1 of mbi
            ${checks}
          end try
        end repeat
      end tell
    end if
  end tell
end try
return "FAIL"
`;
}

function runAppleScript(script: string, timeoutMs = 1500): Promise<string> {
  return new Promise((resolve) => {
    execFile("osascript", ["-e", script], { timeout: timeoutMs }, (err, stdout) => {
      if (err) return resolve("");
      resolve(String(stdout || "").trim());
    });
  });
}

export function classifyTrack(title: string, artist: string, genre: string, rawBpm: number): { vibe: MusicVibe; bpm: number } {
  const hay = `${title} ${artist} ${genre}`.toLowerCase();

  const isRock = /\b(rock|metal|punk|electronic|edm|dance|dubstep|drum|bass|phonk|hip[- ]?hop|rap|hyperpop|hardcore|j-rock|anime|vocaloid|synthwave|techno|house)\b|摇滚|电音|燃|金属|说唱|舞曲|赛博|术力口/.test(hay);
  const isChill = /\b(jazz|lo-?fi|lofi|chill|ambient|acoustic|classical|piano|bossa|folk|cafe|study|instrumental|city ?pop|soul|r&b|rnb)\b|爵士|轻音乐|钢琴|纯音乐|民谣|治愈|咖啡|微醺|古典|蓝调/.test(hay);
  const isEmo = /\b(sad|ballad|blues|melancholy|lonely|tears|goodbye|sorry|heartbreak|slow)\b|伤感|emo|失恋|寂寞|难过|抒情|离别|遗憾/.test(hay);

  let vibe: MusicVibe = "groove";
  if (rawBpm >= 126 || isRock) vibe = "rock";
  else if (isChill || (rawBpm > 0 && rawBpm <= 92)) vibe = "chill";
  else if (isEmo) vibe = "emo";

  let bpm = rawBpm > 40 && rawBpm < 220 ? Math.round(rawBpm) : 0;
  if (!bpm) {
    if (vibe === "rock") bpm = 132;
    else if (vibe === "chill") bpm = 86;
    else if (vibe === "emo") bpm = 76;
    else bpm = 114;
  }

  return { vibe, bpm };
}

function cleanClientTitle(rawTitle: string): { title: string; artist: string } {
  let s = rawTitle
    .replace(/\s*[-–—|]\s*(网易云音乐|QQ音乐|NeteaseMusic|QQMusic).*$/i, "")
    .replace(/^[▶⏸🔊🎵]\s*/, "")
    .trim();
  const parts = s.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) {
    return { title: parts[0].trim(), artist: parts.slice(1).join(" - ").trim() };
  }
  return { title: s || rawTitle, artist: "" };
}

function parsePollOutput(out: string): NowPlayingInfo | null {
  if (!out || out === "NONE") return null;
  const parts = out.split("||");
  const kind = parts[0];
  const app = parts[1] || "Music";
  let title = (parts[2] || "").trim();
  let artist = (parts[3] || "").trim();
  const album = (parts[4] || "").trim();
  const genre = (parts[5] || "").trim();
  const rawBpm = Number(parts[6] || 0) || 0;
  const position = Number(parts[7] || 0) || 0;
  const duration = Number(parts[8] || 0) || 0;

  if (!title) return null;

  if (kind === "CLIENT") {
    const cleaned = cleanClientTitle(title);
    title = cleaned.title;
    artist = cleaned.artist;
  }

  const { vibe, bpm } = classifyTrack(title, artist, genre, rawBpm);
  return {
    playing: true,
    app,
    title,
    artist,
    album,
    genre,
    bpm,
    vibe,
    position,
    duration
  };
}

let cachedRunningApps: { at: number; set: Set<string> } = { at: 0, set: new Set() };

async function getRunningAppNames(): Promise<Set<string>> {
  const now = Date.now();
  if (now - cachedRunningApps.at < 4000 && cachedRunningApps.set.size > 0) {
    return cachedRunningApps.set;
  }
  const raw = await runAppleScript(RUNNING_APPS_SCRIPT, 1200);
  const set = new Set(
    raw
      .split("||")
      .map((s) => s.trim())
      .filter(Boolean)
  );
  cachedRunningApps = { at: now, set };
  return set;
}

function findMatchingProcess(running: Set<string>, candidates: string[]): string | null {
  for (const c of candidates) {
    if (running.has(c)) return c;
  }
  const lowerMap = new Map([...running].map((n) => [n.toLowerCase(), n]));
  for (const c of candidates) {
    const exact = lowerMap.get(c.toLowerCase());
    if (exact) return exact;
  }
  return null;
}

export async function pollNowPlaying(): Promise<NowPlayingInfo | null> {
  const running = await getRunningAppNames();

  if (running.has("Music")) {
    const out = await runAppleScript(APPLE_MUSIC_SCRIPT, 1500);
    const parsed = parsePollOutput(out);
    if (parsed) return parsed;
  }

  if (running.has("Spotify")) {
    const out = await runAppleScript(SPOTIFY_SCRIPT, 1500);
    const parsed = parsePollOutput(out);
    if (parsed) return parsed;
  }

  const neteaseProc = findMatchingProcess(running, ["NeteaseMusic", "网易云音乐"]);
  if (neteaseProc) {
    const out = await runAppleScript(buildNativeMenuClientPollScript(neteaseProc, "NeteaseMusic", "网易云音乐"), 1500);
    const parsed = parsePollOutput(out);
    if (parsed) return parsed;
  }

  const qqProc = findMatchingProcess(running, ["QQMusic", "QQ音乐"]);
  if (qqProc) {
    const out = await runAppleScript(buildNativeMenuClientPollScript(qqProc, "QQMusic", "QQ音乐"), 1500);
    const parsed = parsePollOutput(out);
    if (parsed) return parsed;
  }

  return null;
}

export async function controlPlayer(action: "playpause" | "next" | "previous", preferredApp?: string): Promise<boolean> {
  const running = await getRunningAppNames();
  const neteaseProc = findMatchingProcess(running, ["NeteaseMusic", "网易云音乐"]);
  const qqProc = findMatchingProcess(running, ["QQMusic", "QQ音乐"]);

  const ordered: Array<{ kind: "dict" | "menu"; proc: string }> = [];
  const pushUnique = (kind: "dict" | "menu", proc: string | null) => {
    if (!proc) return;
    if (!ordered.some((x) => x.proc === proc)) ordered.push({ kind, proc });
  };

  if (preferredApp === "Spotify" && running.has("Spotify")) pushUnique("dict", "Spotify");
  else if (preferredApp === "NeteaseMusic") pushUnique("menu", neteaseProc);
  else if (preferredApp === "QQMusic") pushUnique("menu", qqProc);
  else if (preferredApp === "Music" && running.has("Music")) pushUnique("dict", "Music");

  if (running.has("Music")) pushUnique("dict", "Music");
  if (running.has("Spotify")) pushUnique("dict", "Spotify");
  pushUnique("menu", neteaseProc);
  pushUnique("menu", qqProc);

  const appleCmd =
    action === "next" ? "next track" :
    action === "previous" ? "previous track" :
    "playpause";

  for (const item of ordered) {
    const script = item.kind === "dict"
      ? `try\n  tell application "${item.proc}" to ${appleCmd}\n  return "OK"\nend try\nreturn "FAIL"`
      : buildNativeMenuClientControlScript(item.proc, action);
    const res = await runAppleScript(script, 1500);
    if (res === "OK") return true;
  }
  return false;
}

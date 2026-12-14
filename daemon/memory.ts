import fs from "node:fs";
import path from "node:path";
import { ACHIEVEMENTS, COCKTAILS, GALLERY_BY_FILE, type AchievementDef } from "./bar.ts";

export type MemoryTag = "habit" | "commit" | "milestone" | "song" | "late_night" | "drink" | "user" | "diary";

export interface MemoryNote {
  id: string;
  date: string;
  tag: MemoryTag;
  text: string;
}

export interface CollectionState {
  seenGifs: string[];
  orderedCocktails: Record<string, number>;
  soberCount: number;
  achievements: Record<string, string>;
}

export interface RouletteCareerStats {
  wins: number;
  losses: number;
  streak: number;
  bestStreak: number;
  decisions: number;
}

export interface WineNotebook {
  updatedAt: string;
  stats: {
    firstSeenDate: string;
    totalDays: number;
    lastActiveDate: string;
    lateNightStreak: number;
    lastLateNightDate: string;
    totalDrinks: number;
    totalLifeWaterShots: number;
    totalCommits: number;
    totalErrors: number;
    totalPats: number;
  };
  habits: {
    recentProjects: Record<string, { count: number; lastSeen: string }>;
    recentApps: Record<string, number>;
    favoriteSongs: Array<{ title: string; artist: string; plays: number; lastPlayed: string }>;
    favoriteModels: Record<string, number>;
    sloppyCommitCount: number;
    cleanRefactorCount: number;
  };
  collection: CollectionState;
  roulette: RouletteCareerStats;
  notes: MemoryNote[];
  recentSpoken: string[];
}

const ROOT = path.resolve(import.meta.dir, "..");
const MEMORY_PATH = path.join(ROOT, "config", "memory.json");

function todayStr(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function nowStamp(d = new Date()): string {
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${todayStr(d)} ${hh}:${mm}`;
}

const STARTER_GIFS = ["fan_33.gif", "fan_34.gif", "fan_35.gif", "fan_42.gif"];

function createEmptyNotebook(): WineNotebook {
  const today = todayStr();
  return {
    updatedAt: new Date().toISOString(),
    stats: {
      firstSeenDate: today,
      totalDays: 1,
      lastActiveDate: today,
      lateNightStreak: 0,
      lastLateNightDate: "",
      totalDrinks: 0,
      totalLifeWaterShots: 0,
      totalCommits: 0,
      totalErrors: 0,
      totalPats: 0
    },
    habits: {
      recentProjects: {},
      recentApps: {},
      favoriteSongs: [],
      favoriteModels: {},
      sloppyCommitCount: 0,
      cleanRefactorCount: 0
    },
    collection: {
      seenGifs: [...STARTER_GIFS],
      orderedCocktails: {},
      soberCount: 0,
      achievements: {}
    },
    roulette: {
      wins: 0,
      losses: 0,
      streak: 0,
      bestStreak: 0,
      decisions: 0
    },
    notes: [],
    recentSpoken: []
  };
}

let notebook: WineNotebook = loadNotebook();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function loadNotebook(): WineNotebook {
  const base = createEmptyNotebook();
  try {
    if (fs.existsSync(MEMORY_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(MEMORY_PATH, "utf8"));
      const rawSeen = Array.isArray(parsed.collection?.seenGifs) ? parsed.collection.seenGifs : [];
      const mergedSeen = Array.from(new Set([...STARTER_GIFS, ...rawSeen.filter((g: unknown) => typeof g === "string" && GALLERY_BY_FILE.has(g))]));
      const loaded: WineNotebook = {
        updatedAt: parsed.updatedAt || base.updatedAt,
        stats: { ...base.stats, ...(parsed.stats || {}) },
        habits: {
          recentProjects: parsed.habits?.recentProjects || {},
          recentApps: parsed.habits?.recentApps || {},
          favoriteSongs: Array.isArray(parsed.habits?.favoriteSongs) ? parsed.habits.favoriteSongs : [],
          favoriteModels: parsed.habits?.favoriteModels || {},
          sloppyCommitCount: Number(parsed.habits?.sloppyCommitCount || 0),
          cleanRefactorCount: Number(parsed.habits?.cleanRefactorCount || 0)
        },
        collection: {
          seenGifs: mergedSeen,
          orderedCocktails: parsed.collection?.orderedCocktails || {},
          soberCount: Number(parsed.collection?.soberCount || 0),
          achievements: parsed.collection?.achievements || {}
        },
        roulette: {
          wins: Number(parsed.roulette?.wins || 0),
          losses: Number(parsed.roulette?.losses || 0),
          streak: Number(parsed.roulette?.streak || 0),
          bestStreak: Number(parsed.roulette?.bestStreak || 0),
          decisions: Number(parsed.roulette?.decisions || 0)
        },
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        recentSpoken: Array.isArray(parsed.recentSpoken) ? parsed.recentSpoken : []
      };
      // Retroactively seed obvious past unlocks if migrating from older memory.json
      if (loaded.stats.totalDrinks > 0) {
        for (const g of ["fan_03.gif", "fan_08.gif"]) if (!loaded.collection.seenGifs.includes(g)) loaded.collection.seenGifs.push(g);
      }
      if (loaded.stats.totalLifeWaterShots > 0) {
        for (const g of ["fan_01.gif", "fan_62.jpg"]) if (!loaded.collection.seenGifs.includes(g)) loaded.collection.seenGifs.push(g);
      }
      if (loaded.stats.totalPats > 0) {
        for (const g of ["fan_38.gif", "fan_48.gif"]) if (!loaded.collection.seenGifs.includes(g)) loaded.collection.seenGifs.push(g);
      }
      return loaded;
    }
  } catch {
    // start fresh on corrupt file
  }
  return base;
}

function scheduleSave() {
  notebook.updatedAt = new Date().toISOString();
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(path.dirname(MEMORY_PATH), { recursive: true });
      fs.writeFileSync(MEMORY_PATH, JSON.stringify(notebook, null, 2), "utf8");
    } catch {
      // ignore disk write errors
    }
  }, 600);
}

function touchToday() {
  const today = todayStr();
  if (notebook.stats.lastActiveDate !== today) {
    notebook.stats.totalDays += 1;
    notebook.stats.lastActiveDate = today;
    scheduleSave();
  }
  const hour = new Date().getHours();
  if (hour >= 0 && hour <= 4 && notebook.stats.lastLateNightDate !== today) {
    const yesterday = todayStr(new Date(Date.now() - 24 * 60 * 60 * 1000));
    notebook.stats.lateNightStreak =
      notebook.stats.lastLateNightDate === yesterday ? notebook.stats.lateNightStreak + 1 : 1;
    notebook.stats.lastLateNightDate = today;
    addMemoryNote("late_night", `凌晨 ${hour} 点还没睡（连续熬夜第 ${notebook.stats.lateNightStreak} 晚）`);
  }
}

export function getNotebook(): WineNotebook {
  touchToday();
  return notebook;
}

export function addMemoryNote(tag: MemoryTag, text: string): MemoryNote {
  const clean = text.trim().slice(0, 120);
  const note: MemoryNote = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    date: nowStamp(),
    tag,
    text: clean
  };
  // Avoid exact duplicate of the most recent 5 notes
  if (!notebook.notes.slice(-5).some((n) => n.text === clean)) {
    notebook.notes.push(note);
    if (notebook.notes.length > 48) {
      // Keep all user-pinned notes, trim oldest automatic notes first
      const userNotes = notebook.notes.filter((n) => n.tag === "user");
      const autoNotes = notebook.notes.filter((n) => n.tag !== "user").slice(-Math.max(16, 48 - userNotes.length));
      notebook.notes = [...userNotes, ...autoNotes].sort((a, b) => a.date.localeCompare(b.date));
    }
    scheduleSave();
  }
  return note;
}

export function addDiaryNote(text: string): MemoryNote | null {
  const clean = text.trim().slice(0, 120);
  if (clean.length < 6) return null;
  const recent = notebook.notes.slice(-10);
  const head = clean.slice(0, 12);
  const isDup = recent.some((n) => n.text === clean || (head.length >= 10 && n.text.startsWith(head)));
  if (isDup) return null;
  return addMemoryNote("diary", clean);
}

export function deleteMemoryNote(id: string): boolean {
  const before = notebook.notes.length;
  notebook.notes = notebook.notes.filter((n) => n.id !== id);
  if (notebook.notes.length !== before) {
    scheduleSave();
    return true;
  }
  return false;
}

export function clearMemoryNotes(keepUser = false) {
  notebook.notes = keepUser ? notebook.notes.filter((n) => n.tag === "user") : [];
  notebook.recentSpoken = [];
  scheduleSave();
}

export function recordSpokenLine(line: string) {
  const clean = line.trim();
  if (!clean) return;
  notebook.recentSpoken.push(clean);
  while (notebook.recentSpoken.length > 8) {
    notebook.recentSpoken.shift();
  }
  scheduleSave();
}

export function recordProject(project: string) {
  const name = project.trim().slice(0, 32);
  if (!name || name === "unknown" || name === "external") return;
  touchToday();
  const prev = notebook.habits.recentProjects[name];
  notebook.habits.recentProjects[name] = {
    count: (prev?.count || 0) + 1,
    lastSeen: todayStr()
  };
  // Trim to top 12 projects
  const entries = Object.entries(notebook.habits.recentProjects)
    .sort((a, b) => b[1].lastSeen.localeCompare(a[1].lastSeen) || b[1].count - a[1].count)
    .slice(0, 12);
  notebook.habits.recentProjects = Object.fromEntries(entries);
  scheduleSave();
}

export function recordFocusedApp(appName: string) {
  const name = appName.trim().slice(0, 28);
  if (!name) return;
  touchToday();
  notebook.habits.recentApps[name] = (notebook.habits.recentApps[name] || 0) + 1;
  scheduleSave();
}

export function recordSongPlay(title: string, artist: string) {
  const cleanTitle = title.trim().slice(0, 48);
  const cleanArtist = artist.trim().slice(0, 36);
  if (!cleanTitle) return;
  touchToday();
  const existing = notebook.habits.favoriteSongs.find(
    (s) => s.title.toLowerCase() === cleanTitle.toLowerCase()
  );
  if (existing) {
    existing.plays += 1;
    existing.lastPlayed = todayStr();
    if (cleanArtist && !existing.artist) existing.artist = cleanArtist;
  } else {
    notebook.habits.favoriteSongs.push({
      title: cleanTitle,
      artist: cleanArtist,
      plays: 1,
      lastPlayed: todayStr()
    });
  }
  notebook.habits.favoriteSongs.sort((a, b) => b.plays - a.plays || b.lastPlayed.localeCompare(a.lastPlayed));
  notebook.habits.favoriteSongs = notebook.habits.favoriteSongs.slice(0, 15);
  scheduleSave();
}

export function recordModelUse(model: string) {
  const short = model.trim().split("/").pop()?.slice(0, 32) || "";
  if (!short) return;
  notebook.habits.favoriteModels[short] = (notebook.habits.favoriteModels[short] || 0) + 1;
  scheduleSave();
}

export function recordDrink(isLifeWater = false) {
  touchToday();
  if (isLifeWater) {
    notebook.stats.totalLifeWaterShots += 1;
    if (notebook.stats.totalLifeWaterShots % 3 === 1) {
      addMemoryNote("drink", `又被灌了一瓶 99.5% 生命之水（累计 ${notebook.stats.totalLifeWaterShots} 瓶）`);
    }
  } else {
    notebook.stats.totalDrinks += 1;
  }
  scheduleSave();
}

export function recordPat() {
  touchToday();
  notebook.stats.totalPats += 1;
  scheduleSave();
}

export function recordError() {
  touchToday();
  notebook.stats.totalErrors += 1;
  scheduleSave();
}

export function recordSeenGif(file: string): boolean {
  const clean = file.trim();
  if (!clean || !GALLERY_BY_FILE.has(clean)) return false;
  if (notebook.collection.seenGifs.includes(clean)) return false;
  notebook.collection.seenGifs.push(clean);
  scheduleSave();
  return true;
}

export function recordSeenGifs(files: string[]): string[] {
  const newly: string[] = [];
  for (const f of files) {
    if (recordSeenGif(f)) newly.push(f);
  }
  return newly;
}

export function unlockAllGalleryGifs(files: string[]): number {
  let added = 0;
  for (const f of files) {
    if (GALLERY_BY_FILE.has(f) && !notebook.collection.seenGifs.includes(f)) {
      notebook.collection.seenGifs.push(f);
      added += 1;
    }
  }
  if (added > 0) scheduleSave();
  return added;
}

export function recordCocktailOrder(cocktailId: string) {
  touchToday();
  notebook.collection.orderedCocktails[cocktailId] = (notebook.collection.orderedCocktails[cocktailId] || 0) + 1;
  scheduleSave();
}

export function recordSoberUp() {
  touchToday();
  notebook.collection.soberCount += 1;
  notebook.collection.orderedCocktails["ice_water"] = (notebook.collection.orderedCocktails["ice_water"] || 0) + 1;
  scheduleSave();
}

export function recordRouletteResult(winner: "user" | "pet") {
  touchToday();
  if (winner === "user") {
    notebook.roulette.wins += 1;
    notebook.roulette.streak += 1;
    if (notebook.roulette.streak > notebook.roulette.bestStreak) {
      notebook.roulette.bestStreak = notebook.roulette.streak;
    }
    if (notebook.roulette.wins === 1 || notebook.roulette.streak === 3) {
      addMemoryNote("milestone", `万魔殿轮盘拼酒赢了醺儿（累计 ${notebook.roulette.wins} 胜，连胜 ${notebook.roulette.streak} 局）`);
    }
  } else {
    notebook.roulette.losses += 1;
    notebook.roulette.streak = 0;
    if (notebook.roulette.losses === 1) {
      addMemoryNote("drink", "轮盘拼酒被醺儿灌翻了，差点把灵魂押在万魔殿");
    }
  }
  scheduleSave();
}

export function recordRouletteDecision(choice: string) {
  touchToday();
  notebook.roulette.decisions += 1;
  if (notebook.roulette.decisions <= 3 || notebook.roulette.decisions % 5 === 0) {
    addMemoryNote("habit", `用万魔殿轮盘替达令决断了「${choice.slice(0, 22)}」`);
  }
  scheduleSave();
}

export function evaluateAchievements(): AchievementDef[] {
  const s = notebook.stats;
  const col = notebook.collection;
  const rl = notebook.roulette;
  const ordered = col.orderedCocktails;
  const allCocktailIds = COCKTAILS.map((c) => c.id);

  const checks: Record<string, boolean> = {
    first_toast: s.totalDrinks >= 1 || s.totalLifeWaterShots >= 1,
    cola_alchemist: (ordered["cola_mix"] || 0) >= 1,
    iced_tea_trap: (ordered["iced_tea"] || 0) >= 1,
    hell_bartender: allCocktailIds.every((id) => (ordered[id] || 0) >= 1),
    life_water_survivor: s.totalLifeWaterShots >= 3,
    water_heretic: col.soberCount >= 3,
    roulette_first_win: rl.wins >= 1,
    roulette_streak_3: rl.bestStreak >= 3,
    roulette_drunk_ko: rl.losses >= 1,
    decision_maker: rl.decisions >= 1,
    headpat_master: s.totalPats >= 20,
    collector_half: col.seenGifs.length >= 30,
    collector_all: col.seenGifs.length >= GALLERY_BY_FILE.size
  };

  const newlyUnlocked: AchievementDef[] = [];
  const stamp = nowStamp();
  for (const def of ACHIEVEMENTS) {
    if (!col.achievements[def.id] && checks[def.id]) {
      col.achievements[def.id] = stamp;
      newlyUnlocked.push(def);
    }
  }
  if (newlyUnlocked.length > 0) {
    scheduleSave();
  }
  return newlyUnlocked;
}

export function recordCommit(msg: string, ins: number, del: number, isSloppy: boolean, project?: string) {
  touchToday();
  notebook.stats.totalCommits += 1;
  if (project) recordProject(project);
  if (isSloppy) {
    notebook.habits.sloppyCommitCount += 1;
    addMemoryNote("commit", `写了敷衍 commit「${msg.slice(0, 20)}」（累计 ${notebook.habits.sloppyCommitCount} 次）`);
  } else if (del > ins + 25) {
    notebook.habits.cleanRefactorCount += 1;
    addMemoryNote("milestone", `漂亮重构：净删 ${del - ins} 行代码（「${msg.slice(0, 24)}」）`);
  }
  scheduleSave();
}

// Frozen session-start snapshot for KV-cache-friendly Turn 0 (computed ONCE per session, never mutated mid-session)
export function buildSessionMemorySnapshot(): string {
  touchToday();
  const parts: string[] = [];
  const s = notebook.stats;
  parts.push(`相伴第${s.totalDays}天，累计共饮${s.totalDrinks}杯、生命之水${s.totalLifeWaterShots}瓶、摸头${s.totalPats}次。`);

  const rl = notebook.roulette;
  if (rl.wins + rl.losses > 0) {
    parts.push(`轮盘拼酒战绩：达令赢${rl.wins}局、醺儿赢${rl.losses}局（最高连胜${rl.bestStreak}）。`);
  }

  if (s.lateNightStreak >= 1 && s.lastLateNightDate) {
    parts.push(`作息记录：最近一次熬到凌晨在${s.lastLateNightDate}（连熬${s.lateNightStreak}晚）。`);
  }

  const topProjects = Object.entries(notebook.habits.recentProjects)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 3)
    .map(([k]) => k);
  if (topProjects.length > 0) {
    parts.push(`最近在折腾的东西：${topProjects.join("、")}。`);
  }

  const topApps = Object.entries(notebook.habits.recentApps)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k]) => k);
  if (topApps.length > 0) {
    parts.push(`平时常开的应用：${topApps.join("、")}。`);
  }

  const topModels = Object.entries(notebook.habits.favoriteModels)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([k]) => k);
  if (topModels.length > 0) {
    parts.push(`常用模型：${topModels.join("、")}。`);
  }

  const favSongs = notebook.habits.favoriteSongs.slice(0, 2).map((x) => `《${x.title}》(${x.plays}次)`);
  if (favSongs.length > 0) {
    parts.push(`常听歌曲：${favSongs.join("、")}。`);
  }

  const userNotes = notebook.notes.filter((n) => n.tag === "user").slice(-6);
  const diaryNotes = notebook.notes.filter((n) => n.tag === "diary").slice(-4);
  const autoNotes = notebook.notes.filter((n) => n.tag !== "user" && n.tag !== "diary").slice(-3);
  const pinned = [...userNotes, ...diaryNotes, ...autoNotes];
  if (pinned.length > 0) {
    parts.push("小酒本记忆：\n" + pinned.map((n) => `- [${n.date}] ${n.text}`).join("\n"));
  }

  if (notebook.recentSpoken.length > 0) {
    parts.push("上一场酒局说过的话（避免重复）：" + notebook.recentSpoken.slice(-3).join(" / "));
  }

  return parts.join("\n");
}

// Backward-compatible alias
export function buildMemoryPromptContext(): string {
  return buildSessionMemorySnapshot();
}

import { afterAll, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "fan-soule-mem-test-"));
process.env.FAN_SOULE_DATA_DIR = tempDir;

const mem = await import("../daemon/memory.ts");

afterAll(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("WineNotebook Persistence, Deduplication & Achievements", () => {
  test("initializes clean notebook with starter GIFs inside isolated FAN_SOULE_DATA_DIR", () => {
    const nb = mem.getNotebook();
    expect(nb.collection.seenGifs.length).toBeGreaterThanOrEqual(4);
    expect(nb.roulette.wins).toBe(0);
    expect(nb.roulette.losses).toBe(0);
  });

  test("deduplicates rapid repeated song plays within 10-minute cooldown", () => {
    mem.recordSongPlay("DEMON'S SHOT", "Aiobahn");
    mem.recordSongPlay("DEMON'S SHOT", "Aiobahn");
    mem.recordSongPlay("DEMON'S SHOT", "Aiobahn");
    const song = mem
      .getNotebook()
      .habits.favoriteSongs.find((s) => s.title === "DEMON'S SHOT");
    expect(song).toBeDefined();
    expect(song?.plays).toBe(1);
  });

  test("tracks cocktails, roulette results, decisions, and unlocks achievements", () => {
    mem.recordDrink(false);
    mem.recordCocktailOrder("cola_mix");
    mem.recordCocktailOrder("iced_tea");
    mem.recordRouletteResult("user");
    mem.recordRouletteResult("user");
    mem.recordRouletteResult("user");
    mem.recordRouletteDecision("火锅");

    const newly = mem.evaluateAchievements().map((a) => a.id);
    expect(newly).toContain("first_toast");
    expect(newly).toContain("cola_alchemist");
    expect(newly).toContain("iced_tea_trap");
    expect(newly).toContain("roulette_first_win");
    expect(newly).toContain("roulette_streak_3");
    expect(newly).toContain("decision_maker");

    // Second evaluation should not re-emit already unlocked achievements
    expect(mem.evaluateAchievements().length).toBe(0);

    const snapshot = mem.buildSessionMemorySnapshot();
    expect(snapshot).toContain("轮盘拼酒战绩");
  });
});

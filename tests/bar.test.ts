import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import {
  ACHIEVEMENTS,
  COCKTAILS,
  GALLERY_BY_FILE,
  GALLERY_CATALOG,
  applyUserRouletteDrink,
  applyUserRouletteItem,
  createRouletteMatch,
  stepPetRouletteTurn
} from "../daemon/bar.ts";

const ROOT = path.resolve(import.meta.dir, "..");

describe("63-GIF Asset Catalog & Bar Integrity", () => {
  test("GALLERY_CATALOG matches assets/gifs/pip_* files 1:1", () => {
    const diskFiles = fs
      .readdirSync(path.join(ROOT, "assets", "gifs"))
      .filter((f) => f.startsWith("pip_"))
      .sort();
    const catFiles = GALLERY_CATALOG.map((g) => g.file).sort();
    expect(catFiles).toEqual(diskFiles);
    expect(catFiles.length).toBe(63);
  });

  test("all states.json GIFs and memes exist in catalog", () => {
    const states = JSON.parse(
      fs.readFileSync(path.join(ROOT, "config", "states.json"), "utf8")
    );
    for (const [stateName, list] of Object.entries(states.states || {})) {
      expect(Array.isArray(list)).toBe(true);
      for (const f of list as string[]) {
        expect(GALLERY_BY_FILE.has(f)).toBe(true);
      }
      expect((list as string[]).length).toBeGreaterThan(0);
      expect(stateName.length).toBeGreaterThan(0);
    }
    for (const f of Object.values(states.memes || {})) {
      expect(GALLERY_BY_FILE.has(String(f))).toBe(true);
    }
  });

  test("cocktails reference valid assets and keep balanced BAC curve", () => {
    expect(COCKTAILS.length).toBe(6);
    for (const c of COCKTAILS) {
      for (const step of c.sequence) {
        expect(GALLERY_BY_FILE.has(step.gif)).toBe(true);
      }
      if (c.memeFile) {
        expect(GALLERY_BY_FILE.has(c.memeFile)).toBe(true);
      }
      if (!c.isSober) {
        // No single drink should immediately spike BAC from 0 to 99.5
        expect(c.bacDelta).toBeGreaterThan(0);
        expect(c.bacDelta).toBeLessThanOrEqual(45);
        expect(c.setBac).toBeUndefined();
      }
    }
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(12);
  });
});

describe("Pandemonium Drinking Roulette Engine", () => {
  test("100 simulated matches terminate cleanly with valid assets and fair balance", () => {
    let userWins = 0;
    let petWins = 0;
    for (let g = 0; g < 100; g++) {
      const m = createRouletteMatch();
      let steps = 0;
      while (m.active && steps < 80) {
        steps++;
        if (m.turn === "user") {
          if (m.userHp <= 2 && m.userItems.includes("ice")) {
            applyUserRouletteItem(m, "ice");
          }
          if (m.userItems.includes("peek") && !m.peekedResult) {
            applyUserRouletteItem(m, "peek");
          }
          const rem = m.chamber.slice(m.cursor);
          const live = rem.filter((s) => s.kind === "live").length;
          const ratio = rem.length ? live / rem.length : 0.5;
          const targetPet =
            m.peekedResult === "live"
              ? true
              : m.peekedResult === "blank"
                ? false
                : ratio >= 0.5;
          if (
            targetPet &&
            !m.doubleActive &&
            m.userItems.includes("double") &&
            (m.peekedResult === "live" || ratio >= 0.6)
          ) {
            applyUserRouletteItem(m, "double");
          }
          const res = applyUserRouletteDrink(m, targetPet ? "pet" : "self");
          expect(res.ok).toBe(true);
          if (res.effect) {
            expect(GALLERY_BY_FILE.has(res.effect.petGif)).toBe(true);
          }
        } else {
          const eff = stepPetRouletteTurn(m, 40);
          expect(eff).not.toBeNull();
          if (eff) {
            expect(GALLERY_BY_FILE.has(eff.petGif)).toBe(true);
          }
        }
      }
      expect(m.winner).not.toBeNull();
      if (m.winner === "user") userWins++;
      else petWins++;
    }
    expect(userWins + petWins).toBe(100);
    // Smart player vs smart Fan Soule should both win plenty of games (roughly 35%-75%)
    expect(userWins).toBeGreaterThanOrEqual(25);
    expect(petWins).toBeGreaterThanOrEqual(20);
  });
});

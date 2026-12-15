import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dir, "..");

describe("Source Syntax & Shell Scripts", () => {
  test("all daemon/*.ts files transpile cleanly", () => {
    const ts = new Bun.Transpiler({ loader: "ts" });
    const files = fs
      .readdirSync(path.join(ROOT, "daemon"))
      .filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThanOrEqual(7);
    for (const f of files) {
      const src = fs.readFileSync(path.join(ROOT, "daemon", f), "utf8");
      expect(() => ts.transformSync(src)).not.toThrow();
    }
  });

  test("all web/*.js and inline <script> blocks in web/*.html parse cleanly", () => {
    const js = new Bun.Transpiler({ loader: "js" });
    const webDir = path.join(ROOT, "web");
    for (const f of fs.readdirSync(webDir)) {
      const full = path.join(webDir, f);
      if (f.endsWith(".js")) {
        expect(() => js.transformSync(fs.readFileSync(full, "utf8"))).not.toThrow();
      } else if (f.endsWith(".html")) {
        const html = fs.readFileSync(full, "utf8");
        const matches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
        for (const m of matches) {
          expect(() => js.transformSync(m[1])).not.toThrow();
        }
      }
    }
  });

  test("all bash scripts pass bash -n syntax validation", () => {
    const scripts = [
      "bin/fan-soule",
      "macos/build.sh",
      "scripts/package-mac.sh",
      "integrations/install-integrations.sh"
    ];
    for (const rel of scripts) {
      const res = Bun.spawnSync(["bash", "-n", path.join(ROOT, rel)]);
      expect(res.exitCode).toBe(0);
    }
  });
});

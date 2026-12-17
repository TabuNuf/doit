// Fails when a module imports a tier it may not (Docs/Architecture.md, Layers).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
const ALLOWED = {
  domain: { tiers: ["domain"], node: [] },
  store: { tiers: ["domain", "store"], node: ["node:fs", "node:path", "node:os", "node:child_process", "node:tls", "node:sqlite"] },
  cli: { tiers: ["domain", "cli"], node: [] },
  server: { tiers: ["domain", "server"], node: ["node:http", "node:fs", "node:path"] },
  desktop: { tiers: ["desktop"], node: "any", packages: ["electron"] },
};

// desktop/ is a top-level folder; the other tiers sit under src/.
const tierOf = file => file.startsWith("desktop/") ? "desktop" : file.split("/")[1];

export function violations(files) {
  const out = [];
  for (const [file, text] of files) {
    const tier = tierOf(file);
    const rule = ALLOWED[tier];
    if (!rule) continue;
    for (const m of text.matchAll(/^\s*import\s[^"']*["']([^"']+)["']/gm)) {
      const spec = m[1];
      if (spec.startsWith("node:")) { if (rule.node !== "any" && !rule.node.includes(spec)) out.push(`${file} imports ${spec}`); continue; }
      if (!spec.startsWith(".")) { if (!(rule.packages ?? []).includes(spec)) out.push(`${file} imports package ${spec}`); continue; }
      const target = tierOf(path.posix.normalize(path.posix.join(path.posix.dirname(file), spec)));
      if (!rule.tiers.includes(target)) out.push(`${file} imports ${spec} (${target})`);
    }
  }
  return out;
}

function sources() {
  const files = [];
  const walk = dir => {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(rel);
      else if (e.name.endsWith(".js")) files.push([rel, fs.readFileSync(path.join(ROOT, rel), "utf8")]);
    }
  };
  walk("src");
  if (fs.existsSync(path.join(ROOT, "desktop"))) walk("desktop");
  return files;
}

test("no module imports a tier it may not", () => {
  assert.deepEqual(violations(sources()), []);
});

test("the guard catches a forbidden import", () => {
  const bad = [["src/cli/cli.js", 'import { SqliteBoard } from "../store/sqliteBoard.js";\n'], ["src/domain/x.js", 'import fs from "node:fs";\n']];
  assert.equal(violations(bad).length, 2);
});

test("node:sqlite is allowed in the store only", () => {
  const sql = 'import { DatabaseSync } from "node:sqlite";\n';
  assert.deepEqual(violations([["src/store/x.js", sql]]), []);
  assert.equal(violations([["src/domain/x.js", sql], ["src/cli/x.js", sql], ["src/server/x.js", sql]]).length, 3);
});

test("node:tls and node:child_process are allowed in the store only", () => {
  const imports = 'import tls from "node:tls";\nimport { execFile } from "node:child_process";\n';
  assert.deepEqual(violations([["src/store/x.js", imports]]), []);
  assert.equal(violations([["src/domain/x.js", imports], ["src/cli/x.js", imports], ["src/server/x.js", imports]]).length, 6);
});

test("desktop/ may import electron, node built-ins and itself, never src/ or web/", () => {
  const ok = 'import { app } from "electron";\nimport fs from "node:fs";\nimport { routeLink } from "./links.js";\n';
  assert.deepEqual(violations([["desktop/main.js", ok]]), []);
  const bad = 'import { Board } from "../src/domain/board.js";\nimport { S } from "../web/state.js";\nimport x from "express";\n';
  assert.equal(violations([["desktop/main.js", bad]]).length, 3);
  assert.equal(violations([["src/server/x.js", 'import { app } from "electron";\n']]).length, 1);
});

test("the contact book and the games catalog never import the ratings facade", () => {
  for (const f of ["src/domain/contactBook.js", "src/domain/gameCatalog.js"]) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), "utf8"), /ratings\.js/, f);
});

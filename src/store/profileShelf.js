// ProfileShelf: the game profiles. A project's own `<docs>/Marketing/Profile.md` (the game is the
// project id), and `Docs/Profiles/*.md` in the marketing project (settings key `marketingProject`)
// for games without a project (the game is the file name without `.md`). A project's own wins, and
// its kind is the project's kind; a project with a kind but no file is listed with `missing: true`.

import fs from "node:fs";
import path from "node:path";
import { SCORES } from "../domain/gameEntries.js";
import { marketingProjectOf } from "./settings.js";
import { ContactError, SCALES, scaleLabel, checkDate } from "../domain/contacts.js";

const STAGES = ["in development", "demo", "released"];
const KINDS = ["game", "application", "podcast"];
const OWN = path.join("Marketing", "Profile.md");
const list = v => String(v ?? "").split(",").map(s => s.trim()).filter(Boolean);

/** `achiever 3, explorer 1, ...` as {score: 0 to 3 or null}; a missing or bad score is null and a text in `problems`. */
function readScores(text, who, problems) {
  const got = new Map(String(text).split(",").map(s => s.trim().split(/\s+/)).filter(p => p[0]).map(([k, v]) => [k.toLowerCase(), v]));
  const out = {};
  for (const s of SCORES) {
    const v = got.get(s);
    const n = v === undefined ? null : Number(v);
    if (v === undefined) problems.push(`${who}: score ${s} is missing`);
    else if (!Number.isInteger(n) || n < 0 || n > 3) problems.push(`${who}: score ${s} must be 0 to 3: ${v}`);
    out[s] = v !== undefined && Number.isInteger(n) && n >= 0 && n <= 3 ? n : null;
  }
  return out;
}

/** One `### name` block's `Who:`, `Types:` and `Scores:` lines. */
function personaLine(p, line, problems) {
  const m = line.match(/^(Who|Types|Scores):\s*(.*?)\s*$/i);
  if (!m) return;
  const key = m[1].toLowerCase();
  if (key === "who") p.who = m[2];
  else if (key === "types") p.types = list(m[2]).map(s => s.toLowerCase());
  else p.scores = readScores(m[2], `persona ${p.name}`, problems);
}

/** A profile from its text: `# Name`, then `Key: value` lines, `Beat: YYYY-MM-DD name` lines and a `## Personas` section. Unknown keys are ignored; a bad beat or score goes into `problems`. */
export function parseProfile(game, text) {
  const out = { game, name: game, kind: "game", genres: [], platforms: [], stage: "", release: "", needs: [], scale: [], types: [], beats: [], personas: [], problems: [] };
  let inPersonas = false, persona = null;
  for (const line of text.split("\n")) {
    const sec = line.match(/^##\s+(.+?)\s*$/);
    if (sec && !line.startsWith("###")) { inPersonas = sec[1].toLowerCase() === "personas"; persona = null; continue; }
    if (inPersonas) {
      const b = line.match(/^###\s+(.+?)\s*$/);
      if (b) out.personas.push(persona = { name: b[1], who: "", types: [], scores: Object.fromEntries(SCORES.map(s => [s, null])) });
      else if (persona) personaLine(persona, line, out.problems);
      continue;
    }
    const h = line.match(/^#\s+(.+?)\s*$/);
    if (h && out.name === game) { out.name = h[1]; continue; }
    const beat = line.match(/^Beat:\s*(\S+)\s*(.*?)\s*$/i);
    if (beat) {
      try { out.beats.push({ date: checkDate(beat[1], "Beat date"), name: beat[2] }); } catch { out.problems.push(`Beat date must be YYYY-MM-DD: ${beat[1]}`); }
      continue;
    }
    const m = line.match(/^(Genres|Platforms|Stage|Release|Needs|Kind|Scale|Types):\s*(.*?)\s*$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (key === "kind") out.kind = KINDS.includes(m[2].toLowerCase()) ? m[2].toLowerCase() : "game";
    else if (key === "stage" || key === "release") out[key] = m[2];
    else if (key === "scale") out.scale = (got => SCALES.filter(x => got.includes(x)))(list(m[2]).map(scaleLabel).filter(Boolean));
    else if (key === "types") out.types = list(m[2]).map(s => s.toLowerCase());
    else out[key] = list(m[2]);
  }
  out.beats.sort((a, b) => a.date.localeCompare(b.date));
  return out;
}

export function profileTemplate(name, kind = "game") {
  return `# ${name}\n\nKind: ${kind}\nGenres: \nPlatforms: \nStage: in development\nRelease: \nNeeds: \nScale: \n\n<!-- Types: one or two from doit game-types, e.g. Types: city builder, colony sim -->\n<!-- Beat: 2027-03-01 Release (one line per beat, repeatable) -->\n<!-- ## Personas, then one block per persona (one to three):\n### Name\nWho: one line on who plays it\nTypes: city builder\nScores: achiever 3, explorer 1, socialiser 0, killer 0, pressure 3, creation 2\n-->\n`;
}

/** The profile text with each `Key: value` line set (added at the end when missing); every other line stays as it was. */
export function applyProfile(text, values) {
  let out = text.endsWith("\n") || !text ? text : text + "\n";
  for (const [key, value] of Object.entries(values)) {
    const line = new RegExp(`^${key}:.*$`, "im");
    out = line.test(out) ? out.replace(line, () => `${key}: ${value}`) : `${out}${key}: ${value}\n`;
  }
  return out;
}

export class ProfileShelf {
  constructor(settingsFile) { this.settingsFile = settingsFile; }

  list() {
    const byGame = new Map();
    const dir = this.#dir(false);
    if (dir && fs.existsSync(dir)) {
      for (const f of fs.readdirSync(dir).filter(f => f.endsWith(".md") && !f.startsWith(".")))
        byGame.set(f.slice(0, -3), parseProfile(f.slice(0, -3), fs.readFileSync(path.join(dir, f), "utf8")));
    }
    for (const p of this.settingsFile.read().projects) {
      if (p.marketed === false) { byGame.delete(p.id); continue; } // not marketed: kept out of every Marketing list
      const file = path.join(p.path, p.docs, OWN);
      if (fs.existsSync(file)) {
        const own = parseProfile(p.id, fs.readFileSync(file, "utf8"));
        byGame.set(p.id, { ...own, kind: p.kind || own.kind, project: p.id });
      } else if (p.kind) byGame.set(p.id, { ...parseProfile(p.id, `# ${p.name}\n`), kind: p.kind, project: p.id, missing: true });
    }
    return [...byGame.values()].sort((a, b) => a.game.localeCompare(b.game));
  }

  has(game) {
    return this.list().some(p => p.game === game);
  }

  /** Writes the template into a registered project's `<docs>/Marketing/Profile.md`; the game is the project id. */
  createFor(projectId, kind) {
    const p = this.settingsFile.read().projects.find(x => x.id === projectId);
    if (!p) throw new ContactError(`No project ${projectId}`);
    kind = kind || p.kind || "game";
    if (!KINDS.includes(kind)) throw new ContactError(`Kind must be ${KINDS.join(", ")}: ${kind}`);
    const file = path.join(p.path, p.docs, OWN);
    if (fs.existsSync(file)) throw new ContactError(`${projectId} already has a profile: ${file}`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, profileTemplate(p.name, kind));
    return { ...parseProfile(p.id, fs.readFileSync(file, "utf8")), project: p.id, file };
  }

  /** Sets the profile fields of a project that has a kind, creating `<docs>/Marketing/Profile.md` from the template when missing.
   *  `fields` has genres, platforms, needs (arrays), stage and release, and scale and types (arrays; left as they are when undefined); other content of an existing file stays. */
  save(projectId, fields) {
    const p = this.settingsFile.read().projects.find(x => x.id === projectId);
    if (!p) throw new ContactError(`No project ${projectId}`);
    if (!p.kind) throw new ContactError(`${projectId} has no kind: set its kind first, a profile belongs to a game, application or podcast`);
    const file = path.join(p.path, p.docs, OWN);
    const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : profileTemplate(p.name, p.kind);
    const f = fields;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // Keys are set above the Personas section: a persona has its own `Types:` line.
    const at = text.search(/^## Personas/im);
    const [head, tail] = at < 0 ? [text, ""] : [text.slice(0, at), text.slice(at)];
    const set = { Kind: p.kind, Genres: f.genres.join(", "), Platforms: f.platforms.join(", "), Stage: f.stage, Release: f.release, Needs: f.needs.join(", "), ...(f.scale ? { Scale: f.scale.join(", ") } : {}), ...(f.types ? { Types: f.types.join(", ") } : {}) };
    const body = applyProfile(head, set);
    fs.writeFileSync(file, tail ? body.replace(/\n*$/, "\n\n") + tail : body);
    return { ...parseProfile(p.id, fs.readFileSync(file, "utf8")), project: p.id, file };
  }

  /** Writes the template for a new profile; `game` is the file name, `name` the title (default: the file name). */
  create(game, name = game) {
    if (!/^[\w][\w .-]*$/.test(game) || game.includes("..")) throw new ContactError(`Not a usable profile name: ${game}`);
    const dir = this.#dir(true);
    const file = path.join(dir, game + ".md");
    if (fs.existsSync(file)) throw new ContactError(`Profile ${game} already exists`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, profileTemplate(name));
    return parseProfile(game, fs.readFileSync(file, "utf8"));
  }

  /** The Profiles folder of the marketing project; null when that project is not registered (or throws when `must`). */
  #dir(must) {
    const settings = this.settingsFile.read();
    const id = marketingProjectOf(settings);
    const p = settings.projects.find(x => x.id === id);
    if (!p) {
      if (must) throw new ContactError(`No project ${id} for profiles; register it or set marketingProject`);
      return null;
    }
    return path.join(p.path, p.docs, "Profiles");
  }
}

export { STAGES, KINDS };

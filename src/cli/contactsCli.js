// The contact commands of the doit CLI. Cli parses, this class runs them against the ContactBook.
// Files are read through `readText(path)`, given by the root: the CLI tier does not touch the disk.

import { checkScales, countLabel, readCount } from "../domain/contacts.js";
import { commaList } from "../domain/rules.js";
import { keyValues } from "./parse.js";

const USAGE = {
  contacts: "doit contacts [--type t] [--fits <game>] [--genre g] [--status s] [--scale <label>] [--relevant|--irrelevant] [--parked [--now-relevant]] [--hidden] [--unresearched] [--all] [--contacted <game>] [--not-contacted <game>] [--no-about] [--due] [--reach <n>] [--json] | doit contacts import <file> | doit contacts migrate-scale [--apply]",
  show: "doit contact show <id> [--json]",
  add: "doit contact add <name> --type a,b [--email] [--reach <followers>] [--genres a,b] [--about text] [--topic] [--notes] [--status] [--next YYYY-MM-DD] [--channels kind=url|followers|date,...] [--reddit url] [--scales a,b] [--scale_note text] [--checked YYYY-MM-DD]",
  set: "doit contact set <id> key=value ...   keys: name types topic email reach genres about special notes status next channels channel reddit scales scale_note checked (special= clears the mark; channel= sets one channel)",
  profile: "doit profile add <project> [--kind game|application|podcast] | doit profile set <project> key=value ...   keys: scale types genres platforms stage release needs",
  game: "doit contact game add <id> <title> --scale a,b --kind played|reviewed|streamed --date YYYY-MM-DD --source <url> [--genre a,b] | doit contact game remove <id> <title>",
  fit: "doit fit <id> <game> <reason> [--tier strong|good|long-shot|none] | doit fit <id> <game> --remove",
  touch: "doit touch <id> mail|reply|video [--game g] [--date YYYY-MM-DD]",
};

const need = (v, usage) => { if (v === undefined || v === "") throw new Error(`Usage: ${usage}`); return v; };
const csv = commaList;

/** One channel from `kind=url` or `kind=url|followers|date|dead` (dead: `dead` = seen dead today, a date, or `alive` to clear; followers 12400, 12k or 1.2M; an empty part is unknown). */
function channel(p) {
  const i = p.indexOf("=");
  if (i < 1) throw new Error(`Expected kind=url or kind=url|followers|date|dead, got: ${p}`);
  const [url, followers = "", active = "", dead = ""] = p.slice(i + 1).split("|").map(x => x.trim());
  const n = followers && followers !== "-" ? readCount(followers) : null;
  if (followers && followers !== "-" && n === null) throw new Error(`Followers must be a count like 12400, 12k or 1.2M: ${followers}`);
  return { kind: p.slice(0, i).trim(), url, followers: n, active, dead };
}

/** "youtube=https://a|4.7M|2026-11-26,twitch=https://b" as channels. */
const channels = v => csv(v).map(channel);

/** CLI keys (and flags) to the fields of a contact. */
function fields(src) {
  const out = {};
  for (const [k, v] of Object.entries(src)) {
    if (k === "type" || k === "types") out.types = csv(v);
    else if (k === "channels") out.channels = channels(v);
    else if (k === "genres" || k === "genre") out.genres = csv(v);
    else if (k === "scales" || k === "scale") out.scales = v === "" ? [] : checkScales(v);
    else if (k === "scale_note" || k === "scale-note") out.scaleNote = v;
    else if (["name", "about", "topic", "email", "reach", "notes", "status", "next", "special", "reddit", "checked"].includes(k)) out[k] = v;
    else throw new Error(`Unknown field "${k}"; use name types topic email reach genres about special notes status next channels reddit scales scale_note checked`);
  }
  return out;
}

export class ContactsCli {
  /** `ratings` (a RatingCli, optional) adds the rating lines to `contact show`. */
  constructor(book, print, readText, ratings = null) {
    this.ratings = ratings;
    this.book = book;
    this.print = print;
    this.readText = readText;
  }

  contacts(pos, flags) {
    if (pos[0] === "import") return this.#import(pos[1]);
    if (pos[0] === "migrate-scale") return this.#migrateScale(flags.apply);
    const list = this.book.list({ type: flags.type, fits: flags.fits, genre: flags.genre, status: flags.status, reach: flags.reach, due: flags.due,
      scale: flags.scale, nowRelevant: flags["now-relevant"], relevant: flags.relevant, irrelevant: flags.irrelevant, parked: flags.parked, all: flags.all, hidden: flags.hidden, unresearched: flags.unresearched,
      contacted: flags.contacted, notContacted: flags["not-contacted"], noAbout: flags["no-about"] });
    if (flags.json) return this.print(JSON.stringify(list, null, 1));
    if (!list.length) return this.print("No contacts.");
    const why = flags.relevant || flags["now-relevant"];
    for (const c of list) this.print(line(c) + (why && c.why ? `  relevant: ${c.why}` : ""));
  }

  contact(pos, flags) {
    const [sub, ...rest] = pos;
    if (sub === "show") return this.#show(need(rest[0], USAGE.show), flags);
    if (sub === "game") return this.#game(rest, flags);
    if (sub === "add") {
      const c = this.book.add({ ...fields({ ...flags, name: need(rest.join(" "), USAGE.add) }), });
      return this.print(`Added contact ${c.id}: ${c.name}`);
    }
    if (sub === "set") {
      const changes = keyValues(rest.slice(1), ["channel"]);
      if (!Object.keys(changes).length) throw new Error(`Usage: ${USAGE.set}`);
      const id = need(rest[0], USAGE.set);
      const { channel: many, ...others } = changes;
      const parsed = (many ?? []).map(v => channel(need(v, USAGE.set)));
      let c = Object.keys(others).length ? this.book.update(id, fields(others)) : this.book.get(id);
      for (const ch of parsed) c = this.book.setChannel(id, ch);
      return this.print(line(c));
    }
    throw new Error(`Usage: ${USAGE.show}\n       ${USAGE.add}\n       ${USAGE.set}\n       ${USAGE.game}`);
  }

  fit(pos, flags = {}) {
    if (flags.remove) {
      const c = this.book.removeFit(need(pos[0], USAGE.fit), need(pos[1], USAGE.fit));
      return this.print(line(c));
    }
    const c = this.book.setFit(need(pos[0], USAGE.fit), need(pos[1], USAGE.fit), pos.slice(2).join(" "), flags.tier);
    const tier = c.fit.find(f => f.game === pos[1])?.tier;
    this.print(`${c.name} fits ${pos[1]}${tier ? ` (tier ${tier}, set by hand)` : ""}`);
  }

  touch(pos, flags) {
    const c = this.book.addTouch(need(pos[0], USAGE.touch), { kind: need(pos[1], USAGE.touch), game: flags.game, date: flags.date });
    const t = c.touches[0];
    this.print(`${c.name}: ${t.kind} ${t.date}${t.game ? " " + t.game : ""}`);
  }

  profiles() {
    const list = this.book.profiles();
    if (!list.length) return this.print("No profiles.");
    const today = this.book.today();
    for (const p of list) {
      const beat = (p.beats ?? []).find(b => b.date >= today);
      this.print(`${p.game}  ${p.name}  ${p.kind}  ${p.stage || "-"}${p.release ? "  " + p.release : ""}  scale ${p.scale?.length ? p.scale.join("+") : "-"}  ${p.genres.join(", ")}`
        + (p.types?.length ? `  types ${p.types.join("+")}` : "") + (p.personas?.length ? `  personas ${p.personas.map(x => x.name).join("+")}` : "") + (beat ? `  beat ${`${beat.date} ${beat.name}`.trim()}` : "")
        + (p.problems?.length ? `  problems: ${p.problems.join("; ")}` : ""));
    }
  }

  profile(pos, flags) {
    if (pos[0] === "set") {
      const changes = {};
      for (const kv of pos.slice(2)) {
        const i = kv.indexOf("=");
        if (i < 1) throw new Error(`Expected key=value, got: ${kv}`);
        const k = kv.slice(0, i);
        if (!["scale", "types", "genres", "platforms", "stage", "release", "needs"].includes(k)) throw new Error(`Unknown profile field "${k}"; use scale types genres platforms stage release needs`);
        changes[k] = kv.slice(i + 1);
      }
      if (!Object.keys(changes).length) throw new Error(`Usage: ${USAGE.profile}`);
      const p = this.book.setProfile(need(pos[1], USAGE.profile), changes);
      return this.print(`${p.game}  scale ${p.scale.length ? p.scale.join("+") : "-"}`);
    }
    if (pos[0] !== "add") throw new Error(USAGE.profile);
    const p = this.book.addProfile(need(pos[1], USAGE.profile), flags.kind);
    this.print(`Wrote ${p.file}`);
  }

  #show(id, flags) {
    const c = this.book.get(id);
    if (flags.json) return this.print(JSON.stringify(c, null, 1));
    this.print(line(c));
    if (c.email) this.print(`email ${c.email}`);
    if (c.topic) this.print(`topic ${c.topic}`);
    if (c.genres.length) this.print(`genres ${c.genres.join(", ")}`);
    if (c.about) this.print(`about ${c.about}`);
    if (c.special) this.print(`special ${c.special}`);
    if (c.scales?.length) this.print(`scales ${c.scales.join(", ")}${c.checked ? `  checked ${c.checked}` : ""}`);
    else if (c.checked) this.print(`checked ${c.checked}`);
    if (c.scaleNote) this.print(`scale note ${c.scaleNote}`);
    if (c.reddit) this.print(`reddit ${c.reddit}`);
    for (const ch of c.channels) this.print(`${ch.kind} ${ch.url}${ch.followers !== null && ch.followers !== undefined ? `  ${countLabel(ch.followers)} followers` : ""}${ch.active ? `  active ${ch.active}` : ""}${ch.dead ? `  DEAD since ${ch.dead}` : ""}`);
    if (c.why) this.print(`relevant ${c.why}`);
    for (const f of c.fit) this.print(`fits ${f.game}: ${f.reason}${f.tier ? `  tier ${f.tier} by hand` : ""}`);
    for (const g of c.games ?? []) this.print(`covered ${g.title}  ${g.scales.join("+")}  ${g.kind} ${g.date}  ${g.source}${g.genres.length ? "  " + g.genres.join(", ") : ""}`);
    for (const t of c.touches) this.print(`${t.date} ${t.kind}${t.game ? " " + t.game : ""}`);
    for (const l of this.ratings?.contactLines(c.id) ?? []) this.print(l);
    if (c.notes) this.print(`\n${c.notes}`);
  }

  /** `game add <id> <title> --scale --kind --date --source [--genre]` and `game remove <id> <title>`. */
  #game([action, id, ...title], flags) {
    const t = title.join(" ");
    if (action === "add") {
      const c = this.book.addGame(need(id, USAGE.game), { title: need(t, USAGE.game), scales: flags.scale, kind: flags.kind, date: flags.date, source: flags.source, genres: flags.genre });
      return this.print(`${c.name}: ${c.games.length} covered game${c.games.length === 1 ? "" : "s"}${c.why ? `; relevant: ${c.why}` : ""}`);
    }
    if (action === "remove") {
      const c = this.book.removeGame(need(id, USAGE.game), need(t, USAGE.game));
      return this.print(`${c.name}: ${c.games.length} covered game${c.games.length === 1 ? "" : "s"}`);
    }
    throw new Error(`Usage: ${USAGE.game}`);
  }

  #migrateScale(apply) {
    const done = this.book.migrateScale(Boolean(apply));
    for (const c of done) this.print(`${c.id}  ${c.name}  scales ${c.scales.join("+")}  checked ${c.checked || "-"}${c.retyped.length ? `  retyped ${c.retyped.join("; ")}` : ""}`);
    this.print(`${done.length} contact${done.length === 1 ? "" : "s"} with an Indie fit line${apply ? " migrated" : "; nothing changed, add --apply to migrate"}`);
  }

  #import(file) {
    need(file, "doit contacts import <file>");
    const { added, updated, skipped } = this.book.importCsv(this.readText(file));
    this.print(`Imported: ${added} added, ${updated} updated, ${skipped} skipped`);
  }
}

/** One line: id, name, types, reach, status, next contact (due marked; a parked contact's review date), the scales it covers, the games it fits. */
function line(c) {
  const next = c.next ? `${c.due ? "due" : c.status === "parked" ? "review" : "next"} ${c.next}` : "-";
  const scales = c.scales?.length ? `  scales ${c.scales.join("+")}` : "";
  const fits = c.fit.length ? `  fits ${c.fit.map(f => f.game).join(", ")}` : "";
  const hidden = c.group === "hidden" ? `  hidden: ${c.groupReason}` : "";
  return `${c.id}  ${c.name}  ${c.types.join("+")}  ${c.reach ?? "-"}  ${c.status}  ${next}${scales}${fits}${hidden}`;
}

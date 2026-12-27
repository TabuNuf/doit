// VersionCli: `doit versions` and `doit version show|commits|add|set|join|leave|state|remove`, over the Board.
// Also the flags that answer a version's question, which `add` and `epic set` share.

import { keyValues } from "./parse.js";

const USAGE = "Usage: doit versions <project> | doit version show|commits|add|set|join|leave|state|remove <project> <number> (doit help)";
const HINTS = {
  "fix-or-feature": `--fix says it is a fix; --anyway "<reason>" adds it as a new feature.\nAsk Tabu in chat before --anyway.`,
  outsiders: "Answer each with --join EPIC-nnn,... or --wait EPIC-nnn,...",
  ship: `--reason "<text>" releases it around the unmet checks.`,
};

/** The lines naming the flags that answer a refusal's question, or nothing. */
export const askHint = e => HINTS[e.ask] ? `\n${HINTS[e.ask]}` : "";

/** --fix and --anyway "<reason>" as the Board's {fix, reason}. */
export function answerOf(flags) {
  const anyway = "anyway" in flags;
  if (anyway && !String(flags.anyway ?? "").trim()) throw new Error("--anyway needs a reason");
  if (anyway && flags.fix) throw new Error("Give --fix or --anyway, not both");
  return { fix: Boolean(flags.fix), reason: anyway ? flags.anyway : "" };
}

export const backToPlanned = epic => `${epic} is back to Planned: it is in no version that runs.`;

export class VersionCli {
  constructor(board, print) {
    this.board = board;
    this.print = print;
  }

  versions(pos) {
    const project = need(pos[0], "doit versions <project>");
    const list = this.board.listVersions(project);
    if (!list.length) return this.print("No versions. Add one: doit version add <project> <number>");
    for (const v of list) this.print(`${v.number}  ${v.state.padEnd(11)}  ${days(v)}  ${v.done}/${v.total}`);
  }

  version(pos, flags) {
    const [sub, project, number, ...rest] = pos;
    if (!["show", "commits", "add", "set", "join", "leave", "state", "remove"].includes(sub)) throw new Error(USAGE);
    need(project, "project");
    need(number, "version number");
    this[sub](project, number, rest, flags);
  }

  show(project, number, rest, flags) {
    const v = this.board.showVersion(project, number);
    if (flags.json) return this.print(JSON.stringify(v, null, 1));
    this.print(`${project} ${v.number}  ${v.state}`);
    if (v.goal) this.print(`Goal: ${v.goal}`);
    this.print(v.released ? `Released ${v.released}` : `Target: ${v.target ? `${v.target} (${days(v)})` : "none"}`);
    if (v.around) this.print(`Shipped around: ${v.around}`);
    this.print(`Cut from: ${v.cutFrom}`);
    this.print(`\nEpics ${v.done}/${v.total}:`);
    for (const e of v.epics) this.print(`${e.id}  ${e.status.padEnd(7)} ${e.done}/${e.total}  ${e.name}`);
    if (!v.epics.length) this.print("none");
    const ids = new Set(v.epics.map(e => e.id));
    const open = this.board.list({ project }).filter(t => ids.has(t.epic));
    this.print("\nOpen tasks:");
    for (const t of open) this.print(`${t.id}  ${t.title}  (${t.owner})`);
    if (!open.length) this.print("none");
    if (v.checklist.length) this.print("\nShip checklist:");
    for (const c of v.checklist) this.print(`${c.ok ? "ok  " : "open"}  ${c.label}${c.ok ? "" : `: ${c.items.join(", ")}`}`);
    if (v.log.length) this.print("\nLog:");
    for (const l of v.log) this.print(`${l.at}  ${l.kind}  ${l.ref ?? ""}  ${l.text}`);
  }

  commits(project, number) {
    const { groups, other, note } = this.board.versionCommits(project, number);
    const rows = list => { for (const c of list) this.print(`  ${c.hash}  ${c.date}  ${c.subject}`); };
    if (note) this.print(note);
    for (const g of groups) { this.print(`\n${g.epic}  ${g.name} (${g.commits.length})`); rows(g.commits); }
    if (other.length) { this.print(`\nNot in this version (${other.length})`); rows(other); }
    if (!note && !groups.length && !other.length) this.print("No commits");
  }

  add(project, number, rest, flags) {
    const v = this.board.addVersion(project, { number, goal: flags.goal, target: flags.target });
    this.print(`Added version ${v.number} to ${project}`);
  }

  set(project, number, rest) {
    const fields = keyValues(rest), keys = Object.keys(fields);
    const unknown = keys.find(k => !["number", "goal", "target"].includes(k));
    if (unknown) throw new Error(`Unknown key "${unknown}": the keys are number, goal, target`);
    if (!keys.length) throw new Error("Nothing to set: number, goal or target");
    const v = this.board.setVersion(project, number, fields);
    for (const k of keys) this.print(`${v.number}: ${k}=${k === "number" ? v.number : fields[k]}`);
  }

  join(project, number, [epic], flags) {
    const r = this.board.joinVersion(project, number, need(epic, "epic"), answerOf(flags));
    this.print(`${epic} joined ${r.number}`);
    if (r.planned) this.print(backToPlanned(epic));
  }

  leave(project, number, [epic]) {
    const { planned } = this.board.leaveVersion(project, number, need(epic, "epic"));
    this.print(`${epic} left ${number}`);
    if (planned) this.print(backToPlanned(epic));
  }

  state(project, number, [to], flags) {
    const ids = text => String(text ?? "").split(",").map(s => s.trim()).filter(Boolean);
    const r = this.board.setVersionState(project, number, need(to, "state"), { join: ids(flags.join), wait: ids(flags.wait), reason: flags.reason });
    this.print(`${r.number} is ${r.state}`);
    if (r.state === "Stabilizing" && r.openFeatures.length) this.print(`Feature tasks still open: ${r.openFeatures.join(", ")}`);
    if (r.merge) this.print(`Merge ${r.merge} into main, so its fixes are in the next version too.`);
  }

  remove(project, number) {
    this.board.removeVersion(project, number);
    this.print(`Removed version ${number} of ${project}`);
  }
}

function days(v) {
  if (v.state === "Released") return `released ${v.released}`;
  if (v.daysLeft == null) return "no target";
  const n = Math.abs(v.daysLeft), word = n === 1 ? "day" : "days";
  return v.daysLeft < 0 ? `${n} ${word} late` : `${n} ${word} left`;
}

function need(v, what) {
  if (v === undefined || v === "") throw new Error(`Missing ${what}`);
  return v;
}

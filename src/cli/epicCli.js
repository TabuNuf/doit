// EpicCli: `doit epic add|show|write|append|status|set`, the epic text and status the board keeps in board.db. `readStdin()` gives the text for write.

import { answerOf, backToPlanned } from "./versionCli.js";

export class EpicCli {
  constructor(board, print, readStdin) {
    this.board = board;
    this.print = print;
    this.readStdin = readStdin;
  }

  /** A new epic, Planned unless --status says otherwise; Active is held by the epic limit, its warning printed after the id. */
  add(pos, flags) {
    const project = need(pos[1], "project"), status = flags.status || "Planned";
    const warning = status === "Active" ? this.board.epicLimit(project).message : null;
    this.print(`Added ${this.board.addEpic(project, pos.slice(2).join(" "), status)}`);
    if (warning) this.print(warning);
  }

  show(pos, flags) {
    this.print(this.board.epicText(need(pos[1], "project"), need(pos[2], "epic"), flags.section).replace(/\n+$/, ""));
  }

  write(pos, flags) {
    const [, project, epic] = pos;
    const text = this.readStdin ? this.readStdin() : "";
    if (!text.trim()) throw new Error("Nothing on standard input to write");
    this.board.setEpicText(need(project, "project"), need(epic, "epic"), text, flags.section);
    this.print(`Wrote ${flags.section ? "section " + flags.section + " of " : ""}${epic}`);
  }

  /** Planned or Active, for an open epic; parking and closing are moves (`epic close`, the page). Active is held by the epic limit. */
  status(pos) {
    const [, project, epic, status] = pos;
    if (!["Planned", "Active"].includes(status)) throw new Error("Status is Planned or Active; park or close an epic by moving it");
    const { warning } = this.board.setEpicStatus(need(project, "project"), need(epic, "epic"), status);
    this.print(`${epic} is ${status}`);
    if (warning) this.print(warning);
  }

  /** `epic set <project>/<EPIC-nnn> key=value ...`: state, deadline, after and version (alone, with --fix or --anyway) through Board.setEpicProps; a refusal throws before anything is written. */
  set(pos, flags) {
    const ref = need(pos[1], "doit epic set <project>/<EPIC-nnn> key=value");
    const [project, epic] = ref.includes("/") ? ref.split("/") : [ref, pos[2]];
    const props = {}, shown = [];
    for (const kv of pos.slice(ref.includes("/") ? 2 : 3)) {
      const i = kv.indexOf("=");
      if (i < 1) throw new Error(`Expected key=value, got: ${kv}`);
      const key = kv.slice(0, i);
      if (!["state", "deadline", "after", "version"].includes(key)) throw new Error(`Unknown key "${key}": the keys are state, deadline, after, version`);
      props[key] = kv.slice(i + 1);
      shown.push(key);
    }
    if (!shown.length) throw new Error("Nothing to set: state, deadline, after or version");
    const answer = answerOf(flags);
    if ((answer.fix || answer.reason) && !("version" in props)) throw new Error("--fix and --anyway go with version=");
    const { warning } = this.board.setEpicProps(need(project, "project"), need(epic, "epic"), "version" in props ? { ...props, ...answer } : props);
    for (const key of shown) this.print(`${epic}: ${key}=${props[key]}`);
    if (warning) this.print(warning);
  }

  append(pos) {
    const [, project, epic, section] = pos;
    this.board.appendEpicText(need(project, "project"), need(epic, "epic"), need(section, "section"), pos.slice(4).join(" "));
    this.print(`Appended to ${section} of ${epic}`);
  }
}

function need(v, what) {
  if (v === undefined || v === "") throw new Error(`Missing ${what}`);
  return v;
}

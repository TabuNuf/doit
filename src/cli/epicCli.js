// EpicCli: `doit epic show|write|append|status`, the epic text and status the board keeps in board.db. `readStdin()` gives the text for write.

export class EpicCli {
  constructor(board, print, readStdin) {
    this.board = board;
    this.print = print;
    this.readStdin = readStdin;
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

  /** Planned or Active, for an open epic; parking and closing are moves (`epic close`, the page). */
  status(pos) {
    const [, project, epic, status] = pos;
    if (!["Planned", "Active"].includes(status)) throw new Error("Status is Planned or Active; park or close an epic by moving it");
    this.board.setEpicHeader(need(project, "project"), need(epic, "epic"), "Status", status);
    this.print(`${epic} is ${status}`);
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

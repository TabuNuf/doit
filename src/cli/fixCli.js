// FixCli: `doit fix`, a quick fix filed or moved in one command, over the Board.

import { answerOf } from "./versionCli.js";

const USAGE = 'Usage: doit fix <project> "<title>" | --from <T-id> [--version <number>] (doit help)';

export class FixCli {
  constructor(board, print) {
    this.board = board;
    this.print = print;
  }

  fix(pos, flags) {
    const [project, ...words] = pos;
    if (!project) throw new Error(USAGE);
    for (const flag of ["version", "from", "type", "description"]) {
      if (flag in flags && !flags[flag]) throw new Error(`--${flag} needs a value`);
    }
    const { version, from, type, description } = flags;
    const { task, epic, branch } = this.board.addFix(project, { title: words.join(" "), version, from, type, description, ...answerOf(flags) });
    this.print(`${from ? `Moved ${from} to` : "Added"} ${project}/${task.id} in ${epic} (${task.epicName})`);
    this.print(`Commit as ${task.id}: <summary> on ${branch}`);
  }
}

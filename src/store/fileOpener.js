// FileOpener: the FileDesk's port on the Mac. Hands a file to its default app, or shows it in Finder.

import fs from "node:fs";
import { execFile } from "node:child_process";

export class FileOpener {
  /** `run(program, args)` returns a promise; tests pass their own. */
  constructor(run = start) { this.run = run; }

  /** The path with every link followed. */
  real(file) { return fs.realpathSync(file); }

  async open(file) { await this.run("/usr/bin/open", [file]); }

  async reveal(file) { await this.run("/usr/bin/open", ["-R", file]); }
}

const start = (program, args) => new Promise((resolve, reject) => {
  execFile(program, args, e => (e ? reject(new Error(`The Mac could not open it: ${e.message}`)) : resolve()));
});

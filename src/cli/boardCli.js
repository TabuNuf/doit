// BoardCli: `doit board import|check|restore`, over BoardMigration.

export class BoardCli {
  constructor(migration, print) {
    this.migration = migration;
    this.print = print;
  }

  /** Returns the exit code only when it is not 0 (a check with differences is 1). */
  board(pos, flags) {
    if (!this.migration) throw new Error("The board database is not available here");
    const [sub, arg] = pos;
    if (sub === "import") {
      const r = this.migration.import(need(arg, "project"), { replace: Boolean(flags.replace) });
      return this.print(`Imported ${r.epics} epics and ${r.tasks} tasks of ${arg}`);
    }
    if (sub === "check") {
      const diff = this.migration.check(need(arg, "project"));
      if (!diff.length) return this.print(`${arg}: board.db matches the files`);
      for (const d of diff) this.print(d);
      throw new Error(`${arg}: ${diff.length} differences between the files and board.db`);
    }
    if (sub === "restore") {
      this.migration.restore(need(arg, "backup file"));
      return this.print(`Restored board.db from ${arg}; the file it replaced is kept beside it`);
    }
    throw new Error("Usage: doit board import <project> [--replace] | doit board check <project> | doit board restore <file>");
  }
}

function need(v, what) {
  if (v === undefined || v === "") throw new Error(`Missing ${what}`);
  return v;
}

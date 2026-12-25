// ExportCli: `doit export <folder> [--project <id>]`, over BoardExport.

import { placeLine } from "../domain/mediaUses.js";

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

export class ExportCli {
  constructor(exporter, print) {
    this.exporter = exporter;
    this.print = print;
  }

  export(pos, flags) {
    if (!this.exporter) throw new Error("Export is not available here");
    if (!pos[0]) throw new Error("Usage: doit export <folder> [--project <id>]");
    const done = this.exporter.export(pos[0], { project: flags.project });
    this.print(`Exported to ${done.folder}`);
    for (const p of done.projects) this.print(`${p.id}: ${count(p.docs, "docs file")}, ${count(p.epics, "epic")}, ${count(p.tasks, "task")}, ${count(p.media, "media file")}`);
    for (const m of done.missing) this.print(`missing ${m.ref} in ${placeLine(m.place)}`);
    for (const l of done.leftOut) this.print(`left out ${l.project} doc ${l.path} (a link out of the docs folder)`);
    for (const id of done.skipped) this.print(`not exported: the docs folder of ${id} is not there`);
    this.print("Marketing contacts and mail are not included.");
    const gone = new Set(done.missing.map(m => m.ref)).size;
    const failed = [gone && `${count(gone, "missing file")}`, done.skipped.length && `${count(done.skipped.length, "docs folder")} not there`].filter(Boolean);
    if (failed.length) throw new Error(failed.join(", "));
  }
}

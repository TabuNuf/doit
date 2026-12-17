// GameTypeShelf: the `types` port of the GameCatalog. Reads `GameTypes.md` from the marketing project's docs
// (settings key `marketingProject`, as for templates); a missing file is an empty list.

import fs from "node:fs";
import path from "node:path";
import { marketingProjectOf } from "./settings.js";
import { parseGameTypes } from "../domain/gameTypes.js";

export class GameTypeShelf {
  constructor(settingsFile) { this.settingsFile = settingsFile; }

  /** [{type, neighbours}] */
  list() {
    const settings = this.settingsFile.read();
    const p = settings.projects.find(x => x.id === marketingProjectOf(settings));
    if (!p) return [];
    try { return parseGameTypes(fs.readFileSync(path.join(p.path, p.docs, "GameTypes.md"), "utf8")); } catch (e) { if (e.code === "ENOENT") return []; throw e; }
  }
}

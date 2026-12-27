// What Board.view returns, built from the loaded projects; split out of board.js to keep it under its guard.

import { ticksOf, epicIsParked } from "./task.js";
import { epicArchived, byRank, splitGames } from "./rules.js";
import { projectPage } from "./projectRules.js";

/** `load(id, archived)` gives a project's epics and tasks; `pages` holds each project's page facts (projectRules.js).
 *  `versionsOf(id, loaded)` gives its versions (versionView), or is null on a board that keeps none; each epic carries its version's number. */
export function boardView({ ids, source, load, versionsOf, today, keep, archived, hidden }) {
  const epics = [], parkedEpics = [], closedEpics = [], tasks = [], pages = {}, versions = {};
  for (const id of ids) {
    const loaded = load(id, archived);
    if (versionsOf) versions[id] = versionsOf(id, loaded);
    const numbers = new Map((versions[id] ?? []).map(v => [v.id, v.number])), numberOf = e => numbers.get(e.version) ?? null;
    for (const e of source.closedEpics(id)) closedEpics.push({ project: id, ...e, version: numberOf(e), archived: !!e.archivedOn || epicArchived(e.closed, today, keep) });
    const open = [];
    for (const e of loaded.epics.filter(x => !x.completed)) (epicIsParked(e) ? parkedEpics : open).push({ project: id, id: e.id, name: e.name, status: e.status, game: e.game ?? null, games: splitGames(e.game), event: e.event ?? null, after: e.after ?? null, check: e.check ?? null, brief: e.brief, created: e.created ?? null, createdEstimated: !!e.createdEstimated, deadline: e.deadline ?? null, version: numberOf(e), fixes: Boolean(e.fixes), done: ticksOf(e, loaded.tasks), total: e.lines.length });
    epics.push(...open);
    pages[id] = projectPage(open, loaded.tasks);
    tasks.push(...loaded.tasks.filter(t => (archived || t.state !== "archived") && (hidden || !t.hidden)));
  }
  tasks.sort(byRank);
  closedEpics.sort((a, b) => (b.closed || "").localeCompare(a.closed || "") || b.id.localeCompare(a.id));
  return { epics, parkedEpics, closedEpics, tasks, pages, versions };
}

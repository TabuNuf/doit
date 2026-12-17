// The project page's rules (T-022.33): what waits on the designer, which epic takes the Active card,
// the build order and which open task a task waits for. Pure; Board.view sends the result as `pages`.

import { tabOf } from "./task.js";

const isOpen = t => tabOf(t.state) === "open";
const num = e => Number(e.id.replace(/\D/g, ""));

/** The designer's open tasks of a project that no open task blocks; hidden tasks neither wait nor block (Design.md, Epics). */
export function waitingTasks(tasks) {
  const open = tasks.filter(t => isOpen(t) && !t.hidden);
  return open.filter(t => t.owner === "human" && !open.some(b => b.blocks === t.id));
}

/** The Active epic that takes the first card; one whose only open task is its Check in play task (`check`) does not. */
export function activeEpic(epics, tasks) {
  return epics.find(e => {
    if (e.status !== "Active") return false;
    const open = tasks.filter(t => t.epic === e.id && isOpen(t));
    return !(open.length && e.check && open.every(t => t.id === e.check));
  }) ?? null;
}

/** Open epics in build order: Active first, then by number with each epic after the one its Order line names, epics without tasks last.
 *  An epic is placed once the one it follows is in the list; epics in a cycle go last, by number. */
export function buildOrder(epics) {
  const all = [...epics].sort((a, b) => (b.status === "Active") - (a.status === "Active") || num(a) - num(b));
  const ids = new Set(all.map(e => e.id));
  let left = all.filter(e => e.after && e.after !== e.id && ids.has(e.after) && e.status !== "Active");
  const out = all.filter(e => !left.includes(e));
  for (let placed = true; placed && left.length;) {
    placed = false;
    for (const e of [...left]) {
      let at = out.findIndex(x => x.id === e.after);
      if (at < 0) continue;
      while (out[at + 1] && out[at + 1].after === e.after) at++;
      out.splice(at + 1, 0, e);
      left = left.filter(x => x !== e);
      placed = true;
    }
  }
  out.push(...left);
  return [...out.filter(e => e.total > 0), ...out.filter(e => !(e.total > 0))];
}

/** For each open task an open task of its own epic blocks, that blocker's id: the epic page's "after .n". */
export function blockers(tasks) {
  const after = {};
  for (const t of tasks.filter(isOpen)) {
    const b = tasks.find(x => isOpen(x) && x.epic === t.epic && x.blocks === t.id);
    if (b) after[t.id] = b.id;
  }
  return after;
}

/** One project's page facts from its open epics and its tasks (hidden ones included): ids only, the page looks them up. */
export function projectPage(epics, tasks) {
  return {
    waiting: waitingTasks(tasks).map(t => t.id),
    active: activeEpic(epics, tasks)?.id ?? null,
    order: buildOrder(epics).map(e => e.id),
    after: blockers(tasks),
  };
}

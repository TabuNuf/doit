// versionView: everything an interface shows of one version, from the project's loaded epics and tasks. Pure.
// Ids only where the caller already has the epic or task.

import { tabOf, ticksOf, epicIsOpen } from "./task.js";
import { daysBetween } from "./rules.js";
import { waitingTasks } from "./projectRules.js";
import { typeOf, cutFrom, isRunning, outsiders, shipChecklist } from "./versionRules.js";

const isOpen = t => tabOf(t.state) === "open" && !t.hidden;

/** The open tasks of a version's epics; a parked or closed epic's are hidden and do not count. */
export function openTasksOf(version, epics, tasks) {
  const ids = new Set(epics.filter(e => e.version === version.id).map(e => e.id));
  return tasks.filter(t => ids.has(t.epic) && isOpen(t));
}

/** Features that joined since the version was last locked: a step back to Planned starts the count over. `log` is newest first. */
export function featuresAdded(log) {
  const reset = log.findIndex(l => l.kind === "back" && l.ref === "Planned");
  return (reset < 0 ? log : log.slice(0, reset)).filter(l => l.kind === "feature").length;
}

/** Days to the target date, negative when it has passed, null without one. */
export const daysLeft = (version, today) => version.target ? daysBetween(today, version.target) : null;

/** `next` is the version a refused feature goes to; the Fixes epic comes last among the epics. */
export function versionView(version, { versions, epics, tasks }, log, today, next) {
  const mine = epics.filter(e => e.version === version.id).sort((a, b) => Boolean(a.fixes) - Boolean(b.fixes));
  const open = openTasksOf(version, epics, tasks);
  const waiting = new Set(waitingTasks(tasks).map(t => t.id)), openIds = new Set(tasks.filter(isOpen).map(t => t.id));
  const released = version.state === "Released";
  return {
    ...version,
    type: typeOf(version.number),
    running: isRunning(version),
    cutFrom: cutFrom(version.number),
    daysLeft: released ? null : daysLeft(version, today),
    epics: mine.map(e => ({ id: e.id, name: e.name, status: e.status, open: epicIsOpen(e), fixes: Boolean(e.fixes), done: ticksOf(e, tasks), total: e.lines.length })),
    done: mine.reduce((n, e) => n + ticksOf(e, tasks), 0),
    total: mine.reduce((n, e) => n + e.lines.length, 0),
    openHuman: open.filter(t => t.owner === "human").length,
    openAi: open.filter(t => t.owner === "ai").length,
    openFeatures: open.filter(t => t.type === "task").map(t => t.id),
    added: featuresAdded(log),
    holding: open.filter(t => waiting.has(t.id) || openIds.has(t.blocks)).map(t => t.id),
    checklist: released ? [] : shipChecklist(version, epics, tasks, versions),
    outsiders: version.state === "Planned" && typeOf(version.number) !== "patch" ? outsiders(epics, tasks, versions, version.id) : [],
    next,
    log,
  };
}

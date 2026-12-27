// Every version rule (Docs/Design/Design.md, Versions): numbers, states, the question, the warning, the lock and ship lists.
// Pure: plain versions, epics and tasks in. The CLI and the page share it through VersionDesk.

import { epicIsOpen, ticksOf, tabOf } from "./task.js";

export const VERSION_STATES = ["Planned", "Locked", "Stabilizing", "Released"];

const parts = number => number.split(".").map(Number);

/** "1.5" -> "1.5.0"; anything that is not a released version's number is refused. */
export function parseNumber(text) {
  const given = String(text ?? "").trim();
  if (/-(dev|demo)\d*$/i.test(given)) throw new Error(`${given} is a dev or demo build, not a version: plan the number without the ending`);
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(given);
  const number = m && [m[1], m[2], m[3] ?? 0].map(Number).join(".");
  if (!number || number === "0.0.0") throw new Error(`A version number is major.minor.patch, such as 1.5.0: ${given || "(empty)"}`);
  return number;
}

export function typeOf(number) {
  const [, minor, patch] = parts(number);
  if (patch) return "patch";
  return minor ? "minor" : "major";
}

export function compareNumbers(a, b) {
  const x = parts(a), y = parts(b);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

export function nextMinor(number) {
  const [major, minor] = parts(number);
  return `${major}.${minor + 1}.0`;
}

/** Where the release is cut from: a patch has its own branch. */
export function cutFrom(number) {
  const [major, minor] = parts(number);
  return typeOf(number) === "patch" ? `release/${major}.${minor}` : "main";
}

const isPatch = version => typeOf(version.number) === "patch";

export function isRunning(version) {
  return version.state === "Locked" || version.state === "Stabilizing";
}

/** Whether the version holds other work back: a running minor or major. A patch never does. */
export function holds(version) {
  return isRunning(version) && !isPatch(version);
}

const refuse = message => Object.assign(new Error(message), { status: 409 });

/** Checks a move between states and says whether it goes back; `others` are the project's versions. */
export function stateMove(version, to, others, reason) {
  if (!VERSION_STATES.includes(to)) throw new Error(`State must be one of: ${VERSION_STATES.join(", ")}`);
  const { number, state } = version;
  if (state === "Released") throw refuse(`${number} is released and no longer changes`);
  if (state === to) throw refuse(`${number} is already ${to}`);
  const patch = isPatch(version);
  if (patch && to === "Locked") throw refuse(`${number} is a patch, which has no Locked state`);
  const order = patch ? VERSION_STATES.filter(s => s !== "Locked") : VERSION_STATES;
  const step = order.indexOf(to) - order.indexOf(state);
  const back = step < 0;
  if (step > 1) throw refuse(`${number} is ${state}; the next state is ${order[order.indexOf(state) + 1]}`);
  if (back && !String(reason ?? "").trim()) throw refuse(`Taking ${number} back to ${to} needs a reason`);
  if (!isRunning(version) && isRunning({ state: to })) {
    const first = others.find(o => o.id !== version.id && isRunning(o) && isPatch(o) === patch);
    if (first) throw refuse(`${first.number} is ${first.state}; only one ${patch ? "patch" : "minor or major"} runs at a time`);
  }
  return { back };
}

export function isRolling(epic) {
  return /\(rolling\)\s*$/i.test(epic.name);
}

export function isConformance(epic) {
  return /^conformance$/i.test(epic.name.trim());
}

/** Whether adding `what` (an epic joining, or a task in one of its epics) asks "fix or new feature?". */
export function asks(version, what) {
  const plannedPatch = version.state === "Planned" && isPatch(version);
  const late = what.kind === "epic" ? isRunning(version) : version.state === "Stabilizing";
  if (!late && !plannedPatch) return false;
  if (isRolling(what.epic) || isConformance(what.epic)) return false;
  const task = what.task;
  if (!task) return true;
  return task.type !== "bug" && task.type !== "test" && !(task.owner === "human" && /^Decide:/.test(task.title));
}

const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The warning for a feature added late; `locked` false is a patch that is still Planned. */
export function lateWarning({ number, adds, daysLeft, tasksLeft, added, locked = true }) {
  const days = daysLeft == null ? "" : daysLeft < 0 ? ` and is ${count(-daysLeft, "day")} late` : ` and ${count(daysLeft, "day")} to go`;
  const work = adds ? count(adds, "task") : "work";
  const since = locked ? "since the lock" : "since it was planned";
  const before = added
    ? `${count(added, "feature")} ${added === 1 ? "has" : "have"} joined ${since}.`
    : `No feature has joined ${since}. This would be the first.`;
  return {
    title: "Adding this now is a bad idea",
    text: `${number} has ${count(tasksLeft, "task")} left${days}. This adds ${work} that must be built, playtested and fixed before players get ${adds === 1 ? "it" : "any of it"}. ${before}`,
  };
}

/** The one-line question, with why it is asked. */
export function question({ number, state, name }) {
  const why = state === "Planned" ? "a patch, so only fixes belong in it"
    : state === "Locked" ? "Locked, so no new feature joins it" : `${state}, so only fixes belong in it`;
  return `Is this a fix or a new feature? ${name.replace(/[.?!]+$/, "")}. ${number} is ${why}.`;
}

const isTesting = t => t.owner === "human" && t.type === "test";
const openOf = (epic, tasks) => tasks.filter(t => t.epic === epic.id && tabOf(t.state) === "open");

/** Has a task done and work left that is not the designer's test. */
const halfBuilt = (epic, tasks) => ticksOf(epic, tasks) > 0 && openOf(epic, tasks).some(t => !isTesting(t));

/** The epics a lock must answer for: under way in no running version, and an open Conformance epic. `joiningId` is the version being locked. */
export function outsiders(epics, tasks, versions, joiningId = null) {
  const inside = new Set(versions.filter(isRunning).map(v => v.id));
  if (joiningId != null) inside.add(joiningId);
  return epics.filter(e => {
    if (!epicIsOpen(e) || e.fixes || inside.has(e.version)) return false;
    const open = openOf(e, tasks);
    if (isConformance(e)) return open.length > 0;
    return e.status === "Active" && !e.game && !isRolling(e) && open.some(t => !isTesting(t));
  }).map(e => {
    const done = ticksOf(e, tasks);
    return { id: e.id, name: e.name, status: e.status, done, total: e.lines.length, half: done > 0 };
  });
}

const line = (key, items, met, unmet) => ({ key, ok: !items.length, label: items.length ? unmet(items.length) : met, items });
const ids = list => list.map(x => x.id);

/** What stands between a version and its release: three lines for a patch, six for a minor or major. */
export function shipChecklist(version, epics, tasks, versions) {
  // A parked or closed epic's open tasks are hidden and hold nothing.
  const inside = epics.filter(e => e.version === version.id && epicIsOpen(e));
  const open = inside.flatMap(e => openOf(e, tasks));
  const checks = inside.flatMap(e => openOf(e, tasks).filter(t => t.id === e.check || (isTesting(t) && t.title.trim() === "Check in play")));
  const lines = [
    line("tasks", ids(open), "No task is open in the version", n => `${count(n, "task")} ${n === 1 ? "is" : "are"} open in the version`),
    line("bugs", ids(open.filter(t => t.type === "bug")), "No bug is open", n => `${count(n, "bug")} ${n === 1 ? "is" : "are"} open`),
    line("check", ids(checks), "Every Check in play is done", n => `${n} Check in play ${n === 1 ? "is" : "are"} not done`),
  ];
  if (isPatch(version)) return lines;
  const outside = epics.filter(e => !e.completed && e.version !== version.id);
  const bugs = outside.filter(isRolling).flatMap(e => openOf(e, tasks).filter(t => t.type === "bug"));
  const conformance = epics.filter(e => !e.completed && isConformance(e)).flatMap(e => openOf(e, tasks));
  const half = outside.filter(e => !e.game && !e.fixes && !isRolling(e) && !isConformance(e) && halfBuilt(e, tasks));
  return [...lines,
    line("rolling", ids(bugs), "The rolling bug epic has no open bug", n => `The rolling bug epic has ${count(n, "open bug")}`),
    line("conformance", ids(conformance), "No Conformance work is open", n => `${count(n, "Conformance task")} ${n === 1 ? "is" : "are"} open`),
    line("half", ids(half), "No other epic is half built on main", n => `${count(n, "other epic")} ${n === 1 ? "is" : "are"} half built on main`),
  ];
}

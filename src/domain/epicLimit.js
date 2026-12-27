// The epic limit (Docs/Standard/Core/04-Epics.md, Epics): one epic under way, a second on the designer's yes, never a third.
// Pure: a project's loaded epics and tasks in, the counted epics and the verdict out. The CLI and the page share it through EpicDesk.

import { epicIsOpen, ticksOf, tabOf } from "./task.js";

/** A testing task is the designer's, typed test; an epic whose only open tasks are these is not under way. */
const isTesting = t => t.owner === "human" && t.type === "test";
const isDecide = t => t.owner === "human" && /^Decide:/.test(t.title);

/**
 * The project's epics that count towards the limit, `exceptId` and every version's Fixes epic left out: open, set Active or with a task done
 * whatever the status word, and with an open task that is not a testing task.
 * Each is {id, name, status, claude: [tasks], decide: [tasks]}, the open Claude tasks and open Decide: tasks.
 */
export function countedEpics(epics, tasks, exceptId = null) {
  const out = [];
  for (const e of epics) {
    if (e.id === exceptId || e.fixes || !epicIsOpen(e)) continue;
    if (e.status !== "Active" && ticksOf(e, tasks) === 0) continue;
    const open = tasks.filter(t => t.epic === e.id && tabOf(t.state) === "open" && !isTesting(t));
    if (!open.length) continue;
    out.push({ id: e.id, name: e.name, status: e.status, claude: open.filter(t => t.owner === "ai"), decide: open.filter(isDecide) });
  }
  return out;
}

/** What setting `epicId` Active meets: {counted, refused, message}. message is null with none counted, a warning with one, the refusal with two or more. */
export function activation(epics, tasks, epicId) {
  const counted = countedEpics(epics, tasks, epicId);
  const refused = counted.length >= 2;
  if (!counted.length) return { counted, refused, message: null };
  const head = refused
    ? `${epicId} is not set Active: ${counted.length} epics are already under way, and a third is never started. Finish or park one first.`
    : `Warning: ${counted[0].id} is still under way. Finish it first; a second epic beside it needs the designer's yes, asked in chat.`;
  return { counted, refused, message: [head, ...counted.flatMap(describe)].join("\n") };
}

function describe(e) {
  const list = ts => ts.length ? ts.map(t => `${t.id} ${t.title}`).join("; ") : "none";
  return [`  ${e.id} ${e.name} (${e.status})`, `    Claude: ${list(e.claude)}`, `    Decide: ${list(e.decide)}`];
}

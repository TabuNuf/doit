// ClaudeView: what Claude is working on, what waits on Tabu and what changed, from task data
// and the activity log only. The facade the interfaces use for the Claude view.

import { daysBetween, stamp } from "./rules.js";
import { outreachLines } from "./outreachPlan.js";

/** AI tasks In progress, in rank order. */
export const workingOn = tasks => tasks.filter(t => t.owner === "ai" && t.state === "progress");

/** AI To-do tasks, in rank order. */
export const upNext = tasks => tasks.filter(t => t.owner === "ai" && t.state === "todo");

/** Human To-do tasks that name the task they hold up. */
export const blockedOnYou = tasks => tasks.filter(t => t.owner === "human" && t.state === "todo" && t.blocks);

/** Human open tasks with a deadline 7 days away or nearer, soonest first: the Board's "due within 7 days" filter on 🧑 tasks. */
export const dueSoon = (tasks, today) => tasks
  .filter(t => t.owner === "human" && ["todo", "progress", "backlog"].includes(t.state) && t.deadline && daysBetween(today, t.deadline) <= 7)
  .sort((a, b) => a.deadline.localeCompare(b.deadline));

/** What to do about a task: its done-when, else the first line of its description. */
export const actionOf = t => (t.doneWhen || "").trim() || (t.description || "").split("\n").map(l => l.trim()).find(Boolean) || "";

/** The morning report's lines: a heading, then swept, In progress, top three Up next, Blocked on you, due within 7 days,
 *  and one line for each of `versions`, the running ones. */
export function morningReport({ swept, tasks, today, versions = [] }) {
  const ref = t => `${t.project}/${t.id} ${t.title}`;
  const part = (label, items) => items.length ? `${label} ${items.length}: ${items.join("; ")}` : `${label}: none`;
  const next = upNext(tasks);
  return [
    `Morning report ${today}`,
    part("Swept", swept),
    part("In progress", workingOn(tasks).map(ref)),
    next.length > 3 ? `Up next, top 3 of ${next.length}: ${next.slice(0, 3).map(ref).join("; ")}` : part("Up next", next.map(ref)),
    part("Blocked on you", blockedOnYou(tasks).map(t => `${ref(t)} (blocks ${t.blocks})`)),
    part("Due within 7 days", dueSoon(tasks, today).map(t => `${ref(t)} (due ${t.deadline})`)),
    ...versions.map(versionLine),
  ];
}

/** One running version: number, state, days left and tasks left. */
function versionLine({ project, number, state, daysLeft, openAi, openHuman }) {
  const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const days = daysLeft == null ? "no target" : daysLeft < 0 ? `${count(-daysLeft, "day")} late` : `${count(daysLeft, "day")} left`;
  return `Version ${project} ${number} ${state}: ${days}, ${count(openAi + openHuman, "task")} left`;
}

export class ClaudeView {
  /** `outreach` is optional: anything with `week()`; its lines end the morning report. */
  constructor(board, activity, now = () => new Date(), outreach = null) {
    this.board = board;
    this.outreach = outreach;
    this.activity = activity;
    this.now = now;
  }

  /** Sweeps, then writes the morning report across all projects to the activity log as one block. Changes nothing else. Returns its lines. */
  morning() {
    const swept = this.board.sweepTasks();
    const { tasks } = this.board.view({ project: "all" });
    const versions = this.board.projects().flatMap(p => this.board.listVersions(p.id).filter(v => v.running).map(v => ({ project: p.id, ...v })));
    const lines = morningReport({ swept, tasks, today: stamp(this.now()).slice(0, 10), versions });
    if (this.outreach) lines.push(...outreachLines(this.outreach.week()));
    this.activity.record(...lines.map(what => ({ ref: "morning", what })));
    return lines;
  }

  /** One line under a name that is not a task (like `festivals`) in the activity log, for a scheduled run's summary. */
  note(topic, text) {
    const t = String(topic ?? "").trim(), what = String(text ?? "").trim();
    if (!/^[a-z][a-z-]*$/.test(t)) throw new Error(`The log name is lower case letters and dashes, like "festivals": ${topic}`);
    if (!what) throw new Error("Nothing to log");
    this.activity.record({ ref: t, what });
  }

  /** The panes for one project or "all"; each card carries its last logged change. `due` is what the badge counts. */
  panes(project = "all") {
    const { tasks } = this.board.view({ project });
    const log = this.activity.recent({ project });
    const last = new Map();
    for (const e of log) if (!last.has(e.ref)) last.set(e.ref, e);
    const card = t => {
      const e = last.get(`${t.project}/${t.id}`);
      return { project: t.project, id: t.id, title: t.title, blocks: t.blocks, deadline: t.deadline, action: actionOf(t),
        last: e ? { at: e.at, what: e.what } : { at: t.updated, what: t.updated ? "updated" : "" } };
    };
    return {
      working: workingOn(tasks).map(card),
      blocked: blockedOnYou(tasks).map(card),
      due: dueSoon(tasks, stamp(this.now()).slice(0, 10)).map(card),
      upNext: upNext(tasks).map(card),
      log,
    };
  }
}

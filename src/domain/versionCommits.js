// A version's commits: where they start and end among a project's labels and branches, and which epic each
// belongs to by its message (Design.md, Versions, Commits). Pure but for the git port it is handed.

import { parseNumber, typeOf, cutFrom, compareNumbers } from "./versionRules.js";

/** The version a label or branch name stands for, "1.4" read as 1.4.0, or null. */
const numberIn = name => {
  try { return parseNumber(name); } catch { return null; }
};

/** The released points `refs` holds, a label before a `stable/` branch of the same number. */
const releases = ({ labels, branches }) => [
  ...labels.map(name => ({ number: numberIn(name), ref: `refs/tags/${name}` })),
  ...branches.filter(b => b.startsWith("stable/")).map(b => ({ number: numberIn(b.slice("stable/".length)), ref: `refs/heads/${b}` })),
].filter(r => r.number);

/** {from, to, reason}: full ref names. `from` is null with no earlier release; `to` is null when its branch is missing, and `reason` says so. */
export function commitRange(version, refs) {
  const { number, state } = version, patch = typeOf(number) === "patch", all = releases(refs);
  const own = state === "Released" && !patch ? all.find(r => r.number === number) : null;
  const branch = cutFrom(number);
  const to = own?.ref ?? (refs.branches.includes(branch) ? `refs/heads/${branch}` : null);
  if (!to) return { from: null, to, reason: `There is no branch ${branch}, which ${number} is cut from.` };
  const [major, minor] = number.split(".");
  const start = patch
    ? all.find(r => r.number === `${major}.${minor}.0`)
    : all.filter(r => typeOf(r.number) !== "patch" && compareNumbers(r.number, number) < 0).sort((a, b) => compareNumbers(b.number, a.number))[0];
  return { from: start?.ref ?? null, to, reason: null };
}

// `T-042.1:` or `EPIC-042:`, or a comma list of them, where the first decides.
const NAMED = /^(?:T-(\d+)\.\d+|EPIC-(\d+))(?:\s*,\s*(?:T-\d+\.\d+|EPIC-\d+))*:/;

/** {groups: [{epic, name, commits}], other, note}: `commits` come newest first and keep that order. Without a start, only the version's own are kept. */
export function versionCommits(version, epics, commits, hasStart) {
  const mine = new Map(epics.filter(e => e.version === version.id).map(e => [e.id, e.name]));
  const groups = new Map(), other = [];
  for (const commit of commits) {
    const named = NAMED.exec(commit.subject), id = named && `EPIC-${named[1] ?? named[2]}`;
    if (!mine.has(id)) { other.push(commit); continue; }
    if (!groups.has(id)) groups.set(id, { epic: id, name: mine.get(id), commits: [] });
    groups.get(id).commits.push(commit);
  }
  const note = hasStart ? null : `No earlier release to count from: only the commits of ${version.number}'s own epics are shown.`;
  return { groups: [...groups.values()], other: hasStart ? other : [], note };
}

const none = note => ({ groups: [], other: [], note });
const UNREAD = "No commits: the project's folder is not in git, or git cannot be read.";

/** The commits of `version` in `project`'s folder, read through the port `git` (GitLog); with nothing to read, `note` says why. */
export function readCommits(git, version, project, epics) {
  const refs = git?.refs(project);
  if (!refs) return none(UNREAD);
  const range = commitRange(version, refs);
  if (!range.to) return none(range.reason);
  const commits = git.commits(project, range);
  return commits ? versionCommits(version, epics(), commits, Boolean(range.from)) : none(UNREAD);
}

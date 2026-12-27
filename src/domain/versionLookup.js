// Finding a version in a project's list, or refusing. Pure: `versions` is what the versions port's all(project) gives.

import { parseNumber, typeOf, compareNumbers, nextMinor } from "./versionRules.js";

/** A refusal: an error with status 409; `more` adds `ask` and `facts` when there is something to answer. */
export const refuse = (message, more = {}) => Object.assign(new Error(message), { status: 409, ...more });

export function findVersion(versions, number) {
  const n = parseNumber(number), v = versions.find(x => x.number === n);
  if (!v) throw new Error(`No version ${n}`);
  return v;
}

export function unreleased(versions, number) {
  const v = findVersion(versions, number);
  if (v.state === "Released") throw refuse(`${v.number} is Released and no longer changes`);
  return v;
}

/** The number in its three parts, when no version has it. */
export function freeNumber(versions, number) {
  const n = parseNumber(number);
  if (versions.some(v => v.number === n)) throw refuse(`There is already a version ${n}`);
  return n;
}

/** The lowest Planned minor or major above `v`, or null: a patch takes no features. */
export function nextPlanned(versions, v) {
  return versions.filter(x => x.state === "Planned" && typeOf(x.number) !== "patch" && compareNumbers(x.number, v.number) > 0)
    .sort((a, b) => compareNumbers(a.number, b.number))[0] ?? null;
}

/** The first minor above `v` that no version has. */
export function freeMinor(versions, v) {
  let n = nextMinor(v.number);
  while (versions.some(x => x.number === n)) n = nextMinor(n);
  return n;
}

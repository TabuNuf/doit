// GitLog: the port that reads a project's labels, branches and commits with `git` in its folder. It never writes.

import { execFileSync } from "node:child_process";

const TIMEOUT_MS = 10000;
const MAX_BYTES = 64 * 1024 * 1024;

export class GitLog {
  /** {labels, branches} as short names, or null when the folder is not in git or git cannot be read. */
  refs(project) {
    const out = this.#git(project, ["for-each-ref", "--format=%(refname)", "refs/tags", "refs/heads"]);
    if (out === null) return null;
    const names = prefix => out.split("\n").filter(l => l.startsWith(prefix)).map(l => l.slice(prefix.length));
    return { labels: names("refs/tags/"), branches: names("refs/heads/") };
  }

  /** [{hash, subject, date}] newest first, merges left out. `from` and `to` are full ref names; `from` may be null. */
  commits(project, { from, to }) {
    // A full name never reads as an option.
    for (const ref of [from, to]) if (ref !== null && !ref.startsWith("refs/")) throw new Error(`Not a full ref name: ${ref}`);
    const out = this.#git(project, ["log", "--no-merges", "--no-show-signature", "--format=%h%x00%cs%x00%s", "--end-of-options", from ? `${from}..${to}` : to, "--"]);
    if (out === null) return null;
    return out.split("\n").filter(Boolean).map(line => {
      const [hash, date, subject] = line.split("\0");
      return { hash, subject, date };
    });
  }

  #git(project, args) {
    try {
      return execFileSync("git", args, { cwd: project.path, encoding: "utf8", timeout: TIMEOUT_MS, maxBuffer: MAX_BYTES, stdio: ["ignore", "pipe", "ignore"] });
    } catch { return null; }
  }
}

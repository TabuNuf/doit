// The version routes over the Board: GET and POST /api/versions/<project>, then GET .../<number>/commits, PATCH and DELETE .../<number> and
// POST .../<number>/join, leave, state and later. A question or refusal is a 409 with {error, ask, facts}.

export function versionRoutes(board) {
  const one = /^\/api\/versions\/([^/]+)$/, numbered = /^\/api\/versions\/([^/]+)\/([^/]+)$/;
  const post = (action, fn) => ["POST", new RegExp(`^/api/versions/([^/]+)/([^/]+)/${action}$`), (q, b, m) => fn(m[1], m[2], b)];
  return [
    ["GET", one, (q, b, m) => board.listVersions(m[1])],
    ["GET", new RegExp(`${numbered.source.slice(0, -1)}/commits$`), (q, b, m) => board.versionCommits(m[1], m[2])],
    ["POST", one, (q, b, m) => board.addVersion(m[1], b)],
    ["PATCH", numbered, (q, b, m) => board.setVersion(m[1], m[2], b)],
    ["DELETE", numbered, (q, b, m) => { board.removeVersion(m[1], m[2]); return {}; }],
    post("join", (p, n, b) => board.joinVersion(p, n, b.epic, { fix: b.fix, reason: b.reason })),
    post("leave", (p, n, b) => board.leaveVersion(p, n, b.epic)),
    post("state", (p, n, b) => board.setVersionState(p, n, b.to, { join: b.join, wait: b.wait, reason: b.reason })),
    post("later", (p, n, b) => board.laterVersion(p, n, { epic: b.epic, task: b.task })),
  ];
}

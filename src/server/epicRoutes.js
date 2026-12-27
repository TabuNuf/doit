// The epic text routes: GET and PUT /api/epics/<project>/<EPIC-nnn>/text over the Board. The text has no Status, Closed, Archived or checklist line.
// POST /api/epics/<project>/<EPIC-nnn>/status sets Planned or Active through the epic limit: {status, warning}, or a 409 with the refusal.
// POST /api/epics/<project>/<EPIC-nnn>/set takes {state?, deadline?, after?}, or {version, fix?, reason?} alone, and returns {warning}, or a 409 with the refusal or question.

export function epicRoutes(board) {
  const path = /^\/api\/epics\/([^/]+)\/([^/]+)\/text$/;
  return [
    ["POST", /^\/api\/epics\/([^/]+)\/([^/]+)\/status$/, (q, b, m) => board.setEpicStatus(m[1], m[2], b.status)],
    ["POST", /^\/api\/epics\/([^/]+)\/([^/]+)\/set$/, (q, b, m) => {
      const props = {};
      for (const k of ["state", "deadline", "after", "version", "fix", "reason"]) if (b[k] !== undefined) props[k] = b[k];
      return board.setEpicProps(m[1], m[2], props);
    }],
    ["GET", path, (q, b, m) => ({ text: board.epicText(m[1], m[2]) })],
    ["PUT", path, (q, b, m) => {
      if (typeof b.text !== "string") throw new Error("The body needs a text");
      board.setEpicText(m[1], m[2], b.text);
      return { text: board.epicText(m[1], m[2]) };
    }],
  ];
}

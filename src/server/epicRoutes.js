// The epic text routes: GET and PUT /api/epics/<project>/<EPIC-nnn>/text over the Board. The text has no Status, Closed, Archived or checklist line.
// POST /api/epics/<project>/<EPIC-nnn>/status sets Planned or Active through the epic limit: {status, warning}, or a 409 with the refusal.

export function epicRoutes(board) {
  const path = /^\/api\/epics\/([^/]+)\/([^/]+)\/text$/;
  return [
    ["POST", /^\/api\/epics\/([^/]+)\/([^/]+)\/status$/, (q, b, m) => board.setEpicStatus(m[1], m[2], b.status)],
    ["GET", path, (q, b, m) => ({ text: board.epicText(m[1], m[2]) })],
    ["PUT", path, (q, b, m) => {
      if (typeof b.text !== "string") throw new Error("The body needs a text");
      board.setEpicText(m[1], m[2], b.text);
      return { text: board.epicText(m[1], m[2]) };
    }],
  ];
}

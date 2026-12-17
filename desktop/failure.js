// The dialog text when the server fails (EPIC-034, finding 7). Pure.
const HEADLINES = {
  noAnswer: 'The server did not start.',
  stopped: 'The server stopped.',
  noNode: 'Node.js was not found. Install it from https://nodejs.org and try again.',
};
const TAIL_LINES = 15;

// ServerProcess's start kinds as the dialog's: a start that failed or never answered is noAnswer.
export function failureKind(startKind) {
  return startKind === 'node' ? 'noNode' : 'noAnswer';
}

// logTail is the log's text (or its end); the last 15 lines are shown.
export function failureText(kind, logTail, logPath) {
  const headline = HEADLINES[kind] || HEADLINES.noAnswer;
  const lines = String(logTail || '').trimEnd().split('\n').slice(-TAIL_LINES).join('\n');
  return `${headline}\n\n${lines}\n\nFull log: ${logPath}`;
}

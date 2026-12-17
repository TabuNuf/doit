import { test } from 'node:test';
import assert from 'node:assert/strict';
import { failureKind, failureText } from '../desktop/failure.js';

const path = '/Users/x/Library/Application Support/Doit/server.log';

test('no answer in 20 s names the server and ends with the log path', () => {
  const t = failureText('noAnswer', 'line a\nline b\n', path);
  assert.equal(t, `The server did not start.\n\nline a\nline b\n\nFull log: ${path}`);
});

test('a stopped server has its own headline', () => {
  assert.ok(failureText('stopped', 'x', path).startsWith('The server stopped.\n\n'));
});

test('Node missing points to nodejs.org', () => {
  const t = failureText('noNode', 'Node.js was not found.', path);
  assert.ok(t.startsWith('Node.js was not found. Install it from https://nodejs.org and try again.'));
  assert.ok(t.endsWith(`Full log: ${path}`));
});

test('only the last 15 lines of the log are shown', () => {
  const log = Array.from({ length: 40 }, (_, i) => `l${i + 1}`).join('\n');
  const body = failureText('stopped', log, path).split('\n\n')[1].split('\n');
  assert.equal(body.length, 15);
  assert.equal(body[0], 'l26');
  assert.equal(body[14], 'l40');
});

test('an empty log still gives a headline and the path; an unknown kind reads as no answer', () => {
  assert.equal(failureText('noAnswer', '', path), `The server did not start.\n\n\n\nFull log: ${path}`);
  assert.ok(failureText('odd', 'x', path).startsWith('The server did not start.'));
});

test('ServerProcess kinds map to the dialog kinds', () => {
  assert.equal(failureKind('node'), 'noNode');
  assert.equal(failureKind('timeout'), 'noAnswer');
  assert.equal(failureKind('start'), 'noAnswer');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isBoardUrl, isExternalUrl } from '../desktop/links.js';
import { menuTemplate } from '../desktop/menu.js';

test('only the board on its port stays in the window', () => {
  assert.equal(isBoardUrl('http://localhost:4317/', 4317), true);
  assert.equal(isBoardUrl('http://127.0.0.1:4317/#/board', 4317), true);
  assert.equal(isBoardUrl('http://localhost:4318/', 4317), false);
  assert.equal(isBoardUrl('https://localhost:4317/', 4317), false);
  assert.equal(isBoardUrl('http://example.com:4317/', 4317), false);
  assert.equal(isBoardUrl('http://localhost:4317.evil.com/', 4317), false);
  assert.equal(isBoardUrl('not a url', 4317), false);
});

test('http, https and mailto go out; other schemes do not', () => {
  assert.equal(isExternalUrl('https://store.steampowered.com/app/1'), true);
  assert.equal(isExternalUrl('http://youtube.com/watch?v=1'), true);
  assert.equal(isExternalUrl('mailto:a@b.dk'), true);
  assert.equal(isExternalUrl('file:///etc/passwd'), false);
  assert.equal(isExternalUrl('javascript:alert(1)'), false);
  assert.equal(isExternalUrl('nonsense'), false);
});

test('the menu template has the Edit roles', () => {
  const t = menuTemplate();
  const edit = t.find((m) => m.label === 'Edit');
  assert.deepEqual(edit.submenu.map((i) => i.role), ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll']);
  const view = t.find((m) => m.label === 'View');
  assert.ok(view.submenu.some((i) => i.role === 'togglefullscreen'));
  assert.ok(t.some((m) => m.role === 'appMenu') && t.some((m) => m.role === 'windowMenu'));
});

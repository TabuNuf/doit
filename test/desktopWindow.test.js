import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardWindowOptions } from '../desktop/window.js';

test('board window options are sandboxed and sized', () => {
  const o = boardWindowOptions();
  assert.equal(o.title, 'Doit');
  assert.equal(o.width, 1280);
  assert.equal(o.height, 820);
  assert.equal(o.webPreferences.contextIsolation, true);
  assert.equal(o.webPreferences.nodeIntegration, false);
  assert.equal(o.webPreferences.sandbox, true);
  assert.equal(o.webPreferences.preload, undefined);
  assert.equal(o.webPreferences.plugins, true);
});

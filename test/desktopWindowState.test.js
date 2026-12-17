import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WindowState, fitToScreens } from '../desktop/windowState.js';

const screen = { workArea: { x: 0, y: 0, width: 1440, height: 900 } };
const defaults = { width: 1280, height: 820 };

function make(files, timers) {
  return new WindowState({
    read: () => { if (files.text === undefined) throw new Error('ENOENT'); return files.text; },
    write: (t) => { files.text = t; },
    defaults,
    timers,
  });
}

test('saved bounds are read back', () => {
  const files = {};
  const s = make(files);
  s.save({ x: 100, y: 50, width: 900, height: 700, maximized: true });
  assert.deepEqual(make(files).load([screen]), { x: 100, y: 50, width: 900, height: 700, maximized: true });
});

test('a missing, broken or nonsense window.json gives the default', () => {
  const want = { width: 1280, height: 820, maximized: false };
  assert.deepEqual(make({}).load([screen]), want);
  assert.deepEqual(make({ text: '{nope' }).load([screen]), want);
  assert.deepEqual(make({ text: '{"width":"a","height":5}' }).load([screen]), want);
  assert.deepEqual(make({ text: 'null' }).load([screen]), want);
});

test('bounds off every screen move to the first one, no larger than it', () => {
  const off = fitToScreens({ x: 5000, y: 4000, width: 800, height: 600 }, [screen]);
  assert.deepEqual(off, { x: 320, y: 150, width: 800, height: 600 });
  const big = fitToScreens({ x: -9000, y: 0, width: 3000, height: 2000 }, [screen]);
  assert.deepEqual(big, { x: 0, y: 0, width: 1440, height: 900 });
});

test('bounds on any screen, or by 100x100 px, stay put', () => {
  const second = { workArea: { x: 1440, y: 0, width: 1920, height: 1080 } };
  const b = { x: 2000, y: 100, width: 800, height: 600 };
  assert.equal(fitToScreens(b, [screen, second]), b);
  const edge = { x: 1340, y: 800, width: 800, height: 600 };
  assert.equal(fitToScreens(edge, [screen]), edge);
  const sliver = { x: 1400, y: 0, width: 800, height: 600 };
  assert.notDeepEqual(fitToScreens(sliver, [screen]), sliver);
});

test('a saved window without a place keeps only its size', () => {
  const files = { text: '{"width":900,"height":700}' };
  assert.deepEqual(make(files).load([screen]), { width: 900, height: 700, maximized: false });
});

test('saveSoon waits 500 ms and writes the last state once; saveNow cancels it', () => {
  const files = {};
  const calls = [];
  const timers = {
    set: (fn, ms) => { calls.push({ fn, ms, live: true }); return calls.length - 1; },
    clear: (id) => { calls[id].live = false; },
  };
  const s = make(files, timers);
  let n = 0;
  s.saveSoon(() => ({ x: 1, y: 1, width: 300, height: 300, maximized: false, n: ++n }));
  s.saveSoon(() => ({ x: 2, y: 2, width: 400, height: 400, maximized: false }));
  assert.equal(calls[0].live, false);
  assert.equal(calls[1].ms, 500);
  assert.equal(files.text, undefined);
  calls[1].fn();
  assert.equal(JSON.parse(files.text).x, 2);
  s.saveSoon(() => ({ x: 3, y: 3, width: 300, height: 300 }));
  s.saveNow({ x: 4, y: 4, width: 300, height: 300 });
  assert.equal(calls[2].live, false);
  assert.equal(JSON.parse(files.text).x, 4);
});

test('with the primary display listed second, a lost window centres on the primary', () => {
  const other = { workArea: { x: 1440, y: 0, width: 1920, height: 1080 } };
  const lost = { x: 9000, y: 9000, width: 800, height: 600 };
  assert.deepEqual(fitToScreens(lost, [other, screen], screen), { x: 320, y: 150, width: 800, height: 600 });
  const files = { text: JSON.stringify({ ...lost, maximized: false }) };
  assert.deepEqual(make(files).load([other, screen], screen), { x: 320, y: 150, width: 800, height: 600, maximized: false });
  assert.equal(fitToScreens(lost, [other, screen]).x, 1440 + 560);
});

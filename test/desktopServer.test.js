import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ServerProcess } from '../desktop/serverProcess.js';

// Fake world: scripted exit codes per script, a set of live pids, a log of calls.
function world({ check = [0], start = { code: 0, stdout: '4242\n' }, listener = [] } = {}) {
  const w = { calls: [], kills: [], live: new Set(), checks: [...check], listener: [...listener], slept: 0 };
  w.ports = {
    async run(script) {
      w.calls.push(script);
      if (script === 'check-server.sh') {
        return { code: w.checks.length > 1 ? w.checks.shift() : w.checks[0], stdout: '' };
      }
      if (script === 'start-server.sh') {
        if (start.code === 0) w.live.add(Number(start.stdout));
        return start;
      }
      return { code: 0, stdout: '' };
    },
    async listenerPid() { return w.listener.length ? w.listener.shift() : null; },
    alive: (pid) => w.live.has(pid),
    kill(pid, sig) { w.kills.push([pid, sig]); if (sig === 'SIGKILL' || !w.stubborn) w.live.delete(pid); },
    async sleep(ms) { w.slept += ms; },
  };
  return w;
}

test('a current server is used and kept at quit', async () => {
  const w = world({ check: [0] });
  const s = new ServerProcess(w.ports);
  assert.deepEqual(await s.start(), { ok: true, owned: false });
  await s.stop();
  assert.deepEqual(w.calls, ['check-server.sh']);
  assert.deepEqual(w.kills, []);
});

test('a stale server is replaced, then stopped at quit', async () => {
  const w = world({ check: [3, 1, 0] });
  const s = new ServerProcess(w.ports);
  assert.deepEqual(await s.start(), { ok: true, owned: true });
  assert.deepEqual(w.calls.slice(0, 3), ['check-server.sh', 'stop-server.sh', 'start-server.sh']);
  await s.stop();
  assert.deepEqual(w.kills, [[4242, 'SIGTERM']]);
});

test('none running: started, waited for, stopped at quit', async () => {
  const w = world({ check: [1, 1, 0] });
  const s = new ServerProcess(w.ports);
  assert.equal((await s.start()).owned, true);
  assert.ok(!w.calls.includes('stop-server.sh'));
  assert.equal(w.slept, 250);
  await s.stop();
  assert.deepEqual(w.kills, [[4242, 'SIGTERM']]);
});

test('a server that never answers fails after 20 s and is stopped', async () => {
  const w = world({ check: [1] });
  const s = new ServerProcess(w.ports);
  assert.deepEqual(await s.start(), { ok: false, kind: 'timeout' });
  assert.ok(w.slept >= 20000);
  assert.deepEqual(w.kills, [[4242, 'SIGTERM']]);
});

test('Node missing is reported', async () => {
  const w = world({ check: [1], start: { code: 2, stdout: '' } });
  assert.deepEqual(await new ServerProcess(w.ports).start(), { ok: false, kind: 'node' });
});

test('a server restarted after a commit is adopted and stopped at quit', async () => {
  const w = world({ check: [1, 0], listener: [null, null, 5555] });
  const s = new ServerProcess(w.ports);
  await s.start();
  assert.equal(await s.tick(), 'ok');
  w.live.delete(4242);
  w.live.add(5555);
  assert.equal(await s.tick(), 'adopted');
  assert.equal(s.pid, 5555);
  await s.stop();
  assert.deepEqual(w.kills, [[5555, 'SIGTERM']]);
});

test('no replacement within 10 s reports stopped', async () => {
  const w = world({ check: [1, 0] });
  const s = new ServerProcess(w.ports);
  await s.start();
  w.live.delete(4242);
  assert.equal(await s.tick(), 'stopped');
  assert.ok(w.slept >= 10000);
});

test('a server that ignores SIGTERM gets SIGKILL; an unowned one is never touched', async () => {
  const w = world({ check: [1, 0] });
  w.stubborn = true;
  const s = new ServerProcess(w.ports);
  await s.start();
  await s.stop();
  assert.deepEqual(w.kills, [[4242, 'SIGTERM'], [4242, 'SIGKILL']]);
  const u = world({ check: [0] });
  const t = new ServerProcess(u.ports);
  await t.start();
  assert.equal(await t.tick(), 'idle');
  await t.stop();
  assert.deepEqual(u.kills, []);
});

test('a used server that stops is reported, and one replaced within 10 s is adopted and kept at quit', async () => {
  const w = world({ check: [0], listener: [4000] });
  w.live.add(4000);
  const s = new ServerProcess(w.ports);
  assert.deepEqual(await s.start(), { ok: true, owned: false });
  assert.equal(s.pid, 4000);
  assert.equal(await s.tick(), 'ok');
  w.live.delete(4000);
  assert.equal(await s.tick(), 'stopped');
  const x = world({ check: [0], listener: [4000, null, 6000] });
  x.live.add(4000);
  const t = new ServerProcess(x.ports);
  await t.start();
  x.live.delete(4000);
  x.live.add(6000);
  assert.equal(await t.tick(), 'adopted');
  await t.stop();
  assert.deepEqual(x.kills, []);
});

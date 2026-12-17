// The server's life seen from the app, first written for the AppleScript applet it replaced.
// Ports are injected: run(script) -> { code, stdout }, listenerPid(), alive(pid),
// kill(pid, signal), sleep(ms). Tests pass fakes; main.js passes the real ones.
const POLL_MS = 250;
const START_WAIT_MS = 20000;
const ADOPT_WAIT_MS = 10000;
const TERM_WAIT_MS = 5000;

export class ServerProcess {
  #p;
  #pid = null;
  #owned = false; // a started or replaced server is stopped at quit; a used one only watched

  constructor(ports) {
    this.#p = ports;
  }

  get pid() {
    return this.#pid;
  }

  // Resolves { ok: true, owned } or { ok: false, kind: 'node' | 'start' | 'timeout' }.
  async start() {
    const check = (await this.#p.run('check-server.sh')).code;
    if (check === 0) {
      this.#pid = (await this.#p.listenerPid()) ?? null;
      this.#owned = false;
      return { ok: true, owned: false };
    }
    if (check === 3) await this.#p.run('stop-server.sh');
    const started = await this.#p.run('start-server.sh');
    if (started.code === 2) return { ok: false, kind: 'node' };
    const pid = Number.parseInt(String(started.stdout).trim(), 10);
    if (started.code !== 0 || !Number.isInteger(pid)) return { ok: false, kind: 'start' };
    this.#pid = pid;
    this.#owned = true;
    for (let waited = 0; waited < START_WAIT_MS; waited += POLL_MS) {
      if ((await this.#p.run('check-server.sh')).code === 0) return { ok: true, owned: true };
      if (!this.#p.alive(pid)) break;
      await this.#p.sleep(POLL_MS);
    }
    await this.stop();
    return { ok: false, kind: 'timeout' };
  }

  // Called every 5 s. Resolves 'idle', 'ok', 'adopted' or 'stopped'.
  async tick() {
    if (this.#pid === null) return 'idle';
    if (this.#p.alive(this.#pid)) return 'ok';
    this.#pid = null;
    for (let waited = 0; waited < ADOPT_WAIT_MS; waited += POLL_MS) {
      const pid = await this.#p.listenerPid();
      if (pid) {
        this.#pid = pid;
        return 'adopted';
      }
      await this.#p.sleep(POLL_MS);
    }
    this.#owned = false;
    return 'stopped';
  }

  // At quit: only a server this app owns is stopped.
  async stop() {
    const pid = this.#pid;
    if (pid === null || !this.#owned) return;
    this.#p.kill(pid, 'SIGTERM');
    for (let waited = 0; waited < TERM_WAIT_MS && this.#p.alive(pid); waited += POLL_MS) {
      await this.#p.sleep(POLL_MS);
    }
    if (this.#p.alive(pid)) this.#p.kill(pid, 'SIGKILL');
    this.#pid = null;
    this.#owned = false;
  }
}

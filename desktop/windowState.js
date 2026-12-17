// The window's size and place, kept in window.json in the data folder (EPIC-034, finding 6).
const MIN_OVERLAP = 100;
const SAVE_DELAY_MS = 500;

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const overlap = (aStart, aLen, bStart, bLen) =>
  Math.min(aStart + aLen, bStart + bLen) - Math.max(aStart, bStart);

// Bounds that no display shows (at least 100x100 px) are centred on the primary display, else the first.
// Bounds without a place are left to the system. Pure.
export function fitToScreens(bounds, displays, primary = null) {
  if (!isNum(bounds.x) || !isNum(bounds.y) || !displays.length) return bounds;
  const seen = displays.some(({ workArea: w }) =>
    overlap(bounds.x, bounds.width, w.x, w.width) >= MIN_OVERLAP &&
    overlap(bounds.y, bounds.height, w.y, w.height) >= MIN_OVERLAP);
  if (seen) return bounds;
  const w = (primary ?? displays[0]).workArea;
  const width = Math.min(bounds.width, w.width);
  const height = Math.min(bounds.height, w.height);
  return {
    ...bounds,
    width,
    height,
    x: w.x + Math.round((w.width - width) / 2),
    y: w.y + Math.round((w.height - height) / 2),
  };
}

// Over ports: read() -> text (throws when there is no file), write(text),
// and timers { set, clear } for the debounce (the real ones by default).
export class WindowState {
  #p;
  #defaults;
  #timer = null;

  constructor({ read, write, defaults, timers }) {
    this.#p = { read, write, timers: timers || { set: setTimeout, clear: clearTimeout } };
    this.#defaults = defaults;
  }

  // { x, y, width, height, maximized }; the defaults for a missing or broken file.
  load(displays, primary = null) {
    const fallback = { ...this.#defaults, maximized: false };
    let saved;
    try {
      saved = JSON.parse(this.#p.read());
    } catch {
      return fallback;
    }
    if (!saved || !isNum(saved.width) || !isNum(saved.height) || saved.width < 200 || saved.height < 200) {
      return fallback;
    }
    const bounds = { width: saved.width, height: saved.height };
    if (isNum(saved.x) && isNum(saved.y)) Object.assign(bounds, { x: saved.x, y: saved.y });
    return { ...fitToScreens(bounds, displays, primary), maximized: saved.maximized === true };
  }

  save(state) {
    const { x, y, width, height, maximized } = state;
    try {
      this.#p.write(JSON.stringify({ x, y, width, height, maximized: maximized === true }, null, 2));
    } catch { /* a window that cannot remember is still a window */ }
  }

  // Debounced: getState() is read when the timer fires.
  saveSoon(getState) {
    if (this.#timer !== null) this.#p.timers.clear(this.#timer);
    this.#timer = this.#p.timers.set(() => {
      this.#timer = null;
      this.save(getState());
    }, SAVE_DELAY_MS);
  }

  // On close: the pending save is replaced by this one.
  saveNow(state) {
    if (this.#timer !== null) this.#p.timers.clear(this.#timer);
    this.#timer = null;
    this.save(state);
  }
}

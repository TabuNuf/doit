// Splits argv into positional words and --flags. A flag takes the next word unless it is a switch.

const SWITCHES = ["json", "due", "remove", "no-about", "no-facts", "no-types", "relevant", "irrelevant", "parked", "hidden", "unresearched", "all", "now-relevant", "replace", "fix"];

export function parse(argv) {
  const pos = [], flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      if (SWITCHES.includes(key)) flags[key] = true;
      else flags[key] = argv[++i];
    } else pos.push(a);
  }
  return { pos, flags };
}

/** Reads key=value words into {key: value}; the keys in `repeat` collect an array, any other repeat is refused. */
export function keyValues(words, repeat = []) {
  const out = {};
  for (const kv of words) {
    const i = kv.indexOf("=");
    if (i < 1) throw new Error(`Expected key=value, got: ${kv}`);
    const key = kv.slice(0, i), value = kv.slice(i + 1);
    if (repeat.includes(key)) (out[key] ??= []).push(value);
    else if (key in out) throw new Error(`Key "${key}" is given twice; nothing was written. Only ${repeat.map(k => k + "=").join(" and ")} may repeat`);
    else out[key] = value;
  }
  return out;
}

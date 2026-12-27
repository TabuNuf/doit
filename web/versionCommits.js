// The version page's Commits block: fetched when the page opens, kept per version so a redraw shows it at once.

import { S, esc, api, redraw, fmtDate } from "./state.js";
import { versionUrl } from "./versionList.js";

// "project/number" -> {data, error, loading, other}; `other` is the unfolded Not in this version.
const kept = new Map();

const onPage = key => globalThis.document?.querySelector?.(`[data-commits="${key}"]`);

const row = c => `<div class="v-log"><span class="mono muted">${esc(c.hash)}</span><span>${esc(c.subject)}</span><span class="mono muted">${esc(fmtDate(c.date))}</span></div>`;

function other(key, entry) {
  const list = entry.data.other;
  if (!list.length) return "";
  const open = Boolean(entry.other);
  return `<button class="sub-h fold" data-v-other="${esc(key)}" aria-expanded="${open}">${open ? "▾" : "▸"} Not in this version<span class="c">${list.length}</span></button>`
    + `<div class="sec-body"${open ? "" : " hidden"}>${list.map(row).join("")}</div>`;
}

function content(key, entry) {
  if (entry.error) return `<div class="muted">${esc(entry.error)}</div>`;
  if (!entry.data) return `<div class="muted">Reading git…</div>`;
  const { groups, other: rest, note } = entry.data;
  const epics = groups.map(g => `<h3><span class="mono muted">${esc(g.epic)}</span> ${esc(g.name)} <span class="mono muted">${g.commits.length}</span></h3>${g.commits.map(row).join("")}`).join("");
  const empty = !note && !groups.length && !rest.length;
  return `${note ? `<div class="muted">${esc(note)}</div>` : ""}${epics}${other(key, entry)}${empty ? `<div class="muted">No commits yet.</div>` : ""}`;
}

const block = key => `<div class="ep-sec v-commits" data-commits="${esc(key)}"><h2>Commits</h2>${content(key, kept.get(key))}</div>`;

async function read(project, number, key) {
  const entry = kept.get(key) ?? {};
  kept.set(key, entry);
  if (entry.loading) return;
  entry.loading = true;
  try { Object.assign(entry, { data: await api("GET", `${versionUrl(project, number)}/commits`), error: null }); }
  catch (e) { entry.error = e.message; }
  entry.loading = false;
  // Only this block is replaced, so what is being typed stays; a version no longer shown has none.
  const el = onPage(key);
  if (el) el.outerHTML = block(key);
}

/** The block for one version. A redraw finds it on the page already; a page opened anew reads git again. */
export function commitsBlock(project, number) {
  const key = `${project}/${number}`;
  if (!onPage(key)) read(project, number, key);
  return block(key);
}

/** Folds and unfolds Not in this version. */
export function commitsClick(d) {
  const entry = d.vOther && kept.get(d.vOther);
  if (!entry) return false;
  entry.other = !entry.other;
  redraw();
  return true;
}

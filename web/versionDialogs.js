// The dialog frame, drawn in #dialog over a scrim, with fix or new feature and the warning; the state dialogs add theirs.
// `attempt` sends a write that may be asked about; an answer sends the same request again with it.
// The dialog redraws only when its words change, so what is typed in it stays.

import { S, $, esc, api, load, toast, redraw } from "./state.js";
import { versionUrl } from "./versionList.js";

let drawn = "", sending = false;

const root = () => globalThis.document ? $("#dialog") : null;

/** A selector that finds the control again after a redraw, or null. */
function selectorOf(el) {
  if (!el?.getAttributeNames) return null;
  if (el.id) return `#${el.id}`;
  return el.getAttributeNames().filter(n => n.startsWith("data-")).map(n => `[${n}="${el.getAttribute(n)}"]`).join("") || null;
}

const focusOn = selector => { if (selector) globalThis.document?.querySelector(selector)?.focus(); };

export function openDialog(d) {
  d.opener = S.dialog?.opener ?? d.opener ?? selectorOf(globalThis.document?.activeElement);
  d.reason = "";
  S.dialog = d;
  drawDialog();
}

/** Closes it; `revert` redraws the page so a control shows the stored value again. */
export function closeDialog(revert = false) {
  const opener = S.dialog?.opener;
  S.dialog = null;
  drawDialog();
  if (revert) redraw();
  focusOn(opener);
}

/** Sends `{method, path, body, project, what}`; `what` is `{epic}` or `{task}`. `done(result, later)` runs before the reload;
 *  `revert` says a control shows a value that must go back when nothing is written. */
export async function attempt(request) {
  if (sending) return;
  sending = true;
  request.opener ??= selectorOf(globalThis.document?.activeElement);
  const { method, path, body, what, opener } = request;
  try {
    const result = await api(method, path, body);
    closeDialog();
    await request.done?.(result, false);
    await load();
    focusOn(opener);
    if (result?.warning) toast(result.warning);
    else if (result?.planned) toast(`${what.epic} is back to Planned: it is in no version that runs.`);
  } catch (e) {
    if (e.ask === "fix-or-feature") openDialog({ step: "question", request, facts: e.facts, opener });
    else { closeDialog(request.revert); toast(e.message); }
  } finally { sending = false; }
}

/** The refused idea goes into the next version instead. */
async function later({ request, facts }) {
  if (sending) return;
  sending = true;
  try {
    const result = await api("POST", `${versionUrl(request.project, facts.number)}/later`, request.what);
    closeDialog();
    await request.done?.(result, true);
    await load();
    focusOn(request.opener);
    toast(`Put in ${result.number}`);
  } catch (e) { closeDialog(request.revert); toast(e.message); }
  finally { sending = false; }
}

const answerWith = (d, more) => attempt({ ...d.request, body: { ...d.request.body, ...more } });
const step = name => openDialog({ ...S.dialog, step: name });

/** What each dialog button does, by its data-dlg name. */
const ACTS = {
  cancel: d => closeDialog(d.request?.revert),
  fix: d => answerWith(d, { fix: true }),
  feature: () => step("warn"),
  back: () => step("question"),
  later,
  anyway: d => d.reason.trim() ? answerWith(d, { reason: d.reason.trim() }) : undefined,
};

export const dialogAct = (name, data = {}) => S.dialog ? ACTS[name]?.(S.dialog, data) : undefined;

const eyebrow = ({ request, facts }) => request.what.task ? `A new task in ${facts.ref} · ${facts.number}` : `${facts.ref} joins ${facts.number}`;

function question(d) {
  const { number, question: asked } = d.facts;
  const answer = (name, title, line) => `<button class="dlg-answer" data-dlg="${name}"><b>${title}</b><span>${line}</span></button>`;
  return `<h1 id="dlg-title">Is this a fix or a new feature?</h1><p>${esc(asked.replace(/^Is this a fix or a new feature\? /, ""))}</p>
    <div class="dlg-answers">${answer("fix", "A fix", `Something already in ${esc(number)} is broken, confusing or unbalanced.`)}${answer("feature", "A new feature", `Players get something ${esc(number)} does not have today.`)}</div>
    <div class="dlg-acts"><button class="v-quiet" data-dlg="cancel">Cancel</button></div>`;
}

/** A reason field with the button that needs it. */
export const reasonRow = (label, name, button, hint = "") => `<label for="dlg-why">${label}</label>
  <div class="dlg-why"><input id="dlg-why" autocomplete="off"><button class="dlg-danger" data-dlg="${name}" data-needs-reason disabled>${button}</button></div>${hint}`;

function warn(d) {
  const { number, next, title, text } = d.facts;
  const paragraphs = text.split(/(?<=players get (?:it|any of it)\.) /).map(p => `<p>${esc(p)}</p>`).join("");
  return `<h1 id="dlg-title" class="dlg-warn">${esc(title)}</h1>${paragraphs}
    <div class="dlg-acts"><button class="v-next" data-dlg="later">Put it in ${esc(next)}</button><button data-dlg="cancel">Cancel</button><button data-dlg="back">Back to the question</button></div>
    <hr>${reasonRow(`Why does it have to be in ${esc(number)}?`, "anyway", "Add it anyway", `<p class="muted" data-hint>Add it anyway needs a reason.</p>`)}`;
}

const STEPS = { question: d => [eyebrow(d), question(d)], warn: d => [eyebrow(d), warn(d)] };

/** More dialogs in the same frame: each step gives `[eyebrow, body]`, each act gets the dialog and its button's data. */
export function addDialogs(steps, acts) {
  Object.assign(STEPS, steps);
  Object.assign(ACTS, acts);
}

export function dialogHtml(d) {
  const [eye, body] = STEPS[d.step](d);
  return `<div class="dlg-scrim"><div class="dlg" role="dialog" aria-modal="true" aria-labelledby="dlg-title"><p class="mono dlg-eye">${esc(eye)}</p>${body}</div></div>`;
}

/** The reason's buttons and hint follow what is typed. */
function syncReason(el) {
  const written = Boolean(S.dialog.reason.trim());
  el.querySelectorAll("[data-needs-reason]").forEach(b => { b.disabled = !written; });
  const hint = el.querySelector("[data-hint]");
  if (hint) hint.textContent = written ? "The reason is kept in the version's log." : "Add it anyway needs a reason.";
}

/** A new step takes focus on its first button; a redraw of the same step keeps the focused one. */
export function drawDialog() {
  const el = root(), d = S.dialog;
  if (!el) return;
  const html = d ? dialogHtml(d) : "";
  if (html === drawn) return;
  const held = selectorOf(document.activeElement), sameStep = el.dataset.step === d?.step;
  const scrolled = sameStep ? el.querySelector(".dlg")?.scrollTop : 0;
  drawn = html;
  el.innerHTML = html;
  el.dataset.step = d?.step ?? "";
  if (!d) return;
  if (scrolled) el.querySelector(".dlg").scrollTop = scrolled;
  const why = el.querySelector("#dlg-why");
  if (why) { why.value = d.reason; syncReason(el); }
  const again = sameStep && held ? el.querySelector(held) : null;
  (again ?? el.querySelector("button:not([disabled])"))?.focus();
}

/** While a dialog is open every click is its own. */
export function dialogClick(target) {
  if (!S.dialog) return false;
  const b = target.closest("[data-dlg]");
  if (b && !b.disabled) dialogAct(b.dataset.dlg, b.dataset);
  return true;
}

export function dialogInput(ev) {
  if (!S.dialog || ev.target.id !== "dlg-why") return false;
  S.dialog.reason = ev.target.value;
  if (root()) syncReason(root());
  return true;
}

/** Escape cancels, Tab stays inside, Enter in the reason presses its button; no other shortcut runs behind the dialog. */
export function dialogKey(ev) {
  if (!S.dialog) return false;
  if (ev.key === "Escape") { ev.preventDefault(); dialogAct("cancel"); }
  else if (ev.key === "Enter" && ev.target.id === "dlg-why") { ev.preventDefault(); root()?.querySelector("[data-needs-reason]:not([disabled])")?.click(); }
  else if (ev.key === "Tab") {
    const items = [...root().querySelectorAll("button:not([disabled]), input")];
    const at = items.indexOf(document.activeElement);
    ev.preventDefault();
    items[(at + (ev.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
  }
  return true;
}

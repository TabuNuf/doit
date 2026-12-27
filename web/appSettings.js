// App settings: the gear at the right end of the top bar and its panel. Holds the Appearance choice, kept in this browser.

const KEY = "doit.theme";
const $ = s => document.querySelector(s);

/** The stored choice; anything but light or dark follows the system. */
const theme = () => document.documentElement.dataset.theme || "system";

function setTheme(value) {
  const root = document.documentElement;
  if (value === "system") delete root.dataset.theme; else root.dataset.theme = value;
  try { if (value === "system") localStorage.removeItem(KEY); else localStorage.setItem(KEY, value); } catch { /* storage off */ }
}

function show(open) {
  $("#appset-panel").hidden = !open;
  $("#appset-open").setAttribute("aria-expanded", String(open));
  for (const b of document.querySelectorAll("[data-theme-pick]")) b.setAttribute("aria-pressed", String(b.dataset.themePick === theme()));
}

const isOpen = () => $("#appset-panel")?.hidden === false;

/** Handles a click on the gear or in its panel; true when it was one. A click elsewhere closes the panel and goes on. */
export function appSettingsClick(target) {
  if (!target.closest(".appset")) { if (isOpen()) show(false); return false; }
  const pick = target.closest("[data-theme-pick]");
  if (pick) { setTheme(pick.dataset.themePick); show(true); }
  else if (target.closest("#appset-open")) show(!isOpen());
  return true;
}

/** Escape closes the panel and puts the focus back on the gear; true when it was open. */
export function appSettingsKey(ev) {
  if (ev.key !== "Escape" || !isOpen()) return false;
  show(false);
  $("#appset-open").focus();
  return true;
}

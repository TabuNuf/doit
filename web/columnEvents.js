// Opens and closes the column dropdown and applies a ticked box; one listener set for every list with a picker.
// It imports no list: each list registers its columns with the picker (registerColumns), and a list it does not know is left alone.

import { S, redraw } from "./state.js";
import { toggleColumn, columnsOf } from "./columnPicker.js";

/** Adds the listeners to `doc` (the page's document; a test passes a fake), redrawing through `draw`. */
export function columnEvents(doc, draw = redraw) {
  const setMenu = list => { if (S.colMenu === list) return; S.colMenu = list; draw(); };

  doc.addEventListener("contextmenu", ev => {
    const head = ev.target.closest?.("[data-col-head]");
    if (!head || !columnsOf(head.dataset.colHead)) return;
    ev.preventDefault();
    S.colMenu = head.dataset.colHead;
    draw();
  });

  doc.addEventListener("click", ev => {
    const btn = ev.target.closest?.("[data-col-menu]");
    if (btn) { S.colMenu = S.colMenu === btn.dataset.colMenu ? "" : btn.dataset.colMenu; return draw(); }
    if (S.colMenu && !ev.target.closest?.(".col-menu")) setMenu("");
  });

  doc.addEventListener("keydown", ev => { if (ev.key === "Escape") setMenu(""); });

  doc.addEventListener("change", ev => {
    const list = ev.target.dataset?.colToggle, columns = list && columnsOf(list);
    if (!columns) return;
    toggleColumn(list, columns, ev.target.dataset.col);
    draw();
  });
}

if (globalThis.document) columnEvents(globalThis.document);

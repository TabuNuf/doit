// What the Contacts and Games lists share: the header click, the sorted order and the arrow-key step. Pure.

/** The sort after a click on a header: a new column starts in its own direction (`firstDown` names those that start descending), the same column reverses. */
export function clickSort(sort, column, firstDown) {
  if (sort && sort.key === column) return { key: column, dir: sort.dir === "asc" ? "desc" : "asc" };
  return { key: column, dir: firstDown.has(column) ? "desc" : "asc" };
}

/** `list` sorted by the column `sort` names, ties by `tie`; `emptyLast` puts null, undefined and "" after every value in either direction. */
export function orderBy(list, sort, keys, tie, emptyLast = false) {
  const f = keys[sort.key], s = sort.dir === "asc" ? 1 : -1;
  const empty = v => emptyLast && (v === null || v === undefined || v === "");
  return [...list].sort((a, b) => {
    const x = f(a), y = f(b);
    if (empty(x) !== empty(y)) return empty(x) ? 1 : -1;
    return (empty(x) ? 0 : s * (x < y ? -1 : x > y ? 1 : 0)) || tie(a, b);
  });
}

/** The id above or below `sel` in `ids` (`key` ArrowUp or ArrowDown); the first when none is selected, the same at either end. Ids compare as strings. */
export function nextRow(ids, sel, key) {
  if (!ids.length) return null;
  const i = ids.findIndex(id => String(id) === String(sel));
  if (i < 0) return ids[0];
  return ids[Math.max(0, Math.min(ids.length - 1, i + (key === "ArrowDown" ? 1 : -1)))];
}

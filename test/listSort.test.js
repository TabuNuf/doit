import test from "node:test";
import assert from "node:assert/strict";
import { clickSort, orderBy, nextRow } from "../web/listSort.js";

test("arrow keys move the selection, the first when none, the same at either end", () => {
  assert.equal(nextRow([5, 6, 7], 5, "ArrowDown"), 6);
  assert.equal(nextRow([5, 6, 7], 6, "ArrowUp"), 5);
  assert.equal(nextRow([5, 6, 7], 5, "ArrowUp"), 5);
  assert.equal(nextRow([5, 6, 7], 7, "ArrowDown"), 7);
  assert.equal(nextRow([5, 6, 7], null, "ArrowDown"), 5);
  assert.equal(nextRow([], 1, "ArrowDown"), null);
  const keys = ["a", "b", "c"];
  assert.equal(nextRow(keys, null, "ArrowDown"), "a");
  assert.equal(nextRow(keys, "a", "ArrowDown"), "b");
  assert.equal(nextRow(keys, "c", "ArrowDown"), "c");
  assert.equal(nextRow(keys, "a", "ArrowUp"), "a");
  assert.equal(nextRow([], null, "ArrowDown"), null);
  assert.equal(nextRow([5, 6, 7], "6", "ArrowDown"), 7, "ids compare as strings");
});

test("a header click starts in the column's own direction, the same column reverses", () => {
  const down = new Set(["n"]);
  assert.deepEqual(clickSort(null, "n", down), { key: "n", dir: "desc" });
  assert.deepEqual(clickSort(null, "t", down), { key: "t", dir: "asc" });
  assert.deepEqual(clickSort({ key: "n", dir: "desc" }, "n", down), { key: "n", dir: "asc" });
  assert.deepEqual(clickSort({ key: "n", dir: "asc" }, "t", down), { key: "t", dir: "asc" });
});

test("orderBy sorts by the key, ties by the tie, and keeps empty values last only when asked", () => {
  const list = [{ t: "b", n: 2 }, { t: "a", n: null }, { t: "c", n: 2 }, { t: "d", n: 1 }];
  const keys = { n: x => x.n }, tie = (a, b) => a.t.localeCompare(b.t);
  const ids = o => o.map(x => x.t).join("");
  assert.equal(ids(orderBy(list, { key: "n", dir: "asc" }, keys, tie, true)), "dbca");
  assert.equal(ids(orderBy(list, { key: "n", dir: "desc" }, keys, tie, true)), "bcda");
  assert.equal(ids(orderBy(list, { key: "n", dir: "asc" }, keys, tie)), "adbc", "without emptyLast a null sorts as the lowest value");
  assert.deepEqual(list.map(x => x.t), ["b", "a", "c", "d"], "the list is not changed");
});

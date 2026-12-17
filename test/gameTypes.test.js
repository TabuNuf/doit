import test from "node:test";
import assert from "node:assert/strict";
import { parseGameTypes, checkTypes, typeWeight } from "../src/domain/gameTypes.js";
import { ContactError } from "../src/domain/contacts.js";

const LIST = parseGameTypes("# Types\n\nIntro text.\n- City Builder: colony sim, factory builder\n- colony sim: city builder, tower defense\n- tower defense: colony sim\n- factory builder: city builder\n");

test("parseGameTypes reads bullet lines in lower case", () => {
  assert.deepEqual(LIST[0], { type: "city builder", neighbours: ["colony sim", "factory builder"] });
  assert.equal(LIST.length, 4);
  assert.deepEqual(parseGameTypes(""), []);
});

test("checkTypes takes one or two known types, as list or comma string", () => {
  assert.deepEqual(checkTypes("City Builder, colony sim", LIST), ["city builder", "colony sim"]);
  assert.deepEqual(checkTypes(["tower defense"], LIST), ["tower defense"]);
  assert.throws(() => checkTypes("", LIST), ContactError);
  assert.throws(() => checkTypes("city builder,colony sim,tower defense", LIST), ContactError);
  assert.throws(() => checkTypes("roguelike", LIST), /Unknown game type/);
});

test("typeWeight is 1 for the type, 0.5 for a neighbour, else 0", () => {
  assert.equal(typeWeight("city builder", ["city builder"], LIST), 1);
  assert.equal(typeWeight("colony sim", ["city builder"], LIST), 0.5);
  assert.equal(typeWeight("tower defense", ["city builder"], LIST), 0);
  assert.equal(typeWeight("tower defense", ["city builder", "colony sim"], LIST), 0.5);
});

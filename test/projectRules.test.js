// The project page's rules in the domain: waiting, the Active card, the build order and "after".
import test from "node:test";
import assert from "node:assert/strict";
import { waitingTasks, activeEpic, buildOrder, blockers } from "../src/domain/projectRules.js";

const t = (id, o = {}) => ({ project: "g", id, epic: "EPIC-001", title: id, state: "todo", owner: "ai", blocks: null, hidden: false, ...o });
const e = (id, o = {}) => ({ project: "g", id, name: id, status: "Planned", done: 0, total: 2, after: null, check: null, ...o });

test("waiting: the designer's open tasks no open task blocks; a hidden task neither waits nor blocks", () => {
  const tasks = [t("T-001.1", { state: "done", blocks: "T-001.5" }), t("T-001.2", { blocks: "T-001.3" }), t("T-001.3", { owner: "human" }),
    t("T-001.4", { owner: "human" }), t("T-001.5", { owner: "human" }), t("T-009.1", { epic: "EPIC-009", hidden: true, blocks: "T-001.6" }),
    t("T-001.6", { owner: "human" }), t("T-009.2", { epic: "EPIC-009", owner: "human", hidden: true })];
  assert.deepEqual(waitingTasks(tasks).map(x => x.id), ["T-001.4", "T-001.5", "T-001.6"]);
});

test("the Active card: an epic whose only open task is the one its Test plan names does not take it", () => {
  const epics = [e("EPIC-001", { status: "Active", check: "T-001.9" }), e("EPIC-002", { status: "Active", check: "T-002.9" })];
  const tasks = [t("T-001.9", { owner: "human", title: "Check in play" }), t("T-002.1", { epic: "EPIC-002" }), t("T-002.9", { epic: "EPIC-002", owner: "human" })];
  assert.equal(activeEpic(epics, tasks).id, "EPIC-002");
  assert.equal(activeEpic([epics[0]], tasks), null);
  assert.equal(activeEpic([e("EPIC-003", { status: "Active" })], [t("T-003.1", { epic: "EPIC-003", title: "Check in play" })]).id, "EPIC-003", "a title alone decides nothing");
});

test("build order: Active first, Order lines place epics after theirs, epics without tasks last", () => {
  const epics = [e("EPIC-001", { status: "Active" }), e("EPIC-002"), e("EPIC-003", { after: "EPIC-001" }), e("EPIC-004", { after: "EPIC-001" }), e("EPIC-005", { total: 0 }), e("EPIC-006")];
  assert.deepEqual(buildOrder(epics).map(x => x.id), ["EPIC-001", "EPIC-003", "EPIC-004", "EPIC-002", "EPIC-006", "EPIC-005"]);
});

test("build order: an epic placed after a moved epic keeps its place, and a cycle returns both", () => {
  const epics = [e("EPIC-029"), e("EPIC-030", { after: "EPIC-031" }), e("EPIC-031", { after: "EPIC-029" }), e("EPIC-032")];
  assert.deepEqual(buildOrder(epics).map(x => x.id), ["EPIC-029", "EPIC-031", "EPIC-030", "EPIC-032"]);
  const cycle = [e("EPIC-029"), e("EPIC-030", { after: "EPIC-031" }), e("EPIC-031", { after: "EPIC-030" })];
  assert.deepEqual(buildOrder(cycle).map(x => x.id), ["EPIC-029", "EPIC-030", "EPIC-031"]);
});

test("after: an open task of the same epic that blocks it", () => {
  const tasks = [t("T-001.7", { blocks: "T-001.8" }), t("T-001.8", { owner: "human" }), t("T-002.1", { epic: "EPIC-002", blocks: "T-002.2" }), t("T-002.2", { epic: "EPIC-002", owner: "human", state: "done" })];
  assert.deepEqual(blockers(tasks), { "T-001.8": "T-001.7" });
});

// The weekly outreach list, the contact pick and the Outreach facade over a board and a book.
import test from "node:test";
import assert from "node:assert/strict";
import { planWeek, pickContacts, outreachLines } from "../src/domain/outreachPlan.js";
import { ContactBook } from "../src/domain/contactBook.js";
import { FestivalBook } from "../src/domain/festivalBook.js";
import { Outreach } from "../src/domain/outreach.js";
import { ClaudeView } from "../src/domain/claude.js";
import { setup } from "./helpers.js";
import { MemoryContacts } from "./memoryContacts.js";

const TODAY = "2026-11-20";
const contact = (id, extra = {}) => ({ id, name: `C${id}`, status: "active", reach: 100, next: "", fit: [{ game: "bb" }], ...extra });
const task = (n, extra = {}) => ({ project: "mk", id: `T-001.${n}`, epic: "EPIC-001", title: `Step ${n}`, state: "todo", rank: n, game: "bb", contact: null, ...extra });
const fest = (id, deadline, extra = {}) => ({ id, name: `F${id}`, event: { year: 2027, deadline, state: "watching" }, games: ["bb"], ...extra });
const plan = (input, rest = {}) => planWeek({ today: TODAY, ...input, ...rest });

const row = (id, tier, extra = {}) => ({ id, name: `C${id}`, status: "active", reach: 100, replied: false, last: "", rating: { tier, points: 5, parts: { type: 2, persona: 2, comps: 1 }, persona: "Defender" }, ...extra });

test("contacts: campaign tasks first, then rated people by tier, replied, points, reach; cut at 5", () => {
  const contacts = [contact(1), contact(2)];
  const tasks = [task(2, { contact: 2 }), task(1, { contact: 1 }), task(3, { contact: 2 }), task(4, { contact: 9, state: "done" }), task(5, { contact: 9, game: null })];
  const rated = { bb: [row(2, "strong"), row(3, "good"), row(4, "strong", { reach: 900 }), row(5, "strong", { replied: true, reach: 1 }), row(6, "strong", { rating: { tier: "strong", points: 9, parts: {}, persona: "" } }),
    row(7, "strong"), row(8, "strong"), row(1, "strong")] };
  const { contacts: out } = plan({ contacts, tasks, rated, beats: { bb: "2026-12-01" } });
  assert.deepEqual(out.map(c => `${c.id}:${c.why}`), ["1:campaign", "2:campaign", "5:rated", "6:rated", "4:rated"]);
  assert.deepEqual([out[2].tier, out[2].persona, out[2].parts.type], ["strong", "Defender", 2]);
  assert.equal(plan({ contacts, tasks, rated }, { caps: { contacts: 2, steps: 3 } }).contacts.length, 2);
});

test("contacts: a touch within 56 days leaves a person out, day 56 and older do not", () => {
  const rated = { bb: [row(1, "strong", { last: "2026-09-25T10:00:00" }), row(2, "strong", { last: "2026-09-26" }), row(3, "strong", { last: "2026-09-01" })] };
  assert.deepEqual(plan({ rated }).contacts.map(c => c.id), [1, 3]);
});

test("contacts: only strong far from a beat, good too within 42 days, never long shot", () => {
  const rated = { bb: [row(1, "strong"), row(2, "good"), row(3, "long shot")] };
  const ids = beats => plan({ rated, beats }).contacts.map(c => c.id);
  assert.deepEqual(ids({}), [1]);
  assert.deepEqual(ids({ bb: "2027-01-02" }), [1], "43 days");
  assert.deepEqual(ids({ bb: "2027-01-01" }), [1, 2], "42 days");
});

test("steps: open campaign tasks without a contact, by rank, cut at 3", () => {
  const tasks = [1, 2, 3, 4, 5].map(n => task(n)).concat([task(6, { state: "done" }), task(7, { game: null }), task(8, { contact: 1 })]).reverse();
  const { steps } = plan({ tasks, contacts: [contact(1)] });
  assert.deepEqual(steps.map(s => s.ref), ["mk/T-001.1", "mk/T-001.2", "mk/T-001.3"]);
  assert.deepEqual(steps[0], { ref: "mk/T-001.1", title: "Step 1", game: "bb" });
});

test("festivals: the 14-day window includes today and day 14, not 15 or yesterday", () => {
  const festivals = [fest(1, "2026-12-04"), fest(2, "2026-12-05"), fest(3, "2026-11-20"), fest(4, "2026-11-19"), fest(5, "2026-11-25", { games: [] }),
    fest(6, "2026-11-22", { event: { year: 2027, deadline: "2026-11-22", state: "applied" } }), fest(7, "2026-11-21", { event: { year: 2027, deadline: "2026-11-21" } }), fest(8, "")];
  const out = plan({ festivals }).festivals;
  assert.deepEqual(out.map(f => f.id), [3, 7, 1]);
  assert.deepEqual(out[2], { id: 1, name: "F1", year: 2027, deadline: "2026-12-04", daysLeft: 14, games: ["bb"], platform: false });
  assert.equal(out[0].daysLeft, 0);
});

test("festivals are not capped", () => {
  const festivals = Array.from({ length: 9 }, (_, i) => fest(i + 1, "2026-11-25"));
  assert.equal(plan({ festivals }).festivals.length, 9);
});

test("an empty week has empty lists and one line", () => {
  const empty = plan({});
  assert.deepEqual(empty, { contacts: [], festivals: [], steps: [] });
  assert.deepEqual(outreachLines(empty), ["Outreach this week: nothing"]);
});

test("outreachLines: three lines, none for an empty part", () => {
  const lines = outreachLines(plan({ rated: { bb: [row(1, "strong")] }, festivals: [fest(1, "2026-11-25")] }));
  assert.deepEqual(lines, ["Outreach contacts 1: C1 (bb, strong)", "Festival deadlines within 14 days 1: F1 2027 (2026-11-25, 5 days)", "Campaign steps: none"]);
});

test("pickContacts: active, rated, not past the event, not taken, long shot only with a fit, best rating first, limited", () => {
  const contacts = [contact(1, { reach: 10 }), contact(2, { reach: 500 }), contact(3, { reach: 900, status: "dormant" }), contact(4, { reach: 800, fit: [] }),
    contact(5, { reach: 700, next: "2027-02-02" }), contact(6, { reach: 600, next: "2027-02-01" }), contact(7, { reach: 400 }), contact(8, { reach: null }), contact(9, { reach: 5, fit: [] })];
  const rated = { bb: [row(1, "strong"), row(2, "good"), row(3, "strong"), row(4, "long shot"), row(5, "good"), row(6, "good", { rating: { tier: "good", points: 6 } }), row(7, "strong"), row(8, "long shot"), row(9, "good")] };
  const ids = o => pickContacts({ contacts, games: ["bb"], rated, ...o }).map(c => c.id);
  assert.deepEqual(ids({ until: "2027-02-01", taken: [7] }), [1, 6, 2, 9, 8], "4 is a long shot without a fit, 8 has one");
  assert.deepEqual(ids({}), [7, 1, 6, 5, 2, 9, 8]);
  assert.deepEqual(ids({ limit: 2 }), [7, 1]);
  assert.equal(pickContacts({ contacts, games: ["bb"], rated })[0].ratedGame, "bb");
});

const shelf = { list: () => [{ game: "bunny-bunker", kind: "game" }, { game: "good-box", kind: "game" }], has: g => ["bunny-bunker", "good-box"].includes(g) };
const ratings = { rows: {}, forGame(g) { return this.rows[g] ?? []; }, forGames(gs) { return Object.fromEntries(gs.map(g => [g, this.forGame(g)])); } };
function world(t) {
  const s = setup(); t.after(s.cleanup);
  const book = new ContactBook(new MemoryContacts(), shelf, () => new Date("2026-11-20T09:00:00"));
  const outreach = new Outreach(s.board, book, undefined, undefined, new FestivalBook(book.source, book.shelf, book.now), ratings);
  s.board.subscribe(f => outreach.taskDone(f));
  return { ...s, book, outreach };
}

test("addCampaign needs a profile game and a date or festival event", t => {
  const w = world(t);
  const fest = w.book.add({ name: "Next Fest", types: ["festival"], event: { year: 2027, starts: "2027-02-01", deadline: "2026-11-30" } });
  const plain = w.book.add({ name: "Ada", types: ["influencer"] });
  assert.throws(() => w.outreach.addCampaign("game", "X", { game: "nope" }), /profile/);
  assert.throws(() => w.outreach.addCampaign("game", "X", { game: "good-box", event: "soon" }), /Event must be/);
  assert.throws(() => w.outreach.addCampaign("game", "X", { game: "good-box", event: String(plain.id) }), /Event must be/);
  const id = w.outreach.addCampaign("game", "Fest push", { game: "bunny-bunker", event: String(fest.id) });
  const e = w.board.view({ project: "game" }).epics.find(x => x.id === id);
  assert.deepEqual([e.status, e.game, e.event], ["Active", "bunny-bunker", String(fest.id)]);
});

test("addContacts makes human tasks for the best fits, once", t => {
  const w = world(t);
  const fest = w.book.add({ name: "Next Fest", types: ["festival"], event: { year: 2027, starts: "2027-02-01" } });
  const a = w.book.add({ name: "Ada", types: ["influencer"], reach: 900 });
  const b = w.book.add({ name: "Bit", types: ["blogger"], reach: 50 });
  const late = w.book.add({ name: "Late", types: ["blogger"], reach: 999, next: "2027-03-01" });
  for (const c of [a, b, late]) w.book.setFit(c.id, "bunny-bunker", "plays co-op");
  ratings.rows = { "bunny-bunker": [row(a.id, "strong"), row(b.id, "good"), row(late.id, "good")] };
  const epic = w.outreach.addCampaign("game", "Fest push", { game: "bunny-bunker", event: String(fest.id) });
  const made = w.outreach.addContacts("game", epic, 1);
  assert.equal(made.length, 1);
  const t1 = w.board.get(made[0]);
  assert.deepEqual([t1.title, t1.owner, t1.state, t1.contact, t1.doneWhen], ["Reach out to Ada", "human", "todo", a.id, "a mail or message sent"]);
  assert.deepEqual(w.outreach.addContacts("game", epic).map(r => w.board.get(r).contact), [b.id]);
  assert.deepEqual(w.outreach.addContacts("game", epic), []);
});

test("a strong person with small reach comes before a good one with large reach, in suggest and addContacts", t => {
  const w = world(t);
  const small = w.book.add({ name: "Small", types: ["influencer"], reach: 10 });
  const large = w.book.add({ name: "Large", types: ["influencer"], reach: 9000 });
  w.book.setFit(large.id, "bunny-bunker", "plays it");
  ratings.rows = { "bunny-bunker": [row(large.id, "good", { rating: { tier: "good", points: 5, parts: { type: 3, persona: 2, comps: 0 }, persona: "Cook" } }), row(small.id, "strong")] };
  const epic = w.outreach.addCampaign("game", "Push", { game: "bunny-bunker" });
  const found = w.outreach.suggest("game", epic).contacts;
  assert.deepEqual(found.map(c => c.name), ["Small", "Large"]);
  assert.deepEqual([found[0].tier, found[0].persona, found[0].parts.comps, found[1].reason], ["strong", "Defender", 1, "plays it"]);
  assert.deepEqual(w.outreach.addContacts("game", epic, 1).map(r => w.board.get(r).contact), [small.id]);
});

test("addContacts refuses an epic that is not an open campaign or a bad limit", t => {
  const w = world(t);
  assert.throws(() => w.outreach.addContacts("game", "EPIC-014"), /not a campaign/);
  assert.throws(() => w.outreach.addContacts("game", "EPIC-099"), /No open epic/);
  const epic = w.outreach.addCampaign("game", "Push", { game: "bunny-bunker" });
  assert.throws(() => w.outreach.addContacts("game", epic, 0), /Limit/);
});

test("week gathers festivals per game, and the morning report ends with its lines", t => {
  const w = world(t);
  w.book.add({ name: "Next Fest", types: ["festival"], event: { year: 2027, deadline: "2026-11-27" } });
  const a = w.book.add({ name: "Ada", types: ["influencer"] });
  ratings.rows = { "good-box": [row(a.id, "strong", { name: "Ada" })] };
  const week = w.outreach.week();
  assert.deepEqual(week.festivals.map(f => [f.name, f.games]), [["Next Fest", ["bunny-bunker", "good-box"]]]);
  assert.deepEqual(week.contacts.map(c => [c.name, c.game, c.why, c.tier]), [["Ada", "good-box", "rated", "strong"]]);
  const lines = new ClaudeView(w.board, { record() {} }, () => w.clock.t, w.outreach).morning();
  assert.match(lines.at(-3), /^Outreach contacts 1: Ada/);
  assert.match(lines.at(-2), /^Festival deadlines within 14 days 1: Next Fest 2027/);
  assert.equal(lines.at(-1), "Campaign steps: none");
});

test("the week's campaign steps leave out the open tasks of a parked campaign epic and list them once it is open", t => {
  const w = world(t);
  const id = w.board.addEpic("game", "Side push", { status: "Planned", game: "bunny-bunker" });
  const step = w.board.addTask({ project: "game", epic: id, title: "Draft the pitch" }).id;
  w.board.moveEpic("game", id, "parked");
  assert.deepEqual(w.outreach.week().steps, []);
  w.board.moveEpic("game", id, "open");
  assert.deepEqual(w.outreach.week().steps.map(x => x.ref), [`game/${step}`]);
});

test("the weekly list offers only active people: dormant and archived stay out", () => {
  const rated = { bb: [row(1, "strong", { status: "dormant" }), row(2, "strong", { status: "archived" }), row(3, "strong")] };
  const { contacts: out } = planWeek({ contacts: [], tasks: [], rated, beats: {}, today: "2026-11-20" });
  assert.deepEqual(out.map(c => c.id), [3]);
});

test("a suggestion's game, reason and tier are for the same game", t => {
  const w = world(t);
  const ada = w.book.add({ name: "Ada", types: ["influencer"] });
  w.book.setFit(ada.id, "bunny-bunker", "plays tower defense");
  const id = w.outreach.addCampaign("game", "Both", { game: "bunny-bunker, good-box" });
  ratings.rows = { "bunny-bunker": [{ id: ada.id, rating: { tier: "good", points: 4 } }], "good-box": [{ id: ada.id, rating: { tier: "strong", points: 8 } }] };
  try {
    const [row] = w.outreach.suggest("game", id).contacts;
    assert.deepEqual([row.game, row.reason, row.tier], ["good-box", "", "strong"]);
  } finally { ratings.rows = {}; }
});

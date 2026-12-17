// web/ cannot import src/, so its lists are copies: this fails when one side gets a kind the other lacks.
import test from "node:test";
import assert from "node:assert/strict";
import { CHANNEL_KINDS, STATUSES, TOUCH_KINDS } from "../src/domain/contacts.js";
import { PERSONAL } from "../src/domain/contactBook.js";
import { KIND_OF } from "../src/domain/contactImport.js";
import * as channels from "../web/contactChannels.js";
import * as detail from "../web/contactDetail.js";

test("the channel kinds are the same in the domain and the page", () => {
  assert.deepEqual(channels.CHANNEL_KINDS, CHANNEL_KINDS);
});

test("the contact statuses and touch kinds are the same in the domain and the page", () => {
  assert.deepEqual(detail.STATUSES, STATUSES);
  assert.deepEqual(detail.TOUCH_KINDS, TOUCH_KINDS);
});

test("the personal-channel and sheet-column kinds are channel kinds", () => {
  for (const k of PERSONAL) assert.ok(CHANNEL_KINDS.includes(k), `PERSONAL: ${k}`);
  for (const k of Object.values(KIND_OF)) assert.ok(CHANNEL_KINDS.includes(k), `KIND_OF: ${k}`);
});

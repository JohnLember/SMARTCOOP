import { test } from "node:test";
import assert from "node:assert/strict";
import { pushPayload, isGone } from "./payload.js";

test("payload carries title, body and opens the notifications page", () => {
  const p = JSON.parse(pushPayload({ id: 7, title: "Loan approved", message: "Your loan was approved." }));
  assert.deepEqual(p, { title: "Loan approved", body: "Your loan was approved.", url: "/notifications", tag: "notification-7" });
});

test("a long message is cut to 300 characters", () => {
  const body = JSON.parse(pushPayload({ id: 1, title: "t", message: "x".repeat(1000) })).body;
  assert.equal(body.length, 300);
  assert.ok(body.endsWith("…"));
});

test("only 404 and 410 mean the subscription is gone", () => {
  assert.equal(isGone(404), true);
  assert.equal(isGone(410), true);
  assert.equal(isGone(500), false);
  assert.equal(isGone(429), false);
});

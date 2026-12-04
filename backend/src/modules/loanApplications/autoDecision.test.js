// node --test src/modules/loanApplications/autoDecision.test.js
import assert from "node:assert/strict";
import { test } from "node:test";
import { autoDecision } from "./autoDecision.js";

const score = (riskBand, suggestedCreditLimit = 20000) => ({ score: 80, riskBand, suggestedCreditLimit });

test("LOW risk within the limit is approved, including exactly at the limit", () => {
  assert.equal(autoDecision(score("LOW"), 10000).action, "APPROVE");
  assert.equal(autoDecision(score("LOW"), 20000).action, "APPROVE");
});

test("LOW risk over the limit goes to staff", () => {
  assert.equal(autoDecision(score("LOW"), 20000.01).action, "REVIEW");
});

test("MEDIUM risk goes to staff, HIGH risk is rejected", () => {
  assert.equal(autoDecision(score("MEDIUM"), 100).action, "REVIEW");
  assert.equal(autoDecision(score("HIGH"), 100).action, "REJECT");
});

test("no score (failed or no track record) goes to staff", () => {
  assert.equal(autoDecision(null, 100).action, "REVIEW");
  assert.equal(autoDecision({ memberId: 1, insufficientActivity: true }, 100).action, "REVIEW");
});

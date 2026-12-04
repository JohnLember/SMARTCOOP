import { test } from "node:test";
import assert from "node:assert/strict";
import { segmentMembers, allocateBudget, explainSegment } from "./segmentation.js";

const every = (kg) => Array(12).fill(kg);
const lastN = (n, kg) => [...Array(12 - n).fill(0), ...Array(n).fill(kg)];

test("segments follow the Dormant → Core → Steady → Occasional rules", () => {
  const out = segmentMembers([
    { id: 1, monthly: every(500) }, // 12 months, most kg → Core
    { id: 2, monthly: every(400) }, // 12 months, 3 of the other 4 deliverers have less (rank 0.75) → Core
    { id: 3, monthly: every(10) }, // 12 months but least kg → Steady
    { id: 4, monthly: lastN(2, 300) }, // 2 recent months → Occasional
    { id: 5, monthly: [...Array(8).fill(200), 0, 0, 0, 0] }, // stopped 4 months ago → Dormant
    { id: 6, monthly: every(0) }, // nothing → Dormant
  ]);
  const seg = Object.fromEntries(out.map((s) => [s.id, s.segment]));
  assert.deepEqual(seg, { 1: "CORE", 2: "CORE", 3: "STEADY", 4: "OCCASIONAL", 5: "DORMANT", 6: "DORMANT" });
});

test("frequency, recency and volume rank are measured from the monthly kg", () => {
  const [a, b, c] = segmentMembers([
    { id: 1, monthly: [0, 0, 0, 0, 0, 0, 0, 0, 0, 50, 0, 0] },
    { id: 2, monthly: every(100) },
    { id: 3, monthly: every(0) },
  ]);
  assert.deepEqual([a.frequency, a.totalKg, a.recency, a.volumeRank], [1, 50, 2, 0]);
  assert.deepEqual([b.frequency, b.totalKg, b.recency, b.volumeRank], [12, 1200, 0, 1]);
  assert.deepEqual([c.frequency, c.recency, c.volumeRank, c.score], [0, null, 0, 0]);
});

test("priority score: 40 frequency + 40 volume + 20 recency", () => {
  const [top, low] = segmentMembers([{ id: 1, monthly: every(100) }, { id: 2, monthly: lastN(3, 10) }]);
  assert.equal(top.score, 100);
  // 40 × 3/12 + 40 × 0 + 20 × (1 − 0/12) = 10 + 0 + 20
  assert.equal(low.score, 30);
});

test("tied volumes share the same rank", () => {
  const out = segmentMembers([{ id: 1, monthly: every(5) }, { id: 2, monthly: every(5) }, { id: 3, monthly: every(9) }]);
  assert.deepEqual(out.map((s) => s.volumeRank), [0, 0, 1]);
});

test("budget splits by segment weight and sums per barangay", () => {
  const a = allocateBudget(9000, [
    { barangay: "A", segment: "CORE" }, // 3
    { barangay: "A", segment: "OCCASIONAL" }, // 1
    { barangay: "B", segment: "STEADY" }, // 2
    { barangay: "B", segment: "DORMANT" }, // 0
  ]);
  assert.equal(a.totalWeight, 6);
  assert.deepEqual(a.perFarmer, { CORE: 4500, STEADY: 3000, OCCASIONAL: 1500, DORMANT: 0 });
  assert.deepEqual(a.byBarangay.map((b) => [b.barangay, b.amount]), [["A", 6000], ["B", 3000]]);
  assert.deepEqual(a.byBarangay[1].counts, { CORE: 0, STEADY: 1, OCCASIONAL: 0, DORMANT: 1 });
});

test("a budget with only dormant farmers allocates nothing", () => {
  const a = allocateBudget(1000, [{ barangay: "A", segment: "DORMANT" }]);
  assert.equal(a.byBarangay[0].amount, 0);
});

test("explanation ends with the segment and score", () => {
  const [s] = segmentMembers([{ id: 1, monthly: every(100) }]);
  const e = explainSegment("Juan", s, { from: "2025-12", to: "2026-11" });
  assert.equal(e.result.value, "Core · score 100");
  assert.equal(e.steps.length, 5);
});

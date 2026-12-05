import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeTrend, explainTrend } from "./trend.js";
import { addMonths } from "./forecast.js";

const months = (start, kgs) => kgs.map((kg, i) => ({ month: addMonths(start, i), kg }));

test("no deliveries gives an empty trend", () => {
  const t = analyzeTrend([], "2026-12");
  assert.deepEqual(t.monthly, []);
  assert.equal(t.yoy, null);
  assert.equal(explainTrend(t).result.value, "needs 24 months of deliveries to compare");
});

test("monthly view: last 24 months, 3-month average, none for the current month", () => {
  // Dec 2024 … Dec 2026 = 25 months
  const t = analyzeTrend(months("2024-12", Array.from({ length: 25 }, (_, i) => 100 + i)), "2026-12");
  assert.equal(t.monthly.length, 24);
  assert.equal(t.monthly[0].month, "2025-01");
  assert.equal(t.monthly[0].avg3, null); // only Dec 2024 + Jan 2025 exist before it
  assert.equal(t.monthly[1].avg3, Math.round((100 + 101 + 102) / 3));
  assert.equal(t.monthly.at(-1).isCurrent, true);
  assert.equal(t.monthly.at(-1).avg3, null);
});

test("last 12 complete months vs the 12 before, with the steady band", () => {
  const prev = Array(12).fill(1000); // Dec 2024 – Nov 2025
  const grow = analyzeTrend(months("2024-12", [...prev, ...Array(12).fill(1100), 5]), "2026-12");
  assert.equal(grow.yoy.kg, 13200);
  assert.equal(grow.yoy.prevKg, 12000);
  assert.equal(grow.yoy.pct, 10);
  assert.equal(grow.yoy.direction, "UP");
  assert.deepEqual(grow.yoy.recent, { from: "2025-12", to: "2026-11" });

  assert.equal(analyzeTrend(months("2024-12", [...prev, ...Array(12).fill(1040)]), "2026-12").yoy.direction, "STEADY");
  assert.equal(analyzeTrend(months("2024-12", [...prev, ...Array(12).fill(900)]), "2026-12").yoy.direction, "DOWN");
});

test("under 24 complete months there is no year-over-year verdict", () => {
  assert.equal(analyzeTrend(months("2025-01", Array(23).fill(500)), "2026-12").yoy, null);
});

test("yearly view: complete months per year, and same months compared", () => {
  const t = analyzeTrend(months("2024-11", Array.from({ length: 26 }, () => 100)), "2026-12");
  assert.deepEqual(t.yearly.years, [2024, 2025, 2026]);
  const jan = t.yearly.byMonth[0];
  assert.equal(jan[2024], null); // before history
  assert.equal(jan[2025], 100);
  assert.equal(t.yearly.byMonth[11][2026], null); // December is still running
  assert.equal(t.yearly.byMonth[11][2024], 100);
  const s = t.yearly.sameMonths;
  assert.equal(s.months, "Jan–Nov");
  assert.equal(s.kg, 1100);
  assert.equal(s.prevKg, 1100);
  assert.equal(s.direction, "STEADY");
});

test("in January the yearly comparison is the last full year vs the one before", () => {
  const t = analyzeTrend(months("2024-01", [...Array(12).fill(100), ...Array(12).fill(150), 7]), "2026-01");
  assert.deepEqual(t.yearly.years, [2024, 2025]);
  assert.equal(t.yearly.sameMonths.months, "Jan–Dec");
  assert.equal(t.yearly.sameMonths.pct, 50);
});

test("a previous year that starts mid-year is not compared", () => {
  const t = analyzeTrend(months("2025-03", Array(21).fill(100)), "2026-12");
  assert.equal(t.yearly.sameMonths, null);
});

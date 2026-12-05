import { test } from "node:test";
import assert from "node:assert/strict";
import { forecast, monthlySeries, addMonths, explainForecast } from "./forecast.js";

const months = (start, kgs) => kgs.map((kg, i) => ({ month: addMonths(start, i), kg }));

test("addMonths crosses year boundaries", () => {
  assert.equal(addMonths("2026-11", 2), "2027-01");
  assert.equal(addMonths("2026-01", -1), "2025-12");
});

test("monthlySeries fills gaps with 0 and drops months after the cut-off", () => {
  const rows = [{ month: "2026-01", kg: 100 }, { month: "2026-03", kg: 50 }, { month: "2026-03", kg: 25 }, { month: "2026-05", kg: 9 }];
  assert.deepEqual(monthlySeries(rows, "2026-04"), months("2026-01", [100, 0, 75, 0]));
  assert.deepEqual(monthlySeries([], "2026-04"), []);
});

test("fewer than 3 months gives no prediction", () => {
  assert.deepEqual(forecast(months("2026-11", [500, 600])), { status: "INSUFFICIENT", monthsAvailable: 2, monthsNeeded: 3 });
});

test("a perfect straight line is continued exactly, with no range", () => {
  const f = forecast(months("2026-01", [100, 110, 120, 130]));
  assert.equal(f.method, "LINEAR");
  assert.equal(f.slope, 10);
  assert.deepEqual(f.predictions, [
    { month: "2026-05", kg: 140, low: 140, high: 140 },
    { month: "2026-06", kg: 150, low: 150, high: 150 },
    { month: "2026-07", kg: 160, low: 160, high: 160 },
  ]);
  assert.equal(f.trend.direction, "UP");
});

test("flat production is steady and declining production is down", () => {
  assert.equal(forecast(months("2026-01", [1000, 1010, 990, 1000])).trend.direction, "STEADY");
  assert.equal(forecast(months("2026-01", [1000, 900, 800, 700])).trend.direction, "DOWN");
});

test("predictions never go below 0 kg", () => {
  const f = forecast(months("2026-01", [300, 200, 100]));
  assert.ok(f.predictions.every((p) => p.kg >= 0 && p.low >= 0));
  assert.equal(f.predictions[0].kg, 0);
});

test("24+ months adds a seasonal index that recovers the yearly pattern", () => {
  // Trend 1000 + 10/month, with a dry-season dip in Mar–Apr (×0.6) and a peak in Sep (×1.4).
  const shape = { "03": 0.6, "04": 0.6, "09": 1.4 };
  const series = Array.from({ length: 36 }, (_, x) => {
    const month = addMonths("2023-01", x);
    return { month, kg: (1000 + 10 * x) * (shape[month.slice(5)] ?? 1) };
  });
  const f = forecast(series, 12);
  assert.equal(f.method, "SEASONAL");
  assert.ok(f.seasonal["03"] < 0.75 && f.seasonal["09"] > 1.25, JSON.stringify(f.seasonal));
  const mar = f.predictions.find((p) => p.month === "2026-03").kg;
  const sep = f.predictions.find((p) => p.month === "2026-09").kg;
  assert.ok(sep > mar * 1.8, `Sep ${sep} should be far above Mar ${mar}`);
});

test("the explanation states the prediction it shows", () => {
  const series = months("2026-01", [100, 110, 120, 130]);
  const e = explainForecast(series, forecast(series));
  assert.equal(e.result.value, "140 kg");
  assert.equal(explainForecast([], forecast([])).result.value, "Not enough history yet");
});

test("explain shows the monthly figures as a month × year table", () => {
  const series = months("2025-11", [100, 200, 300]);
  const t = explainForecast(series, forecast(series)).steps[0].table;
  assert.deepEqual(t.columns, ["Month", "2025", "2026"]);
  assert.deepEqual(t.rows[0], ["Jan.", "—", "300 kg"]);
  assert.deepEqual(t.rows[10], ["Nov.", "100 kg", "—"]);
  assert.deepEqual(t.footer, ["Total", "300 kg", "300 kg"]);
  assert.match(explainForecast(series, forecast(series)).steps[0].formula, /Nov\. 2025 to Jan\. 2026/);
});

test("explain works out the trend line step by step", () => {
  const series = months("2026-01", [100, 200, 300]); // x̄ = 1, ȳ = 200
  const step = explainForecast(series, forecast(series)).steps[1];
  assert.doesNotMatch(step.formula, /x̄/);
  const row = (label) => step.table.rows.find((r) => r[0].startsWith(label))[1];
  assert.equal(row("Σ(x − avg x)(y − avg y)"), "200"); // (−1)(−100) + 0 + (1)(100)
  assert.equal(row("Σ(x − avg x)²"), "2");
  assert.equal(row("b ="), "200 ÷ 2 = 100 kg");
  assert.equal(row("a ="), "200 kg − 100 × 1 = 100 kg");
});

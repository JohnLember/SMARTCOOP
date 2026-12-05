import { test } from "node:test";
import assert from "node:assert/strict";
import { priceSeries } from "./price.js";
import { forecast } from "../production/forecast.js";

test("a month's price is pesos paid ÷ kg across its deliveries", () => {
  const s = priceSeries([{ month: "2026-01", kg: 100, amount: 5000 }, { month: "2026-01", kg: 300, amount: 18000 }], [], "2026-01");
  assert.deepEqual(s, [{ month: "2026-01", price: 57.5, source: "DELIVERIES" }]);
});

test("entered prices fill months without deliveries; deliveries win when both exist", () => {
  const s = priceSeries(
    [{ month: "2026-03", kg: 10, amount: 520 }],
    [{ month: "2026-01", price: 48 }, { month: "2026-03", price: 99 }],
    "2026-03"
  );
  assert.deepEqual(s, [
    { month: "2026-01", price: 48, source: "ENTERED" },
    { month: "2026-02", price: 48, source: "CARRIED" },
    { month: "2026-03", price: 52, source: "DELIVERIES" },
  ]);
});

test("months after the cut-off and empty input are ignored", () => {
  assert.deepEqual(priceSeries([{ month: "2026-05", kg: 1, amount: 50 }], [], "2026-04"), []);
  assert.deepEqual(priceSeries([], [], "2026-04"), []);
});

test("the forecast engine predicts price with centavos", () => {
  const s = [50, 50.5, 51, 51.5].map((price, i) => ({ month: `2026-0${i + 1}`, price }));
  const f = forecast(s, 1, { field: "price", decimals: 2 });
  assert.deepEqual(f.predictions, [{ month: "2026-05", price: 52, low: 52, high: 52 }]);
  assert.equal(f.trend.direction, "STEADY"); // +0.5 a month is under 2% of ~₱51
});

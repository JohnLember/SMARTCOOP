// Monthly rubber buying price for the price forecast (panel comment, Sir Bustillo #3).
// Pure: tested in price.test.js.
//
// Price of a month, first that applies:
//   DELIVERIES  the month has recorded deliveries → pesos paid ÷ kg (kg-weighted average)
//   ENTERED     staff typed the coop's buying price for it (Rubber Prices page)
//   CARRIED     neither → last month's price still stands (a price doesn't fall to ₱0
//               just because nothing was bought)

import { addMonths } from "../production/forecast.js";

const round2 = (n) => Math.round(n * 100) / 100;

// deliveryRows: [{ month, kg, amount }]; entries: [{ month, price }]
export function priceSeries(deliveryRows, entries, lastMonth) {
  const delivered = new Map();
  for (const r of deliveryRows) {
    if (r.month > lastMonth || !(Number(r.kg) > 0)) continue;
    const d = delivered.get(r.month) ?? { kg: 0, amount: 0 };
    d.kg += Number(r.kg);
    d.amount += Number(r.amount);
    delivered.set(r.month, d);
  }
  const entered = new Map(entries.filter((e) => e.month <= lastMonth).map((e) => [e.month, Number(e.price)]));
  const first = [...delivered.keys(), ...entered.keys()].sort()[0];
  if (!first) return [];

  const series = [];
  for (let m = first; m <= lastMonth; m = addMonths(m, 1)) {
    const d = delivered.get(m);
    if (d) series.push({ month: m, price: round2(d.amount / d.kg), source: "DELIVERIES" });
    else if (entered.has(m)) series.push({ month: m, price: entered.get(m), source: "ENTERED" });
    else series.push({ month: m, price: series.at(-1).price, source: "CARRIED" });
  }
  return series;
}

// Production trend analysis (panel comment, Sir Bustillo #4): is production
// growing or declining over the last two years? Pure: no Prisma, tested in
// trend.test.js. Input rows are [{ month: "YYYY-MM", kg }], any order.
//
//   Monthly view → the last 24 months, a 3-month moving average, and the last 12
//                  complete months compared with the 12 before them.
//   Yearly view  → one line per calendar year over Jan–Dec (complete months only),
//                  and this year's months compared with the same months last year.

import { addMonths, monthlySeries } from "./forecast.js";

export const STEADY_PCT = 5; // within ±5% counts as steady
const NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const label = (m) => `${NAMES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const kgf = (n) => `${Math.round(n).toLocaleString("en-US")} kg`;

function compare(kg, prevKg) {
  if (!prevKg) return null;
  const pct = Math.round(((kg - prevKg) / prevKg) * 1000) / 10;
  return { kg, prevKg, pct, direction: pct >= STEADY_PCT ? "UP" : pct <= -STEADY_PCT ? "DOWN" : "STEADY" };
}

export function analyzeTrend(rows, current) {
  const lastComplete = addMonths(current, -1);
  const all = monthlySeries(rows, current);
  const empty = { current, lastComplete, steadyPct: STEADY_PCT, monthly: [], yoy: null, yearly: { years: [], byMonth: [], sameMonths: null } };
  if (all.length === 0) return empty;

  const first = all[0].month;
  const kgOf = new Map(all.map((p) => [p.month, p.kg]));
  const kgAt = (m) => kgOf.get(m) ?? 0;
  const sum = (from, to) => {
    let s = 0;
    for (let m = from; m <= to; m = addMonths(m, 1)) s += kgAt(m);
    return s;
  };

  // Last 24 months; the current month is "so far", so it gets no moving average.
  const monthly = [];
  for (let m = addMonths(current, -23); m <= current; m = addMonths(m, 1)) {
    if (m < first) continue;
    const avg3 = m !== current && addMonths(m, -2) >= first ? Math.round(sum(addMonths(m, -2), m) / 3) : null;
    monthly.push({ month: m, kg: kgAt(m), avg3, isCurrent: m === current });
  }

  const recent = { from: addMonths(lastComplete, -11), to: lastComplete };
  const previous = { from: addMonths(lastComplete, -23), to: addMonths(lastComplete, -12) };
  const yoyCmp = first <= previous.from ? compare(sum(recent.from, recent.to), sum(previous.from, previous.to)) : null;
  const yoy = yoyCmp && { recent, previous, ...yoyCmp };

  // Yearly: complete months only, so a half-finished month never looks like a drop.
  const year = Number(lastComplete.slice(0, 4));
  const lastM = lastComplete.slice(5, 7);
  const years = [];
  for (let y = Number(first.slice(0, 4)); y <= year; y++) years.push(y);
  const byMonth = NAMES.map((name, i) => {
    const mm = String(i + 1).padStart(2, "0");
    const row = { month: mm, label: name };
    for (const y of years) {
      const m = `${y}-${mm}`;
      row[y] = m >= first && m <= lastComplete ? kgAt(m) : null;
    }
    return row;
  });
  const sameCmp =
    first <= `${year - 1}-01` ? compare(sum(`${year}-01`, lastComplete), sum(`${year - 1}-01`, `${year - 1}-${lastM}`)) : null;
  const sameMonths = sameCmp && { year, prevYear: year - 1, months: lastM === "01" ? "Jan" : `Jan–${NAMES[Number(lastM) - 1]}`, ...sameCmp };

  return { ...empty, monthly, yoy, yearly: { years, byMonth, sameMonths } };
}

const WORD = { UP: "growing", DOWN: "declining", STEADY: "steady" };

export function explainTrend(t) {
  const steps = [];
  if (t.yoy) {
    const { recent, previous, kg, prevKg, pct, direction } = t.yoy;
    steps.push(
      { label: "Last 12 complete months", formula: "sum of monthly kg", substitution: `${label(recent.from)} – ${label(recent.to)}`, result: kgf(kg) },
      { label: "The 12 months before", formula: "sum of monthly kg", substitution: `${label(previous.from)} – ${label(previous.to)}`, result: kgf(prevKg) },
      {
        label: "Change (monthly view)",
        formula: "(last 12 − previous 12) ÷ previous 12 × 100",
        substitution: `(${kgf(kg)} − ${kgf(prevKg)}) ÷ ${kgf(prevKg)} × 100`,
        result: `${pct > 0 ? "+" : ""}${pct}% → ${WORD[direction]}`,
      }
    );
  }
  const s = t.yearly.sameMonths;
  if (s) {
    steps.push({
      label: "Same months, year over year (yearly view)",
      formula: `(${s.year} ${s.months} − ${s.prevYear} ${s.months}) ÷ ${s.prevYear} ${s.months} × 100`,
      substitution: `(${kgf(s.kg)} − ${kgf(s.prevKg)}) ÷ ${kgf(s.prevKg)} × 100`,
      result: `${s.pct > 0 ? "+" : ""}${s.pct}% → ${WORD[s.direction]}`,
    });
  }
  steps.push({
    label: "Reading the result",
    formula: `a change of +${STEADY_PCT}% or more is growing, −${STEADY_PCT}% or less is declining, anything between is steady`,
    substitution: "The 3-month moving average on the chart is the average of each month and the two before it, to smooth out one-off highs and lows.",
    result: "The current month is not counted until it ends.",
  });
  return {
    title: "Rubber production trend",
    description: "Compares total kg delivered over equal periods, so a busy or slow single month does not decide the answer.",
    steps,
    result: t.yoy
      ? { label: "Production is", value: `${WORD[t.yoy.direction]} (${t.yoy.pct > 0 ? "+" : ""}${t.yoy.pct}%)` }
      : { label: "Production trend", value: "needs 24 months of deliveries to compare" },
  };
}

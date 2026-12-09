// Rubber yield prediction (panel comment, Sir Bustillo #1). Pure: no Prisma, so
// it is tested directly (forecast.test.js) and can be reused for price
// forecasting. Input is one number per calendar month: kg delivered by default, or
// any other field (price per kg) via the `field` option.
//
// The method grows with the data:
//   fewer than 3 months  → no prediction ("not enough history")
//   3–23 months          → linear trend (least squares) through the monthly totals
//   24 months or more    → linear trend × seasonal index of each calendar month
//                          (ratio-to-trend), so the yearly wintering dip shows

export const MIN_MONTHS = 3;
export const SEASONAL_MONTHS = 24;
const STEADY_PCT = 2; // a trend under ±2% of the average per month counts as steady

const round2 = (n) => Math.round(n * 100) / 100;

// "2026-11" + k months → "YYYY-MM"
export function addMonths(month, k) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + k, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// Rows [{ month, kg }] → contiguous months from the first one with data to
// lastMonth inclusive, missing months as 0 kg (no deliveries recorded).
export function monthlySeries(rows, lastMonth) {
  const kg = new Map();
  for (const r of rows) if (r.month <= lastMonth) kg.set(r.month, (kg.get(r.month) ?? 0) + Number(r.kg));
  if (kg.size === 0) return [];
  const series = [];
  for (let m = [...kg.keys()].sort()[0]; m <= lastMonth; m = addMonths(m, 1)) series.push({ month: m, kg: kg.get(m) ?? 0 });
  return series;
}

export function forecast(series, horizon = 3, { field = "kg", decimals = 0 } = {}) {
  const round = (v) => Math.round(v * 10 ** decimals) / 10 ** decimals;
  const n = series.length;
  if (n < MIN_MONTHS) return { status: "INSUFFICIENT", monthsAvailable: n, monthsNeeded: MIN_MONTHS };

  const y = series.map((p) => p[field]);
  const xbar = (n - 1) / 2;
  const ybar = y.reduce((s, v) => s + v, 0) / n;
  let sxy = 0;
  let sxx = 0;
  y.forEach((v, x) => {
    sxy += (x - xbar) * (v - ybar);
    sxx += (x - xbar) ** 2;
  });
  const slope = sxy / sxx;
  const intercept = ybar - slope * xbar;
  const trendAt = (x) => intercept + slope * x;
  const calMonth = (month) => month.slice(5, 7);

  // Seasonal index per calendar month: average of actual ÷ trend, scaled so the
  // twelve indices average 1 (seasonality moves kg between months, not in total).
  let seasonal = null;
  if (n >= SEASONAL_MONTHS) {
    const ratios = {};
    series.forEach((p, x) => {
      const t = trendAt(x);
      if (t > 0) (ratios[calMonth(p.month)] ??= []).push(p[field] / t);
    });
    const raw = {};
    for (let i = 1; i <= 12; i++) {
      const key = String(i).padStart(2, "0");
      const r = ratios[key];
      raw[key] = r ? r.reduce((s, v) => s + v, 0) / r.length : 1;
    }
    const mean = Object.values(raw).reduce((s, v) => s + v, 0) / 12;
    seasonal = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, round2(v / mean)]));
  }
  const fitAt = (x, month) => trendAt(x) * (seasonal ? seasonal[calMonth(month)] : 1);

  // Spread of past months around the fitted line → the high/low range.
  const sse = series.reduce((s, p, x) => s + (p[field] - fitAt(x, p.month)) ** 2, 0);
  const se = Math.sqrt(sse / (n - 2));
  // shortcut: ±1.96·SE ignores the extra uncertainty further out; use a full prediction interval if the panel asks.
  const margin = 1.96 * se;

  const last = series[n - 1].month;
  const predictions = [];
  for (let k = 1; k <= horizon; k++) {
    const month = addMonths(last, k);
    const v = Math.max(0, fitAt(n - 1 + k, month));
    predictions.push({ month, [field]: round(v), low: round(Math.max(0, v - margin)), high: round(v + margin) });
  }

  const pctPerMonth = ybar > 0 ? (slope / ybar) * 100 : 0;
  const direction = Math.abs(pctPerMonth) < STEADY_PCT ? "STEADY" : pctPerMonth > 0 ? "UP" : "DOWN";

  return {
    status: "OK",
    method: seasonal ? "SEASONAL" : "LINEAR",
    monthsAvailable: n,
    slope: round2(slope),
    intercept: round2(intercept),
    average: round2(ybar),
    sumXY: round2(sxy),
    sumXX: round2(sxx),
    standardError: round2(se),
    seasonal,
    trend: { direction, pctPerMonth: round2(pctPerMonth) },
    predictions,
  };
}

const kgf = (n) => `${Math.round(n).toLocaleString("en-US")} kg`;
const MONTHS = ["Jan.", "Feb.", "Mar.", "Apr.", "May", "Jun.", "Jul.", "Aug.", "Sep.", "Oct.", "Nov.", "Dec."];

// "2026-01" → "Jan. 2026"
export const monthLabel = (m) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

// Monthly figures as a table: a row per calendar month, a column per year (oldest
// first), and a last row with each year's total (kg) or average (price).
export function yearTable(series, field, fmt, footer = "Total") {
  const years = [...new Set(series.map((p) => p.month.slice(0, 4)))];
  const value = new Map(series.map((p) => [p.month, p[field]]));
  const rows = MONTHS.map((name, i) => [name, ...years.map((y) => {
    const v = value.get(`${y}-${String(i + 1).padStart(2, "0")}`);
    return v == null ? "—" : fmt(v);
  })]);
  const foot = [footer, ...years.map((y) => {
    const vs = series.filter((p) => p.month.startsWith(y)).map((p) => p[field]);
    const sum = vs.reduce((a, v) => a + v, 0);
    return fmt(footer === "Total" ? sum : sum / vs.length);
  })];
  return { columns: ["Month", ...years], rows, footer: foot };
}

// Step-by-step explanation in the shape <ShowComputation /> renders. Defaults are for
// yield; price passes its own title, field, formatter and wording.
export function explainForecast(series, f, { title = "Rubber yield prediction", field = "kg", fmt = kgf, unit = "kg", what = "monthly delivery totals", recorded = "deliveries" } = {}) {
  if (f.status !== "OK") {
    return {
      title,
      description: `A prediction needs at least ${f.monthsNeeded} complete months of ${recorded}. The system has ${f.monthsAvailable}. It fills in by itself as months are recorded.`,
      steps: [],
      result: { label: "Prediction", value: "Not enough history yet" },
    };
  }
  const n = series.length;
  const next = f.predictions[0];
  const num = (v, d = 2) => v.toLocaleString("en-US", { maximumFractionDigits: d });
  const val = (v, d = 2) => (unit === "pesos" ? `${v < 0 ? "−" : ""}₱${num(Math.abs(v), d)}` : `${num(v, d)} ${unit}`);
  const xbar = (n - 1) / 2;
  const b = f.sumXY / f.sumXX;
  const sign = f.slope < 0 ? "−" : "+";
  const steps = [
    {
      label: "Monthly figures used",
      formula: `${n} complete months, ${monthLabel(series[0].month)} to ${monthLabel(series[n - 1].month)} (current month excluded: still incomplete)`,
      table: yearTable(series, field, fmt, field === "kg" ? "Total" : "Average"),
      result: `average ${fmt(f.average)} per month`,
    },
    {
      label: "Trend line (least squares)",
      formula: `${field} = a + b × month number;  b = Σ(x − avg x)(y − avg y) ÷ Σ(x − avg x)²;  a = avg y − b × avg x`,
      table: {
        columns: ["Part", "Worked out"],
        rows: [
          ["x = month number", `${monthLabel(series[0].month)} = 0, ${monthLabel(series[1].month)} = 1, … ${monthLabel(series[n - 1].month)} = ${n - 1}`],
          ["avg x (middle month)", `(0 + 1 + … + ${n - 1}) ÷ ${n} = ${num(xbar)}`],
          ["y = monthly figure, avg y", `${val(f.average)} (step 1)`],
          ["Σ(x − avg x)(y − avg y)", num(f.sumXY)],
          ["Σ(x − avg x)²", num(f.sumXX)],
          ["b = rise per month", `${num(f.sumXY)} ÷ ${num(f.sumXX)} = ${val(b, 4)}`],
          [`a = line height at ${monthLabel(series[0].month)}`, `${val(f.average)} ${b < 0 ? "+" : "−"} ${num(Math.abs(b), 4)} × ${num(xbar)} = ${val(f.intercept)}`],
        ],
      },
      result: `${f.trend.pctPerMonth > 0 ? "+" : ""}${f.trend.pctPerMonth}% of the average per month (${num(f.slope)} ÷ ${num(f.average)} × 100) → ${f.trend.direction.toLowerCase()}`,
    },
  ];
  if (f.seasonal) {
    const calMonth = next.month.slice(5, 7);
    steps.push({
      label: "Seasonal index (24+ months of history)",
      formula: "index of a calendar month = average of (actual ÷ trend) for that month, scaled so the 12 indices average 1",
      substitution: MONTHS.map((name, i) => `${name} ${f.seasonal[String(i + 1).padStart(2, "0")]}`).join(", "),
      result: `${MONTHS[Number(calMonth) - 1]} index ${f.seasonal[calMonth]}`,
    });
  }
  steps.push(
    {
      label: `Prediction for ${monthLabel(next.month)}`,
      formula: f.seasonal ? "(a + b × month number) × seasonal index" : "a + b × month number",
      substitution: f.seasonal
        ? `(${f.intercept} ${sign} ${Math.abs(f.slope)} × ${n}) × ${f.seasonal[next.month.slice(5, 7)]}`
        : `${f.intercept} ${sign} ${Math.abs(f.slope)} × ${n}`,
      result: fmt(next[field]),
    },
    {
      label: "Likely range",
      formula: "prediction ± 1.96 × standard error of past months around the line",
      substitution: `${fmt(next[field])} ± 1.96 × ${f.standardError.toLocaleString("en-US")}`,
      result: `${fmt(next.low)} to ${fmt(next.high)}`,
    }
  );
  return {
    title,
    description: f.seasonal
      ? `Linear trend through the ${what}, adjusted by how each calendar month usually compares to the trend.`
      : `Linear trend through the ${what}. With 24 months of history the system also adjusts for the season.`,
    steps,
    result: { label: `Predicted for ${monthLabel(next.month)}`, value: fmt(next[field]) },
  };
}

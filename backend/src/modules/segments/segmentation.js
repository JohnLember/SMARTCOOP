// Farmer segmentation for budget allocation (panel comment, Sir Bustillo #2).
// Pure: no Prisma, tested in segmentation.test.js.
//
// RFM-style rules over each member's last 12 complete months of deliveries:
//   frequency = months with a delivery (0–12)
//   volume    = total kg, ranked against the other delivering members (0 = least, 1 = most)
//   recency   = months since the last delivery (0 = delivered in the latest month)
//
//   DORMANT     nothing in the last 3 months (or no deliveries at all)
//   CORE        delivered 9+ of 12 months AND in the top third by kg
//   STEADY      delivered 6+ months
//   OCCASIONAL  everything else (1–5 months, still delivering recently)
//
// The priority score (0–100) ranks members inside a segment:
//   40 × frequency/12 + 40 × volume rank + 20 × (1 − recency/12)

export const SEGMENTS = ["CORE", "STEADY", "OCCASIONAL", "DORMANT"];

export const DEFAULT_CONFIG = {
  months: 12,
  core: { minMonths: 9, minVolumeRank: 2 / 3 },
  steady: { minMonths: 6 },
  dormantAfterMonths: 3,
  score: { frequency: 40, volume: 40, recency: 20 },
  budgetWeights: { CORE: 3, STEADY: 2, OCCASIONAL: 1, DORMANT: 0 },
};

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

// members: [{ id, monthly: [kg × config.months, oldest first, latest complete month last] }]
export function segmentMembers(members, config = DEFAULT_CONFIG) {
  const base = members.map((m) => {
    const monthly = m.monthly.map(Number);
    const lastIdx = monthly.findLastIndex((kg) => kg > 0);
    return {
      id: m.id,
      frequency: monthly.filter((kg) => kg > 0).length,
      totalKg: round2(monthly.reduce((s, kg) => s + kg, 0)),
      recency: lastIdx === -1 ? null : monthly.length - 1 - lastIdx,
    };
  });

  // Volume rank among delivering members: share of them with strictly less kg.
  const totals = base.filter((b) => b.totalKg > 0).map((b) => b.totalKg).sort((a, b) => a - b);
  const volumeRank = (kg) => {
    if (kg <= 0) return 0;
    if (totals.length < 2) return 1;
    let below = 0;
    while (below < totals.length && totals[below] < kg) below++;
    return below / (totals.length - 1);
  };

  return base.map((b) => {
    const rank = volumeRank(b.totalKg);
    const n = config.months;
    const w = config.score;
    const score = round1(
      (w.frequency * b.frequency) / n + w.volume * rank + (b.recency == null ? 0 : w.recency * (1 - b.recency / n))
    );
    let segment;
    if (b.recency == null || b.recency >= config.dormantAfterMonths) segment = "DORMANT";
    else if (b.frequency >= config.core.minMonths && rank >= config.core.minVolumeRank) segment = "CORE";
    else if (b.frequency >= config.steady.minMonths) segment = "STEADY";
    else segment = "OCCASIONAL";
    return { ...b, volumeRank: round2(rank), score, segment };
  });
}

// Splits a budget by segment weight: every farmer in a segment gets the same share,
// and a barangay gets the sum of its farmers' shares.
// rows: [{ barangay, segment }]
export function allocateBudget(budget, rows, weights = DEFAULT_CONFIG.budgetWeights) {
  const totalWeight = rows.reduce((s, r) => s + (weights[r.segment] ?? 0), 0);
  const unit = totalWeight > 0 ? budget / totalWeight : 0;
  const perFarmer = Object.fromEntries(SEGMENTS.map((s) => [s, round2(unit * (weights[s] ?? 0))]));

  const byName = new Map();
  for (const r of rows) {
    const b = byName.get(r.barangay) ?? { barangay: r.barangay, counts: Object.fromEntries(SEGMENTS.map((s) => [s, 0])), weight: 0 };
    b.counts[r.segment] += 1;
    b.weight += weights[r.segment] ?? 0;
    byName.set(r.barangay, b);
  }
  // shortcut: each amount is rounded on its own, so the total can be off by a few centavos; fine for a planning figure.
  const byBarangay = [...byName.values()]
    .map((b) => ({ ...b, amount: round2(unit * b.weight) }))
    .sort((a, b) => b.amount - a.amount || a.barangay.localeCompare(b.barangay));

  return { budget, totalWeight, weights, perFarmer, byBarangay };
}

const kgf = (n) => `${Math.round(n).toLocaleString("en-US")} kg`;
const LABEL = { CORE: "Core", STEADY: "Steady", OCCASIONAL: "Occasional", DORMANT: "Dormant" };

// One member's segmentation, step by step, in the shape <ShowComputation /> renders.
export function explainSegment(name, s, window, config = DEFAULT_CONFIG) {
  const n = config.months;
  const w = config.score;
  const recencyPts = s.recency == null ? 0 : round1(w.recency * (1 - s.recency / n));
  const rule =
    s.segment === "DORMANT"
      ? s.recency == null
        ? "No deliveries in the 12 months"
        : `Last delivery ${s.recency} months ago (${config.dormantAfterMonths} or more → Dormant)`
      : s.segment === "CORE"
        ? `Delivered ${s.frequency} months (≥ ${config.core.minMonths}) and volume rank ${s.volumeRank} (top third)`
        : s.segment === "STEADY"
          ? `Delivered ${s.frequency} months (≥ ${config.steady.minMonths}), not Core`
          : `Delivered ${s.frequency} months (under ${config.steady.minMonths}), still delivering`;
  return {
    title: `Farmer segment — ${name}`,
    description: `Based on deliveries from ${window.from} to ${window.to} (the last ${n} complete months; the current month is excluded until it ends).`,
    steps: [
      { label: "Frequency", formula: "months with at least one delivery", substitution: `${s.frequency} of ${n} months`, result: `${s.frequency}` },
      {
        label: "Volume rank",
        formula: "share of delivering members with less kg (0 = least, 1 = most)",
        substitution: `${kgf(s.totalKg)} in ${n} months`,
        result: `${s.volumeRank}`,
      },
      {
        label: "Recency",
        formula: "months since the last delivery",
        substitution: s.recency == null ? "no delivery in the window" : `${s.recency} month(s)`,
        result: s.recency == null ? "—" : `${s.recency}`,
      },
      {
        label: "Priority score",
        formula: `${w.frequency} × frequency/${n} + ${w.volume} × volume rank + ${w.recency} × (1 − recency/${n})`,
        substitution: `${w.frequency} × ${s.frequency}/${n} + ${w.volume} × ${s.volumeRank} + ${recencyPts}`,
        result: `${s.score}`,
      },
      { label: "Segment", formula: "Dormant → Core → Steady → Occasional, first rule that fits", substitution: rule, result: LABEL[s.segment] },
    ],
    result: { label: "Segment", value: `${LABEL[s.segment]} · score ${s.score}` },
  };
}

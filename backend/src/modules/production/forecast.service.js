import prisma from "../../config/db.js";
import { forecast, monthlySeries, addMonths, explainForecast } from "./forecast.js";
import { analyzeTrend, explainTrend } from "./trend.js";

// Monthly kg per barangay, all history. Aggregates only, so MAO may read it.
async function monthlyRows() {
  const rows = await prisma.$queryRaw`
    SELECT DATE_FORMAT(d.delivery_date, '%Y-%m') AS month,
           m.barangay_id AS barangayId,
           COALESCE(SUM(d.weight_kg), 0) AS kg
    FROM rubber_deliveries d
    JOIN members m ON m.id = d.member_id
    GROUP BY month, barangayId
  `;
  return rows.map((r) => ({ month: r.month, barangayId: r.barangayId == null ? null : Number(r.barangayId), kg: Number(r.kg) }));
}

// The current month is still being delivered, so only months before it are
// learned from; its kg so far is reported separately.
function months(now = new Date()) {
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  return { current, lastComplete: addMonths(current, -1) };
}

export async function productionForecast() {
  const rows = await monthlyRows();
  const { current, lastComplete } = months();

  const series = monthlySeries(rows, lastComplete);
  const coop = forecast(series);

  const names = new Map((await prisma.barangay.findMany({ select: { id: true, name: true } })).map((b) => [b.id, b.name]));
  const barangayIds = [...new Set(rows.map((r) => r.barangayId))];
  const byBarangay = barangayIds
    .map((id) => {
      const s = monthlySeries(rows.filter((r) => r.barangayId === id), lastComplete);
      const f = forecast(s, 1);
      return {
        barangay: id == null ? "No barangay" : names.get(id) ?? `#${id}`,
        lastMonthKg: s.length ? s[s.length - 1].kg : 0,
        nextMonth: f.status === "OK" ? f.predictions[0] : null,
        direction: f.status === "OK" ? f.trend.direction : null,
        monthsAvailable: s.length,
      };
    })
    .sort((a, b) => (b.nextMonth?.kg ?? -1) - (a.nextMonth?.kg ?? -1) || b.lastMonthKg - a.lastMonthKg);

  return {
    ...coop,
    history: series,
    currentMonth: { month: current, kgSoFar: rows.filter((r) => r.month === current).reduce((s, r) => s + r.kg, 0) },
    byBarangay,
  };
}

export async function explainProductionForecast() {
  const rows = await monthlyRows();
  const series = monthlySeries(rows, months().lastComplete);
  return explainForecast(series, forecast(series));
}

// Production trend, last 2 years (Sir Bustillo #4). Aggregates only, so MAO may read it.
export async function productionTrend() {
  return analyzeTrend(await monthlyRows(), months().current);
}

export async function explainProductionTrend() {
  return explainTrend(analyzeTrend(await monthlyRows(), months().current));
}

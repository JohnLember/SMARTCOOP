import prisma from "../../config/db.js";
import { badRequest, conflict, notFound } from "../../utils/httpError.js";
import { logActivity } from "../../utils/activityLog.js";
import { forecast, addMonths, explainForecast } from "../production/forecast.js";
import { productionForecast } from "../production/forecast.service.js";
import { priceSeries } from "./price.js";

const peso = (n) => `₱${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function months(now = new Date()) {
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  return { current, lastComplete: addMonths(current, -1) };
}

// Pesos paid and kg per month, all deliveries. Aggregates only.
async function deliveryRows() {
  const rows = await prisma.$queryRaw`
    SELECT DATE_FORMAT(delivery_date, '%Y-%m') AS month, SUM(weight_kg) AS kg, SUM(total_amount) AS amount, COUNT(*) AS n
    FROM rubber_deliveries
    GROUP BY month
  `;
  return rows.map((r) => ({ month: r.month, kg: Number(r.kg), amount: Number(r.amount), n: Number(r.n) }));
}

async function entryRows() {
  return (await prisma.rubberPrice.findMany({ orderBy: { month: "asc" } })).map((e) => ({ id: e.id, month: e.month, price: Number(e.pricePerKg), note: e.note }));
}

// Every month from the first price on record to the current one, newest first, with
// where its price comes from and the staff entry for it if there is one.
export async function history() {
  const [rows, entries] = await Promise.all([deliveryRows(), entryRows()]);
  const { current } = months();
  const byMonth = new Map(rows.map((r) => [r.month, r]));
  const entryOf = new Map(entries.map((e) => [e.month, e]));
  const list = priceSeries(rows, entries, current).map((p) => ({
    ...p,
    deliveries: byMonth.get(p.month)?.n ?? 0,
    kg: Math.round(byMonth.get(p.month)?.kg ?? 0),
    entry: entryOf.get(p.month) ?? null,
    isCurrent: p.month === current,
  }));
  return { current, months: list.reverse() };
}

async function assertNoDeliveries(month) {
  const r = (await deliveryRows()).find((x) => x.month === month);
  if (r) throw badRequest(`${month} already has ${r.n} recorded deliveries (average ${peso(r.amount / r.kg)}/kg), which the forecast uses. Enter prices only for months without deliveries.`);
}

export async function create({ month, pricePerKg, note }, actorId) {
  if (month >= months().current) throw badRequest("Enter past months only; this month's price comes from its deliveries.");
  await assertNoDeliveries(month);
  if (await prisma.rubberPrice.findUnique({ where: { month } })) throw conflict(`${month} already has a price. Edit it instead.`);
  const saved = await prisma.rubberPrice.create({ data: { month, pricePerKg, note: note || null } });
  await logActivity(actorId, `Entered rubber price ${peso(pricePerKg)}/kg for ${month}`);
  return saved;
}

export async function update(id, { pricePerKg, note }, actorId) {
  const existing = await prisma.rubberPrice.findUnique({ where: { id } });
  if (!existing) throw notFound("Price entry not found");
  const saved = await prisma.rubberPrice.update({ where: { id }, data: { pricePerKg, note: note || null } });
  await logActivity(actorId, `Changed rubber price for ${existing.month} to ${peso(pricePerKg)}/kg`);
  return saved;
}

export async function remove(id, actorId) {
  const existing = await prisma.rubberPrice.findUnique({ where: { id } });
  if (!existing) throw notFound("Price entry not found");
  await prisma.rubberPrice.delete({ where: { id } });
  await logActivity(actorId, `Deleted rubber price entry for ${existing.month}`);
}

const OPTS = { field: "price", decimals: 2 };
const EXPLAIN = {
  title: "Rubber price forecast",
  field: "price",
  fmt: peso,
  unit: "pesos",
  what: "monthly average buying prices",
  recorded: "prices (from deliveries or entered on the Rubber Prices page)",
};

async function series() {
  const [rows, entries] = await Promise.all([deliveryRows(), entryRows()]);
  const { current, lastComplete } = months();
  const thisMonth = rows.find((r) => r.month === current);
  return {
    series: priceSeries(rows, entries, lastComplete),
    currentMonth: { month: current, price: thisMonth ? Math.round((thisMonth.amount / thisMonth.kg) * 100) / 100 : null },
  };
}

// Aggregates only, so MAO may read it.
export async function priceForecast() {
  const { series: s, currentMonth } = await series();
  const f = forecast(s, 3, OPTS);
  let outlook = null;
  if (f.status === "OK") {
    const y = await productionForecast();
    const kg = y.status === "OK" ? y.predictions[0].kg : null;
    if (kg != null) outlook = { month: f.predictions[0].month, kg, price: f.predictions[0].price, value: Math.round(kg * f.predictions[0].price) };
  }
  return { ...f, history: s.map(({ month, price, source }) => ({ month, price, source })), currentMonth, outlook };
}

export async function explainPriceForecast() {
  const { series: s } = await series();
  return explainForecast(s, forecast(s, 3, OPTS), EXPLAIN);
}

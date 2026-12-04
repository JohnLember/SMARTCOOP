import prisma from "../../config/db.js";
import { notFound } from "../../utils/httpError.js";
import { addMonths } from "../production/forecast.js";
import { DEFAULT_CONFIG, SEGMENTS, segmentMembers, allocateBudget, explainSegment } from "./segmentation.js";

// Computed on every read from the deliveries table, so segments are always current
// with no stored copy to refresh. Thresholds are tunable via app_settings "segmentation".
export async function getConfig() {
  const v = (await prisma.appSetting.findUnique({ where: { key: "segmentation" } }))?.value;
  if (!v) return DEFAULT_CONFIG;
  return {
    ...DEFAULT_CONFIG,
    ...v,
    core: { ...DEFAULT_CONFIG.core, ...(v.core ?? {}) },
    steady: { ...DEFAULT_CONFIG.steady, ...(v.steady ?? {}) },
    score: { ...DEFAULT_CONFIG.score, ...(v.score ?? {}) },
    budgetWeights: { ...DEFAULT_CONFIG.budgetWeights, ...(v.budgetWeights ?? {}) },
  };
}

// The last `months` complete months; the current month is excluded until it ends.
function windowFor(months, now = new Date()) {
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const list = Array.from({ length: months }, (_, i) => addMonths(current, i - months));
  return { from: list[0], to: list.at(-1), list, current };
}

// Active members with their segment. Full rows (names, kg) are for staff only.
async function compute() {
  const config = await getConfig();
  const window = windowFor(config.months);
  const [members, rows] = await Promise.all([
    prisma.member.findMany({
      where: { status: "ACTIVE" },
      select: { id: true, memberNo: true, firstName: true, lastName: true, membershipType: true, barangay: { select: { name: true } } },
    }),
    prisma.$queryRaw`
      SELECT d.member_id AS memberId, DATE_FORMAT(d.delivery_date, '%Y-%m') AS month, SUM(d.weight_kg) AS kg
      FROM rubber_deliveries d
      WHERE d.delivery_date >= ${`${window.from}-01`} AND d.delivery_date < ${`${window.current}-01`}
      GROUP BY memberId, month
    `,
  ]);
  const kg = new Map(rows.map((r) => [`${Number(r.memberId)}|${r.month}`, Number(r.kg)]));
  const segs = segmentMembers(
    members.map((m) => ({ id: m.id, monthly: window.list.map((month) => kg.get(`${m.id}|${month}`) ?? 0) })),
    config
  );
  const byId = new Map(segs.map((s) => [s.id, s]));
  const list = members
    .map((m) => ({
      id: m.id,
      memberNo: m.memberNo,
      name: `${m.firstName} ${m.lastName}`,
      membershipType: m.membershipType,
      barangay: m.barangay?.name ?? "No barangay",
      ...byId.get(m.id),
    }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return { config, window: { from: window.from, to: window.to }, list };
}

function summarize(list) {
  const totalKg = list.reduce((s, m) => s + m.totalKg, 0);
  const segments = Object.fromEntries(
    SEGMENTS.map((s) => {
      const inSeg = list.filter((m) => m.segment === s);
      const kg = inSeg.reduce((t, m) => t + m.totalKg, 0);
      return [s, { count: inSeg.length, kg: Math.round(kg), kgShare: totalKg ? Math.round((kg / totalKg) * 1000) / 10 : 0 }];
    })
  );
  const byName = new Map();
  for (const m of list) {
    const b = byName.get(m.barangay) ?? { barangay: m.barangay, ...Object.fromEntries(SEGMENTS.map((s) => [s, 0])), total: 0 };
    b[m.segment] += 1;
    b.total += 1;
    byName.set(m.barangay, b);
  }
  const byBarangay = [...byName.values()].sort((a, b) => b.CORE - a.CORE || b.STEADY - a.STEADY || a.barangay.localeCompare(b.barangay));
  return { members: list.length, segments, byBarangay };
}

// Staff: every member ranked, plus the summary.
export async function list() {
  const { window, list } = await compute();
  return { window, ...summarize(list), list };
}

// Aggregate only (no names), so MAO may read it.
export async function summary() {
  const { window, list } = await compute();
  return { window, ...summarize(list) };
}

// Aggregate only (per segment and per barangay), so MAO may read it.
export async function allocation({ budget, barangayId }) {
  const { config, window, list } = await compute();
  let rows = list;
  if (barangayId) {
    const b = await prisma.barangay.findUnique({ where: { id: barangayId } });
    if (!b) throw notFound("Barangay not found");
    rows = list.filter((m) => m.barangay === b.name);
  }
  return { window, ...allocateBudget(budget, rows, config.budgetWeights) };
}

export async function explain(memberId) {
  const { config, window, list } = await compute();
  const m = list.find((x) => x.id === memberId);
  if (!m) throw notFound("Active member not found");
  return explainSegment(m.name, m, window, config);
}

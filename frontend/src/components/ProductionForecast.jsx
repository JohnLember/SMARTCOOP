import { useEffect, useState } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, ChartLine, ChevronDown, ChevronUp } from "lucide-react";
import { ComposedChart, Line, Area, XAxis, YAxis, Tooltip, Legend, CartesianGrid, ResponsiveContainer } from "recharts";
import api from "../lib/api";
import { Badge, Card, EmptyState, TextSkeleton } from "./ui";
import ShowComputation from "./ShowComputation";

// Rubber yield prediction (panel comment, Sir Bustillo #1): actual monthly kg,
// the next 3 months predicted with a likely range, and next month per barangay.
// Shown on the staff and MAO dashboards; the math is in backend production/forecast.js.

const kg = (n) => `${Math.round(n).toLocaleString()} kg`;
const TOOLTIP_STYLE = { borderRadius: 8, borderColor: "#EAEAEA", fontSize: 13 };
const TREND = {
  UP: { label: "Rising", color: "green", Icon: ArrowUpRight },
  DOWN: { label: "Falling", color: "red", Icon: ArrowDownRight },
  STEADY: { label: "Steady", color: "slate", Icon: ArrowRight },
};

export function TrendBadge({ direction, label: text }) {
  if (!direction) return <span className="text-[#A3A29E]">—</span>;
  const { label, color, Icon } = TREND[direction];
  const shown = text ?? label;
  return (
    <Badge color={color}>
      <Icon size={12} aria-hidden="true" /> {shown}
    </Badge>
  );
}

export default function ProductionForecast() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api.get("/production/forecast").then((res) => setData(res.data)).catch(() => setFailed(true));
  }, []);

  if (failed) return null;

  const ok = data?.status === "OK";
  // The predicted line starts at the last actual month so the two lines join.
  const last = data?.history.at(-1);
  const chart = data
    ? [
        ...data.history.map((p) => ({ month: p.month, actual: p.kg, ...(ok && p === last && { predicted: p.kg, range: [p.kg, p.kg] }) })),
        ...(ok ? data.predictions.map((p) => ({ month: p.month, predicted: p.kg, range: [p.low, p.high] })) : []),
      ]
    : [];

  return (
    <Card className="mt-4">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="font-mono-meta text-[11px] uppercase tracking-[0.14em] text-[#5F5E5A]">Prediction</p>
          <h3 className="mt-1 font-semibold text-[#2F3437]">Rubber yield forecast (kg)</h3>
          {ok && (
            <p className="mt-1 text-sm text-[#787774]">
              Next month: <span className="font-semibold text-[#2F3437]">{kg(data.predictions[0].kg)}</span> (likely{" "}
              {kg(data.predictions[0].low)} to {kg(data.predictions[0].high)}) · <TrendBadge direction={data.trend.direction} />{" "}
              {data.method === "SEASONAL" ? "· adjusted for season" : ""}
            </p>
          )}
        </div>
        <ShowComputation url="/production/forecast/explain" label="How it's computed" variant="secondary" className="shrink-0" />
      </div>

      {!data ? (
        <TextSkeleton />
      ) : !ok ? (
        <EmptyState
          icon={ChartLine}
          title={`Not enough history yet: ${data.monthsAvailable} of ${data.monthsNeeded} complete months`}
          hint={`The forecast appears once ${data.monthsNeeded} complete months of deliveries are recorded. This month so far: ${kg(data.currentMonth.kgSoFar)}.`}
        />
      ) : (
        <ResponsiveContainer width="100%" height={260}>
          <ComposedChart data={chart}>
            <CartesianGrid strokeDasharray="3 3" stroke="#EAEAEA" />
            <XAxis dataKey="month" fontSize={12} stroke="#A3A29E" />
            <YAxis fontSize={12} stroke="#A3A29E" />
            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => (Array.isArray(v) ? `${kg(v[0])} – ${kg(v[1])}` : kg(v))} />
            <Legend />
            <Area dataKey="range" name="Likely range" fill="#346538" fillOpacity={0.12} stroke="none" />
            <Line dataKey="actual" name="Actual" stroke="#346538" strokeWidth={2.5} dot={{ r: 3, fill: "#346538" }} />
            <Line dataKey="predicted" name="Predicted" stroke="#346538" strokeWidth={2} strokeDasharray="6 4" dot={{ r: 3, fill: "#fff" }} />
          </ComposedChart>
        </ResponsiveContainer>
      )}

      {data && data.byBarangay.length > 0 && <BarangayRanking rows={data.byBarangay} />}
    </Card>
  );
}

const TOP = 10;

// Ranked bars, top 10 in two columns of 5 (ranks run down the left, then the right),
// with a toggle for the rest. The backend already sorts by predicted kg.
function BarangayRanking({ rows }) {
  const [showAll, setShowAll] = useState(false);
  const total = rows.reduce((s, b) => s + (b.nextMonth?.kg ?? 0), 0);
  const max = rows[0].nextMonth?.kg ?? 0;
  const shown = showAll ? rows : rows.slice(0, TOP);
  const half = Math.ceil(shown.length / 2);
  const rest = rows.slice(TOP);
  const restKg = rest.reduce((s, b) => s + (b.nextMonth?.kg ?? 0), 0);
  const pct = (n) => (total ? `${Math.round((n / total) * 100)}%` : "");

  const item = (b, rank) => {
    const trend = b.direction && TREND[b.direction];
    return (
      <li key={b.barangay} className="border-b border-[#F2F1ED] py-1.5 text-sm" title={`Last month ${kg(b.lastMonthKg)}`}>
        <div className="flex items-baseline justify-between gap-2">
          <span className="min-w-0 truncate">
            <span className="tabular inline-block w-6 text-[#A3A29E]">{rank}</span>
            {b.barangay}
            {trend && <trend.Icon size={13} className="ml-1 inline text-[#A3A29E]" aria-label={trend.label} />}
          </span>
          {b.nextMonth ? (
            <span className="tabular shrink-0">
              <span className="font-semibold text-[#2F3437]">{kg(b.nextMonth.kg)}</span>{" "}
              <span className="text-[#A3A29E]">{pct(b.nextMonth.kg)}</span>
            </span>
          ) : (
            <span className="shrink-0 text-[#A3A29E]">needs 3 months</span>
          )}
        </div>
        <div className="ml-6 mt-1 h-2 rounded bg-[#F2F1ED]">
          {b.nextMonth && max > 0 && (
            <div className="h-2 rounded bg-[#346538]" style={{ width: `${Math.max(2, (b.nextMonth.kg / max) * 100)}%` }} />
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="mt-5">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-[#2F3437]">Next month by barangay</h4>
        {total > 0 && <span className="tabular text-xs text-[#787774]">Total predicted {kg(total)}</span>}
      </div>
      <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
        <ul>{shown.slice(0, half).map((b, i) => item(b, i + 1))}</ul>
        <ul>{shown.slice(half).map((b, i) => item(b, half + i + 1))}</ul>
      </div>
      {!showAll && rest.length > 0 && (
        <p className="tabular mt-2 text-sm text-[#787774]">
          + {rest.length} more barangays{restKg > 0 && ` · ${kg(restKg)} (${pct(restKg)})`}
        </p>
      )}
      {rest.length > 0 && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="focus-ring mt-2 inline-flex items-center gap-1 rounded text-sm font-medium text-(--brand) hover:underline"
        >
          {showAll ? `Show top ${TOP}` : `Show all ${rows.length} barangays`}
          {showAll ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { ChartLine } from "lucide-react";
import { ComposedChart, LineChart, Line, XAxis, YAxis, Tooltip, Legend, CartesianGrid, ResponsiveContainer } from "recharts";
import api from "../lib/api";
import { Card, EmptyState, TextSkeleton } from "./ui";
import ShowComputation from "./ShowComputation";
import { TrendBadge } from "./ProductionForecast";

// Production trend, last 2 years (panel comment, Sir Bustillo #4): growing or
// declining? Monthly or yearly view; the math is in backend production/trend.js.
// Shown on the staff and MAO dashboards (aggregates only).

const kg = (n) => `${Math.round(n).toLocaleString()} kg`;
const TOOLTIP_STYLE = { borderRadius: 8, borderColor: "#EAEAEA", fontSize: 13 };
const WORD = { UP: "Growing", DOWN: "Declining", STEADY: "Steady" };
const VIEWS = [
  { key: "monthly", label: "Monthly" },
  { key: "yearly", label: "Yearly" },
];
// Newest year darkest; the year before in amber so the two being compared stand apart.
const yearColor = (i, n) => (i === n - 1 ? "#346538" : i === n - 2 ? "#B9701F" : "#A3A29E");
const signed = (pct) => `${pct > 0 ? "+" : ""}${pct}%`;
const monthName = (m) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });

export default function ProductionTrend({ className = "" }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState("monthly");

  useEffect(() => {
    api.get("/production/trend").then((res) => setData(res.data)).catch(() => setFailed(true));
  }, []);

  if (failed) return null;

  const yoy = data?.yoy;
  const same = data?.yearly.sameMonths;
  const years = data?.yearly.years ?? [];

  return (
    <Card className={className}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-[14rem] flex-1">
          <p className="font-mono-meta text-[11px] uppercase tracking-[0.14em] text-[#5F5E5A]">Trend</p>
          <h3 className="mt-1 font-semibold text-[#2F3437]">
            {view === "monthly" ? "Monthly rubber production (kg) · last 2 years" : "Rubber production by year (kg)"}
          </h3>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[var(--radius-control)] border border-[var(--line)] p-1" role="group" aria-label="Chart view">
            {VIEWS.map((v) => (
              <button
                key={v.key}
                type="button"
                aria-pressed={view === v.key}
                onClick={() => setView(v.key)}
                className={`focus-ring touch-target rounded-[6px] px-3 py-1.5 text-sm font-medium ${
                  view === v.key ? "bg-[var(--brand)] text-white" : "text-[var(--ink-muted)] hover:bg-[var(--sunken)]"
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
          <ShowComputation url="/production/trend/explain" label="How it's computed" variant="secondary" />
        </div>
      </div>
      <div className="mb-4">
        {data && view === "monthly" && (
          <p className="mt-1 text-sm text-[#787774]">
            {yoy ? (
              <>
                <TrendBadge direction={yoy.direction} label={WORD[yoy.direction]} />{" "}
                <span className="font-semibold text-[#2F3437]">{signed(yoy.pct)}</span> vs the previous 12 months ({kg(yoy.kg)} vs{" "}
                {kg(yoy.prevKg)}, {monthName(yoy.recent.from)} – {monthName(yoy.recent.to)})
              </>
            ) : (
              "Needs 24 months of deliveries to say whether production is growing or declining."
            )}
          </p>
        )}
        {data && view === "yearly" && (
          <p className="mt-1 text-sm text-[#787774]">
            {same ? (
              <>
                <TrendBadge direction={same.direction} label={WORD[same.direction]} />{" "}
                <span className="font-semibold text-[#2F3437]">{same.year} so far vs the same months of {same.prevYear}: {signed(same.pct)}</span> (
                {same.months}: {kg(same.kg)} vs {kg(same.prevKg)})
              </>
            ) : (
              "Needs a full previous year of deliveries to compare the same months."
            )}
          </p>
        )}
      </div>

      {!data ? (
        <TextSkeleton />
      ) : data.monthly.length === 0 ? (
        <EmptyState
          icon={ChartLine}
          title="No deliveries recorded yet"
          hint="The trend fills in as deliveries are recorded in Loading & Deliveries."
          className="h-[240px]"
        />
      ) : view === "monthly" ? (
        <ResponsiveContainer width="100%" height={260}>
          <ComposedChart data={data.monthly}>
            <CartesianGrid strokeDasharray="3 3" stroke="#EAEAEA" />
            <XAxis dataKey="month" fontSize={12} stroke="#A3A29E" />
            <YAxis fontSize={12} stroke="#A3A29E" tickFormatter={(v) => v.toLocaleString()} />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(v, name) => [kg(v), name]}
              labelFormatter={(m) => `${monthName(m)}${m === data.current ? " (so far)" : ""}`}
            />
            <Legend />
            <Line type="monotone" dataKey="kg" name="kg delivered" stroke="#346538" strokeWidth={2.5} dot={{ r: 3, fill: "#346538" }} />
            <Line type="monotone" dataKey="avg3" name="3-month average" stroke="#8AA88C" strokeWidth={2} strokeDasharray="6 4" dot={false} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>
      ) : (
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={data.yearly.byMonth}>
            <CartesianGrid strokeDasharray="3 3" stroke="#EAEAEA" />
            <XAxis dataKey="label" fontSize={12} stroke="#A3A29E" />
            <YAxis fontSize={12} stroke="#A3A29E" tickFormatter={(v) => v.toLocaleString()} />
            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v, name) => [kg(v), name]} />
            <Legend />
            {years.map((y, i) => (
              <Line
                key={y}
                type="monotone"
                dataKey={String(y)}
                name={String(y)}
                stroke={yearColor(i, years.length)}
                strokeWidth={i === years.length - 1 ? 2.5 : 2}
                strokeDasharray={i < years.length - 2 ? "4 4" : undefined}
                dot={{ r: 3, fill: yearColor(i, years.length) }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      )}
      {data && view === "yearly" && data.yearly.years.length > 0 && (
        <p className="mt-2 text-xs text-[#787774]">Complete months only; this month is added when it ends.</p>
      )}
    </Card>
  );
}

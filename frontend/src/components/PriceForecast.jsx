import { useEffect, useState } from "react";
import { ChartLine } from "lucide-react";
import { ComposedChart, Line, Area, XAxis, YAxis, Tooltip, Legend, CartesianGrid, ResponsiveContainer } from "recharts";
import api from "../lib/api";
import { Card, EmptyState, TextSkeleton } from "./ui";
import ShowComputation from "./ShowComputation";
import { TrendBadge } from "./ProductionForecast";

// Rubber price forecast (panel comment, Sir Bustillo #3): monthly average buying
// price, the next 3 months predicted, and whether it is rising or falling. Same
// engine as the yield forecast (backend production/forecast.js).

const peso = (n) => `₱${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const TOOLTIP_STYLE = { borderRadius: 8, borderColor: "#EAEAEA", fontSize: 13 };

export default function PriceForecast() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api.get("/prices/forecast").then((res) => setData(res.data)).catch(() => setFailed(true));
  }, []);

  if (failed) return null;

  const ok = data?.status === "OK";
  const last = data?.history.at(-1);
  const chart = data
    ? [
        ...data.history.map((p) => ({ month: p.month, actual: p.price, ...(ok && p === last && { predicted: p.price, range: [p.price, p.price] }) })),
        ...(ok ? data.predictions.map((p) => ({ month: p.month, predicted: p.price, range: [p.low, p.high] })) : []),
      ]
    : [];
  const next = ok ? data.predictions[0] : null;

  return (
    <Card className="mt-4">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="font-mono-meta text-[11px] uppercase tracking-[0.14em] text-[#5F5E5A]">Prediction</p>
          <h3 className="mt-1 font-semibold text-[#2F3437]">Rubber price forecast (₱ per kg)</h3>
          {ok && (
            <p className="mt-1 text-sm text-[#787774]">
              Next month: <span className="font-semibold text-[#2F3437]">{peso(next.price)}</span> (likely {peso(next.low)} to{" "}
              {peso(next.high)}) · <TrendBadge direction={data.trend.direction} /> {data.trend.pctPerMonth > 0 ? "+" : ""}
              {data.trend.pctPerMonth}% a month
              {data.currentMonth.price != null && <> · this month so far {peso(data.currentMonth.price)}</>}
            </p>
          )}
          {data?.outlook && (
            <p className="mt-1 text-sm text-[#787774]">
              Expected value of next month's deliveries:{" "}
              <span className="font-semibold text-[#2F3437]">{peso(data.outlook.value)}</span> ({data.outlook.kg.toLocaleString()} kg ×{" "}
              {peso(data.outlook.price)})
            </p>
          )}
        </div>
        <ShowComputation url="/prices/forecast/explain" label="How it's computed" variant="secondary" className="shrink-0" />
      </div>

      {!data ? (
        <TextSkeleton />
      ) : !ok ? (
        <EmptyState
          icon={ChartLine}
          title={`Not enough price history yet: ${data.monthsAvailable} of ${data.monthsNeeded} complete months`}
          hint="Add the coop's past monthly buying prices on the Rubber Prices page, or wait for more months of deliveries."
        />
      ) : (
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={chart}>
            <CartesianGrid strokeDasharray="3 3" stroke="#EAEAEA" />
            <XAxis dataKey="month" fontSize={12} stroke="#A3A29E" />
            <YAxis fontSize={12} stroke="#A3A29E" domain={["auto", "auto"]} tickFormatter={(v) => `₱${v}`} />
            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v) => (Array.isArray(v) ? `${peso(v[0])} – ${peso(v[1])}` : peso(v))} />
            <Legend />
            <Area dataKey="range" name="Likely range" fill="#B9701F" fillOpacity={0.14} stroke="none" />
            <Line dataKey="actual" name="Actual" stroke="#B9701F" strokeWidth={2.5} dot={{ r: 3, fill: "#B9701F" }} />
            <Line dataKey="predicted" name="Predicted" stroke="#B9701F" strokeWidth={2} strokeDasharray="6 4" dot={{ r: 3, fill: "#fff" }} />
          </ComposedChart>
        </ResponsiveContainer>
      )}
    </Card>
  );
}

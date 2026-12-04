import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import api, { apiError } from "../lib/api";
import { Badge, Card, DataTable, TextSkeleton } from "./ui";
import { SEGMENT, SEGMENTS, peso } from "../lib/segments";

// Farmer segmentation (panel comment, Sir Bustillo #2): shared pieces for the staff
// Farmer segments page and the MAO dashboard. The rules live in backend
// segments/segmentation.js.

export function SegmentBadge({ segment }) {
  return <Badge color={SEGMENT[segment].color}>{SEGMENT[segment].label}</Badge>;
}

const TOP = 10;

// Suggested split of a budget across barangays by segment weight. Aggregate only,
// so MAO sees it too. `onResult` hands the allocation to a parent (per-farmer share).
export function BudgetSplit({ budget, barangayId, onResult }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let live = true;
    const params = { budget };
    if (barangayId) params.barangayId = barangayId;
    api
      .get("/segments/allocation", { params })
      .then((res) => {
        if (!live) return;
        setError("");
        setData(res.data);
        onResult?.(res.data);
      })
      .catch((err) => live && setError(apiError(err)));
    return () => {
      live = false;
    };
    // onResult is a parent callback; re-running on its identity would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [budget, barangayId]);

  if (error) return <p className="text-sm text-[#9F2F2D]">{error}</p>;
  if (!data) return <TextSkeleton />;

  const rows = showAll ? data.byBarangay : data.byBarangay.slice(0, TOP);
  return (
    <div>
      <p className="mb-2 text-sm text-[#787774]">
        Each farmer's share by segment (weights {SEGMENTS.map((s) => `${SEGMENT[s].label} ${data.weights[s]}`).join(", ")}):
      </p>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {SEGMENTS.map((s) => (
          <div key={s} className="rounded-lg bg-[#F7F6F3] px-3 py-2">
            <p className="text-xs text-[#787774]">{SEGMENT[s].label} farmer</p>
            <p className="tabular font-semibold text-[#2F3437]">{peso(data.perFarmer[s])}</p>
          </div>
        ))}
      </div>
      {data.totalWeight === 0 ? (
        <p className="text-sm text-[#787774]">No farmers in a priority segment here, so nothing is allocated.</p>
      ) : (
        <>
          <DataTable>
            <thead>
              <tr>
                <th className="px-4 py-2 font-medium">Barangay</th>
                {SEGMENTS.slice(0, 3).map((s) => (
                  <th key={s} className="px-4 py-2 text-right font-medium">{SEGMENT[s].label}</th>
                ))}
                <th className="px-4 py-2 text-right font-medium">Suggested amount</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.barangay}>
                  <td className="px-4 py-2">{b.barangay}</td>
                  {SEGMENTS.slice(0, 3).map((s) => (
                    <td key={s} className="tabular px-4 py-2 text-right">{b.counts[s]}</td>
                  ))}
                  <td className="tabular px-4 py-2 text-right font-semibold text-[#2F3437]">{peso(b.amount)}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          {data.byBarangay.length > TOP && (
            <ShowAllButton showAll={showAll} onToggle={() => setShowAll((v) => !v)} total={data.byBarangay.length} noun="barangays" />
          )}
        </>
      )}
    </div>
  );
}

function ShowAllButton({ showAll, onToggle, total, noun }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={showAll}
      className="focus-ring mt-2 inline-flex items-center gap-1 rounded text-sm font-medium text-[var(--brand)] hover:underline"
    >
      {showAll ? `Show top ${TOP}` : `Show all ${total} ${noun}`}
      {showAll ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
    </button>
  );
}

// Segment counts and per-barangay breakdown, no names (MAO dashboard).
export function SegmentSummary() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    api.get("/segments/summary").then((res) => setData(res.data)).catch(() => setFailed(true));
  }, []);

  if (failed) return null;
  const rows = data ? (showAll ? data.byBarangay : data.byBarangay.slice(0, TOP)) : [];

  return (
    <Card className="mt-4">
      <p className="font-mono-meta text-[11px] uppercase tracking-[0.14em] text-[#5F5E5A]">Segmentation</p>
      <h3 className="mt-1 font-semibold text-[#2F3437]">Farmer segments for budget allocation</h3>
      {!data ? (
        <TextSkeleton />
      ) : (
        <>
          <p className="mb-4 mt-1 text-sm text-[#787774]">
            {data.members} active farmers, by deliveries from {data.window.from} to {data.window.to}. Open a support program to see its suggested split.
          </p>
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {SEGMENTS.map((s) => (
              <div key={s} className="rounded-lg border border-[#EAEAEA] px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <SegmentBadge segment={s} />
                  <span className="text-xs text-[#A3A29E]">{SEGMENT[s].priority}</span>
                </div>
                <p className="tabular mt-1 text-xl font-semibold text-[#2F3437]">{data.segments[s].count}</p>
                <p className="text-xs text-[#787774]">{data.segments[s].kgShare}% of kg</p>
              </div>
            ))}
          </div>
          <DataTable>
            <thead>
              <tr>
                <th className="px-4 py-2 font-medium">Barangay</th>
                {SEGMENTS.map((s) => (
                  <th key={s} className="px-4 py-2 text-right font-medium">{SEGMENT[s].label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.barangay}>
                  <td className="px-4 py-2">{b.barangay}</td>
                  {SEGMENTS.map((s) => (
                    <td key={s} className="tabular px-4 py-2 text-right">{b[s]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </DataTable>
          {data.byBarangay.length > TOP && (
            <ShowAllButton showAll={showAll} onToggle={() => setShowAll((v) => !v)} total={data.byBarangay.length} noun="barangays" />
          )}
        </>
      )}
    </Card>
  );
}

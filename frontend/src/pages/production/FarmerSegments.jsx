import { useEffect, useState } from "react";
import { Link } from "react-router";
import api from "../../lib/api";
import { Button, Card, Input, Select, SearchInput, TableSkeleton, PageHeader, StatCard, DataTable, Pagination } from "../../components/ui";
import ShowComputation from "../../components/ShowComputation";
import { BudgetSplit, SegmentBadge } from "../../components/FarmerSegments";
import { SEGMENT, SEGMENTS, peso } from "../../lib/segments";
import { usePagination } from "../../lib/usePagination";

const PAGE_SIZES = [10, 20, 30, 50];
// Latest month in the window with a delivery: window end minus recency.
function lastMonth(to, r) {
  if (r == null) return "none in 12 months";
  const [y, m] = to.split("-").map(Number);
  return new Date(y, m - 1 - r, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

// Farmer segmentation (panel comment, Sir Bustillo #2): who to prioritize when
// support or budget is allocated. Staff see every member; MAO sees counts only.
export default function FarmerSegments() {
  const [data, setData] = useState(null);
  const [barangays, setBarangays] = useState([]);
  const [search, setSearch] = useState("");
  const [segment, setSegment] = useState("");
  const [barangay, setBarangay] = useState("");
  const [pageSize, setPageSize] = useState(10);
  const [form, setForm] = useState({ budget: "", barangayId: "" });
  const [split, setSplit] = useState(null); // the submitted { budget, barangayId }
  const [allocation, setAllocation] = useState(null);

  useEffect(() => {
    api.get("/segments").then((res) => setData(res.data));
    api.get("/barangays").then((res) => setBarangays(res.data));
  }, []);

  const q = search.trim().toLowerCase();
  const ranked = (data?.list ?? []).map((m, i) => ({ ...m, rank: i + 1 }));
  const filtered = ranked.filter(
    (m) =>
      (!segment || m.segment === segment) &&
      (!barangay || m.barangay === barangay) &&
      (!q || m.name.toLowerCase().includes(q) || m.memberNo.toLowerCase().includes(q))
  );
  const { page, setPage, pageCount, pageItems } = usePagination(filtered, pageSize);

  const splitBarangay = split?.barangayId ? barangays.find((b) => String(b.id) === split.barangayId)?.name : null;
  const shareOf = (m) => (allocation && (!splitBarangay || m.barangay === splitBarangay) ? allocation.perFarmer[m.segment] : null);

  function submitSplit(e) {
    e.preventDefault();
    setAllocation(null);
    setSplit({ budget: Number(form.budget), barangayId: form.barangayId });
  }

  return (
    <div>
      <PageHeader
        eyebrow="Production"
        title="Farmer segments"
        subtitle={
          data
            ? `Who to prioritize when support or budget is allocated, from deliveries ${data.window.from} to ${data.window.to} (the last 12 complete months). Updates by itself as deliveries are recorded.`
            : "Who to prioritize when support or budget is allocated."
        }
      />

      {!data ? (
        <TableSkeleton />
      ) : (
        <>
          <div className="stagger grid grid-cols-2 gap-4 lg:grid-cols-4">
            {SEGMENTS.map((s) => (
              <StatCard
                key={s}
                label={`${SEGMENT[s].label} · ${SEGMENT[s].priority}`}
                value={data.segments[s].count}
                hint={`${data.segments[s].kgShare}% of kg · ${SEGMENT[s].rule}`}
                accent={SEGMENT[s].accent}
                onClick={() => {
                  setSegment(segment === s ? "" : s);
                  setPage(1);
                }}
              />
            ))}
          </div>

          <Card className="mt-4">
            <h3 className="font-semibold text-[#2F3437]">Budget split</h3>
            <p className="mb-3 mt-1 text-sm text-[#787774]">
              Enter a budget to see how it divides across barangays and farmers by segment. Dormant farmers get no share.
            </p>
            <form onSubmit={submitSplit} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <Input
                label="Budget (₱)"
                type="number"
                min="1"
                step="0.01"
                value={form.budget}
                onChange={(e) => setForm({ ...form, budget: e.target.value })}
                required
              />
              <Select label="Barangays" value={form.barangayId} onChange={(e) => setForm({ ...form, barangayId: e.target.value })}>
                <option value="">All barangays</option>
                {barangays.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </Select>
              <Button type="submit">Suggest split</Button>
            </form>
            {split && (
              <div className="mt-4">
                <BudgetSplit budget={split.budget} barangayId={split.barangayId || undefined} onResult={setAllocation} />
              </div>
            )}
          </Card>

          <Card className="mt-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr_1fr_auto]">
              <SearchInput
                label="Search member"
                placeholder="Name or member no."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
              <Select label="Segment" value={segment} onChange={(e) => { setSegment(e.target.value); setPage(1); }}>
                <option value="">All segments</option>
                {SEGMENTS.map((s) => (
                  <option key={s} value={s}>{SEGMENT[s].label}</option>
                ))}
              </Select>
              <Select label="Barangay" value={barangay} onChange={(e) => { setBarangay(e.target.value); setPage(1); }}>
                <option value="">All barangays</option>
                {barangays.map((b) => (
                  <option key={b.id} value={b.name}>{b.name}</option>
                ))}
              </Select>
              <Select label="Rows" value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}>
                {PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </Select>
            </div>
          </Card>

          <Card className="mt-4 p-0">
            <DataTable>
              <thead>
                <tr>
                  <th className="px-4 py-3 text-right font-medium">Rank</th>
                  <th className="px-4 py-3 font-medium">Member</th>
                  <th className="px-4 py-3 font-medium">Barangay</th>
                  <th className="px-4 py-3 font-medium">Segment</th>
                  <th className="px-4 py-3 text-right font-medium">Months delivered</th>
                  <th className="px-4 py-3 text-right font-medium">kg (12 mo)</th>
                  <th className="px-4 py-3 font-medium">Latest month</th>
                  <th className="px-4 py-3 text-right font-medium">Score</th>
                  {allocation && <th className="px-4 py-3 text-right font-medium">Share</th>}
                  <th className="px-4 py-3 font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((m) => (
                  <tr key={m.id} className="hover:bg-[#F7F6F3]">
                    <td className="tabular px-4 py-3 text-right text-[#A3A29E]">{m.rank}</td>
                    <td className="px-4 py-3">
                      <Link to={`/members/${m.id}`} className="font-medium text-[#346538] hover:underline">{m.name}</Link>
                      <p className="tabular text-xs text-[#787774]">{m.memberNo}</p>
                    </td>
                    <td className="px-4 py-3 text-[#787774]">{m.barangay}</td>
                    <td className="px-4 py-3"><SegmentBadge segment={m.segment} /></td>
                    <td className="tabular px-4 py-3 text-right">{m.frequency}/12</td>
                    <td className="tabular px-4 py-3 text-right">{Math.round(m.totalKg).toLocaleString()}</td>
                    <td className="px-4 py-3 text-[#787774]">{lastMonth(data.window.to, m.recency)}</td>
                    <td className="tabular px-4 py-3 text-right font-semibold text-[#2F3437]">{m.score}</td>
                    {allocation && (
                      <td className="tabular px-4 py-3 text-right">{shareOf(m) == null ? "—" : peso(shareOf(m))}</td>
                    )}
                    <td className="px-4 py-3 text-right">
                      <ShowComputation url={`/segments/members/${m.id}/explain`} label="Why" />
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={allocation ? 10 : 9} className="px-4 py-10 text-center text-[#5F5E5A]">
                      No members match your filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </DataTable>
          </Card>
          <Pagination page={page} pageCount={pageCount} onPage={setPage} />
        </>
      )}
    </div>
  );
}

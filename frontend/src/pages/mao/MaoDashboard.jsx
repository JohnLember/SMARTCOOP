import { useEffect, useState } from "react";
import api, { apiError } from "../../lib/api";
import { toast } from "react-toastify";
import {
  Button,
  Card,
  Input,
  Select,
  Textarea,
  PageSkeleton,
  TextSkeleton,
  EmptyState,
  PageHeader,
  StatCard,
  Badge,
  Modal, DataTable
} from "../../components/ui";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { Scale, Users, Wallet, Boxes, Plus, AlertTriangle, Megaphone, ChartLine, ChartColumn } from "lucide-react";
import { formatDate } from "../../lib/format";
import ProductionForecast from "../../components/ProductionForecast";
import PriceForecast from "../../components/PriceForecast";
import { BudgetSplit, SegmentSummary } from "../../components/FarmerSegments";

const SEVERITY_COLOR = { LOW: "slate", MODERATE: "amber", HIGH: "red", CRITICAL: "red" };

export default function MaoDashboard() {
  const [stats, setStats] = useState(null);
  const [barangays, setBarangays] = useState([]);
  const [tags, setTags] = useState([]);
  const [programs, setPrograms] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);

  async function loadAll() {
    const [s, b, t, p, m] = await Promise.all([
      api.get("/mao/stats"),
      api.get("/barangays"),
      api.get("/mao/tags"),
      api.get("/mao/programs"),
      api.get("/mao/members"),
    ]);
    setStats(s.data);
    setBarangays(b.data);
    setTags(t.data);
    setPrograms(p.data);
    setMembers(m.data);
  }

  useEffect(() => {
    loadAll().finally(() => setLoading(false));
  }, []);

  if (loading) return <PageSkeleton variant="dashboard" />;

  return (
    <div>
      <PageHeader
        eyebrow="Municipal Agriculture Office"
        title="Production & support overview"
        subtitle="Live figures from the cooperative's deliveries, aggregated by barangay, plus the programs and area alerts the MAO manages directly."
      />

      {/* Stat cards */}
      <div className="stagger grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total volume (kg)" value={stats.totalVolumeKg.toLocaleString()} icon={Scale} />
        <StatCard label="Total value (₱)" value={stats.totalValue.toLocaleString()} icon={Wallet} accent="blue" />
        <StatCard label="Deliveries" value={stats.totalDeliveries.toLocaleString()} icon={Boxes} accent="amber" />
        <StatCard label="Active members" value={stats.activeMembers} icon={Users} accent="emerald" />
      </div>

      {/* Charts. With no deliveries yet, each says so in place instead of drawing
          empty axes under a separate banner. */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card>
          <p className="font-mono-meta text-[11px] uppercase tracking-[0.14em] text-[#5F5E5A]">Trend</p>
          <h3 className="mt-1 mb-4 font-semibold text-[#2F3437]">Monthly production (kg)</h3>
          {stats.totalDeliveries === 0 ? (
            <EmptyState
              icon={ChartLine}
              title="No deliveries recorded yet"
              hint="Monthly volume appears once the cooperative records its first delivery."
              className="h-[240px]"
            />
          ) : (
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={stats.monthlyTrend}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EAEAEA" />
              <XAxis dataKey="month" fontSize={12} stroke="#A3A29E" />
              <YAxis fontSize={12} stroke="#A3A29E" />
              <Tooltip contentStyle={{ borderRadius: 8, borderColor: "#EAEAEA", fontSize: 13 }} />
              <Line type="monotone" dataKey="totalKg" stroke="#346538" strokeWidth={2.5} dot={{ r: 3, fill: "#346538" }} />
            </LineChart>
          </ResponsiveContainer>
          )}
        </Card>
        <Card>
          <p className="font-mono-meta text-[11px] uppercase tracking-[0.14em] text-[#5F5E5A]">By barangay</p>
          <h3 className="mt-1 mb-4 font-semibold text-[#2F3437]">Production by barangay (kg)</h3>
          {stats.totalDeliveries === 0 ? (
            <EmptyState
              icon={ChartColumn}
              title="No production to compare yet"
              hint="Each barangay's volume shows here once deliveries come in."
              className="h-[240px]"
            />
          ) : (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={stats.byBarangay}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EAEAEA" />
              <XAxis dataKey="barangay" fontSize={11} stroke="#A3A29E" />
              <YAxis fontSize={12} stroke="#A3A29E" />
              <Tooltip contentStyle={{ borderRadius: 8, borderColor: "#EAEAEA", fontSize: 13 }} />
              <Bar dataKey="totalKg" fill="#B9701F" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          )}
        </Card>
      </div>

      <ProductionForecast />
      <PriceForecast />
      <SegmentSummary />

      {/* Support programs + Affected areas + Announcement. items-start: each card
          is as tall as its content, so a short program list doesn't stretch into
          an empty box beside the taller form column. */}
      <div className="mt-6 grid grid-cols-1 items-start sm:grid-cols-2 gap-4">
        <SupportPrograms programs={programs} barangays={barangays} members={members} onChange={loadAll} />
        <div className="space-y-4">
          <AffectedAreas tags={tags} barangays={barangays} onChange={loadAll} />
          <AnnouncementComposer />
        </div>
      </div>
    </div>
  );
}

// Every field starts empty. "Type" used to be pre-filled with "Fertilizer
// Distribution", which quietly became the value on any program the user didn't
// think to change — a default is a decision made on the user's behalf, and this
// one is wrong as often as it is right. The placeholder suggests the format
// without committing to an answer.
const EMPTY_PROGRAM_FORM = { name: "", type: "", targetBarangayId: "", budget: "" };

function SupportPrograms({ programs, barangays, members, onChange }) {
  const [show, setShow] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(EMPTY_PROGRAM_FORM);
  const [error, setError] = useState("");

  // Opening always starts from a clean form, so a cancelled attempt doesn't
  // leave its half-typed values sitting in the next one.
  function openForm() {
    setForm(EMPTY_PROGRAM_FORM);
    setError("");
    setShow(true);
  }

  function closeForm() {
    setShow(false);
    setError("");
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    try {
      await api.post("/mao/programs", {
        name: form.name,
        type: form.type,
        targetBarangayId: form.targetBarangayId ? Number(form.targetBarangayId) : null,
        budget: form.budget ? Number(form.budget) : null,
      });
      setForm(EMPTY_PROGRAM_FORM);
      setShow(false);
      toast.success("Support program created");
      onChange();
    } catch (err) {
      setError(apiError(err));
    }
  }

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <div>
          <p className="font-mono-meta text-[11px] uppercase tracking-[0.14em] text-[#5F5E5A]">Assistance</p>
          <h3 className="mt-1 font-semibold text-[#2F3437]">Support programs</h3>
        </div>
        <Button variant="secondary" onClick={openForm}>
          <Plus size={16} />
          New
        </Button>
      </div>

      {/* dismissible={false}: this holds typed-in form data, so a stray click on
          the backdrop must not throw it away. Cancel and ✕ are the way out. */}
      <Modal
        open={show}
        onClose={closeForm}
        title="New support program"
        dismissible={false}
      >
        <form onSubmit={submit} className="space-y-4">
          {error && (
            <p className="rounded-[var(--radius-control)] bg-[#FDEBEC] px-3 py-2 text-sm text-[#9F2F2D]">
              {error}
            </p>
          )}
          <Input
            label="Program name"
            placeholder="e.g. 2026 Fertilizer Distribution"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
          <Input
            label="Type"
            placeholder="e.g. Fertilizer Distribution, Seedling Dispersal"
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value })}
            required
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Target barangay"
              value={form.targetBarangayId}
              onChange={(e) => setForm({ ...form, targetBarangayId: e.target.value })}
              hint="Leave as All / none for a municipality-wide program"
            >
              <option value="">All / none</option>
              {barangays.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </Select>
            <Input
              label="Budget (₱)"
              type="number"
              placeholder="e.g. 250000"
              value={form.budget}
              onChange={(e) => setForm({ ...form, budget: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={closeForm}>
              Cancel
            </Button>
            <Button type="submit">Create program</Button>
          </div>
        </form>
      </Modal>

      <div className="space-y-2">
        {programs.length === 0 && <p className="text-sm text-[#5F5E5A]">No support programs yet.</p>}
        {programs.map((p) => (
          <button
            key={p.id}
            onClick={() => setOpenId(p.id)}
            className="focus-ring flex w-full items-center justify-between rounded-lg border border-[#F2F1ED] px-3 py-2 text-left transition hover:border-[#8FB392] hover:bg-[#EDF3EC]/40"
          >
            <div>
              <p className="text-sm font-medium text-[#2F3437]">{p.name}</p>
              <p className="text-xs text-[#5F5E5A]">
                {p.type}
                {p.targetBarangay ? ` · ${p.targetBarangay.name}` : ""} · {p._count.recipients} recipients
              </p>
            </div>
            <Badge color={p.status === "ONGOING" ? "green" : "slate"}>{p.status}</Badge>
          </button>
        ))}
      </div>

      {openId && (
        <ProgramDetailModal
          programId={openId}
          members={members}
          onClose={() => setOpenId(null)}
          onChange={onChange}
        />
      )}
    </Card>
  );
}

const PROGRAM_STATUSES = ["PLANNED", "ONGOING", "COMPLETED", "CANCELLED"];

function ProgramDetailModal({ programId, members, onClose, onChange }) {
  const [program, setProgram] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [rec, setRec] = useState({ memberId: "", quantityOrAmount: "", dateDistributed: "" });

  async function load() {
    const res = await api.get(`/mao/programs/${programId}`);
    setProgram(res.data);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [programId]);

  async function updateStatus(status) {
    setBusy(true);
    setError("");
    try {
      await api.put(`/mao/programs/${programId}`, { status });
      await load();
      toast.success(`Program marked ${status.toLowerCase()}`);
      onChange();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBusy(false);
    }
  }

  async function addRecipient(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.post(`/mao/programs/${programId}/recipients`, {
        memberId: Number(rec.memberId),
        quantityOrAmount: rec.quantityOrAmount ? Number(rec.quantityOrAmount) : null,
        dateDistributed: rec.dateDistributed || null,
      });
      setRec({ memberId: "", quantityOrAmount: "", dateDistributed: "" });
      await load();
      toast.success("Recipient added");
      onChange();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={program?.name || "Support program"} wide>
      {!program ? (
        <TextSkeleton />
      ) : (
        <div className="space-y-4">
          {error && <p className="text-sm text-[#9F2F2D]">{error}</p>}

          <div className="flex flex-wrap items-center gap-3 text-sm text-[#787774]">
            <span>{program.type}</span>
            {program.targetBarangay && <span>· {program.targetBarangay.name}</span>}
            {program.budget != null && <span>· Budget ₱{Number(program.budget).toLocaleString()}</span>}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-sm text-[#787774]">Status:</span>
            <Select value={program.status} onChange={(e) => updateStatus(e.target.value)} className="w-44" disabled={busy}>
              {PROGRAM_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </Select>
          </div>

          {Number(program.budget) > 0 && (
            <div>
              <h4 className="mb-1 font-semibold text-[#2F3437]">Suggested split by farmer segment</h4>
              <BudgetSplit budget={Number(program.budget)} barangayId={program.targetBarangayId ?? undefined} />
            </div>
          )}

          <div>
            <h4 className="mb-2 font-semibold text-[#2F3437]">
              Recipients ({program.recipients.length})
            </h4>
            <div className="max-h-48 overflow-y-auto rounded-lg border border-[#F2F1ED]">
              <DataTable>
                <thead>
                  <tr>
                    <th className="px-3 py-2 font-medium">Member</th>
                    <th className="px-3 py-2 font-medium">Qty / Amount</th>
                    <th className="px-3 py-2 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {program.recipients.map((r) => (
                    <tr key={r.id}>
                      <td className="px-3 py-2 text-[#2F3437]">
                        {r.member.memberNo} — {r.member.firstName} {r.member.lastName}
                      </td>
                      <td className="px-3 py-2 text-[#787774]">
                        {r.quantityOrAmount != null ? Number(r.quantityOrAmount).toLocaleString() : "—"}
                      </td>
                      <td className="px-3 py-2 text-[#787774]">
                        {formatDate(r.dateDistributed)}
                      </td>
                    </tr>
                  ))}
                  {program.recipients.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-3 py-6 text-center text-[#5F5E5A]">
                        No recipients yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </DataTable>
            </div>
          </div>

          <form onSubmit={addRecipient} className="grid grid-cols-2 lg:grid-cols-4 items-end gap-3 rounded-lg bg-[#F7F6F3] p-3">
            <div className="col-span-2">
              <Select label="Add recipient" value={rec.memberId} onChange={(e) => setRec({ ...rec, memberId: e.target.value })} required>
                <option value="">Select member…</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.memberNo} — {m.firstName} {m.lastName}
                  </option>
                ))}
              </Select>
            </div>
            <Input label="Qty / Amount" type="number" step="0.01" value={rec.quantityOrAmount} onChange={(e) => setRec({ ...rec, quantityOrAmount: e.target.value })} />
            <Input label="Date" type="date" value={rec.dateDistributed} onChange={(e) => setRec({ ...rec, dateDistributed: e.target.value })} />
            <div className="col-span-4 flex justify-end">
              <Button type="submit" disabled={busy}>
                <Plus size={16} />
                Add recipient
              </Button>
            </div>
          </form>
        </div>
      )}
    </Modal>
  );
}

function AffectedAreas({ tags, barangays, onChange }) {
  const [form, setForm] = useState({ barangayId: "", reason: "", severity: "MODERATE" });
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    setError("");
    try {
      await api.post("/mao/tags", {
        barangayId: Number(form.barangayId),
        reason: form.reason,
        severity: form.severity,
      });
      setForm({ barangayId: "", reason: "", severity: "MODERATE" });
      toast.success("Area tagged");
      onChange();
    } catch (err) {
      setError(apiError(err));
    }
  }

  async function resolve(id) {
    try {
      await api.patch(`/mao/tags/${id}/resolve`);
      toast.success("Area resolved");
      onChange();
    } catch (err) {
      toast.error(apiError(err));
    }
  }

  return (
    <Card>
      <p className="font-mono-meta text-[11px] uppercase tracking-[0.14em] text-[#5F5E5A]">Advisory</p>
      <h3 className="mb-3 mt-1 flex items-center gap-2 font-semibold text-[#2F3437]">
        <AlertTriangle size={16} className="text-amber-500" />
        Affected areas
      </h3>
      <form onSubmit={submit} className="mb-4 space-y-3 rounded-lg bg-[#F7F6F3] p-3">
        {error && <p className="text-sm text-[#9F2F2D]">{error}</p>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select label="Barangay" value={form.barangayId} onChange={(e) => setForm({ ...form, barangayId: e.target.value })} required>
            <option value="">Select…</option>
            {barangays.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </Select>
          <Select label="Severity" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>
            <option value="LOW">Low</option>
            <option value="MODERATE">Moderate</option>
            <option value="HIGH">High</option>
            <option value="CRITICAL">Critical</option>
          </Select>
        </div>
        <Input label="Reason" placeholder="e.g. disease, typhoon damage" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required />
        <Button type="submit">Tag area</Button>
      </form>

      <div className="space-y-2">
        {tags.filter((t) => !t.resolvedAt).length === 0 && (
          <p className="text-sm text-[#5F5E5A]">No active affected areas.</p>
        )}
        {tags.filter((t) => !t.resolvedAt).map((t) => (
          <div key={t.id} className="flex items-center justify-between rounded-lg border border-[#F2F1ED] px-3 py-2">
            <div>
              <p className="text-sm font-medium text-[#2F3437]">{t.barangay.name}</p>
              <p className="text-xs text-[#5F5E5A]">{t.reason}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge color={SEVERITY_COLOR[t.severity]}>{t.severity}</Badge>
              <Button variant="ghost" onClick={() => resolve(t.id)}>Resolve</Button>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function AnnouncementComposer() {
  const [form, setForm] = useState({ title: "", message: "", recipientRole: "MEMBER" });

  async function submit(e) {
    e.preventDefault();
    try {
      await api.post("/notifications", form);
      setForm({ title: "", message: "", recipientRole: "MEMBER" });
      toast.success("Announcement sent");
    } catch (err) {
      toast.error(apiError(err));
    }
  }

  return (
    <Card>
      <p className="font-mono-meta text-[11px] uppercase tracking-[0.14em] text-[#5F5E5A]">Outreach</p>
      <h3 className="mb-3 mt-1 flex items-center gap-2 font-semibold text-[#2F3437]">
        <Megaphone size={16} className="text-[#346538]" />
        Send announcement
      </h3>
      <form onSubmit={submit} className="space-y-3">
        <Input label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
        <Textarea label="Message" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} required />
        <Select label="Audience" value={form.recipientRole} onChange={(e) => setForm({ ...form, recipientRole: e.target.value })}>
          <option value="MEMBER">All members</option>
          <option value="STAFF">Cooperative staff</option>
        </Select>
        <Button type="submit">Send</Button>
      </form>
    </Card>
  );
}

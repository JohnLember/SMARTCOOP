import { useEffect, useState } from "react";
import { Link } from "react-router";
import api, { apiError } from "../lib/api";
import { toast } from "react-toastify";
import { useAuth } from "../context/AuthContext";
import { Card, PageSkeleton, PageHeader, StatCard, Button, Input, Modal, EmptyState } from "../components/ui";
import { Truck, Wallet, Plus, Coins, Scale } from "lucide-react";
import ShowComputation from "../components/ShowComputation";
import PhoneNotifications from "../components/PhoneNotifications";
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import { monthlySummary, hasVolume, hasMoney } from "../lib/monthlySummary";

const peso = (n) => `₱${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;
const pesoAxis = (v) => `₱${Number(v).toLocaleString()}`;

// What the gross of a month's deliveries turned into, in the order it reads on a
// receipt: what the member took home first, then each line taken out of it.
const MONEY_SERIES = [
  { key: "net", label: "Take-home", color: "#346538" },
  { key: "cbu", label: "CBU (your savings)", color: "#B9701F" },
  { key: "dayong", label: "Dayong", color: "#1F6C9F" },
  { key: "supplies", label: "Supplies", color: "#956400" },
];

const CHART_AXIS = { tickLine: false, axisLine: false, stroke: "#A3A29E", fontSize: 12 };

export default function MemberDashboard() {
  const { user } = useAuth();
  const [member, setMember] = useState(null);
  const [deliveries, setDeliveries] = useState([]);
  const [loans, setLoans] = useState([]);
  const [loanApps, setLoanApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);

  function reloadLoanApps() {
    api.get("/loan-applications").then((res) => setLoanApps(res.data));
  }

  useEffect(() => {
    if (!user?.memberId) return;
    Promise.all([
      api.get(`/members/${user.memberId}`),
      api.get("/production/deliveries"),
      api.get("/finance/loans"),
      api.get("/loan-applications"),
    ])
      .then(([m, d, l, la]) => {
        setMember(m.data);
        setDeliveries(d.data);
        setLoans(l.data);
        setLoanApps(la.data);
      })
      .finally(() => setLoading(false));
  }, [user]);

  const summary = deliveries.reduce(
    (acc, d) => {
      acc.kg += Number(d.weightKg);
      acc.net += d.receipt ? Number(d.receipt.netAmount) : 0;
      acc.cbu += d.receipt ? Number(d.receipt.cbu) : 0;
      return acc;
    },
    { kg: 0, net: 0, cbu: 0 }
  );

  // A member can hold more than one approved loan at a time, so this is summed.
  const activeLoans = loans.filter((l) => l.status === "ACTIVE");
  // What is still owed with interest, not the principal-only remainingBalance —
  // the member is asked for this figure at the counter, so it is the one shown.
  const loanBalance = activeLoans.reduce((sum, l) => sum + Number(l.totalOutstanding), 0);
  const pendingLoanApp = loanApps.find((a) => a.status === "PENDING");
  const chart = monthlySummary(deliveries);
  const hasChartData = hasVolume(chart);
  const hasMoneyData = hasMoney(chart);

  // Checked before `loading` so an unlinked account isn't left on a spinner
  // forever — there is nothing to fetch for it.
  if (!user?.memberId || (!loading && !member))
    return (
      <Card>
        <p className="text-[#787774]">
          Your account is not linked to a member record. Please contact cooperative staff.
        </p>
      </Card>
    );
  if (loading) return <PageSkeleton variant="dashboard" />;

  return (
    <div>
      <PageHeader
        title={`Welcome, ${member.firstName}`}
        subtitle="Your deliveries, earnings and loans at a glance"
      />

      <PhoneNotifications hideWhenOn />

      <div className="stagger grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total delivered" value={`${summary.kg.toLocaleString()} kg`} icon={Scale} accent="emerald" />
        <StatCard label="Total earned" value={peso(summary.net)} icon={Coins} accent="green" />
        <StatCard label="CBU total" value={peso(summary.cbu)} icon={Wallet} accent="blue" />
        <StatCard label="Loan balance" value={peso(loanBalance)} icon={Wallet} accent="amber" />
      </div>

      <h3 className="mb-3 mt-6 font-semibold text-[#2F3437]">Activity</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Link to="/my-deliveries">
          <Card className="h-full transition hover:border-[#8FB392] hover:shadow">
            <div className="mb-2 flex items-center gap-2 text-[#346538]">
              <Truck size={20} />
              <span className="text-sm font-semibold text-[#2F3437]">Rubber deliveries</span>
            </div>
            <p className="text-2xl font-bold text-[#111111]">{summary.kg.toLocaleString()} kg</p>
            <p className="text-sm text-[#787774]">
              {deliveries.length} deliveries · {peso(summary.net)} earned
            </p>
            <p className="mt-2 text-xs font-medium text-[#346538]">View history & receipts →</p>
          </Card>
        </Link>

        <Card className="h-full">
          <div className="mb-2 flex items-center gap-2 text-amber-600">
            <Wallet size={20} />
            <span className="text-sm font-semibold text-[#2F3437]">Loan balance</span>
          </div>
          {activeLoans.length > 0 ? (
            <>
              <p className="text-2xl font-bold text-[#111111]">{peso(loanBalance)}</p>
              {activeLoans.length > 1 && (
                <p className="text-sm text-[#787774]">across {activeLoans.length} active loans</p>
              )}
              <p className="mt-2 text-xs text-[#5F5E5A]">
                Pay at the cooperative office — staff record each payment against your schedule
              </p>
              {/* One block per loan: how far it has come, then its terms. The
                  progress line carries the principal, so the old "of ₱X · rate ·
                  term" summary above it would only have said it twice. */}
              <div className="mt-3 space-y-3">
                {activeLoans.map((l) => (
                  <div key={l.id}>
                    <LoanProgress loan={l} />
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="text-xs text-[#787774]">
                        {Number(l.interestRate)}%/mo · {l.termMonths} mo
                      </span>
                      <ShowComputation
                        url={`/finance/loans/${l.id}/explain`}
                        label={activeLoans.length > 1 ? "Amortization" : "Show amortization"}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="text-2xl font-bold text-[#111111]">₱0.00</p>
              <p className="text-sm text-[#787774]">No active loan</p>
            </>
          )}

          <div className="mt-3 border-t border-[#F2F1ED] pt-3">
            {member.membershipType === "REGULAR" ? (
              pendingLoanApp ? (
                <p className="text-xs text-[#787774]">
                  Loan application{" "}
                  <span className="font-medium text-[#2F3437]">{pendingLoanApp.applicationNo}</span>{" "}
                  — <span className="font-medium text-amber-600">pending review</span>
                </p>
              ) : (
                <Button variant="secondary" className="w-full" onClick={() => setApplying(true)}>
                  <Plus size={16} />
                  Apply for loan
                </Button>
              )
            ) : (
              <p className="text-xs text-[#5F5E5A]">
                Only <span className="font-medium text-[#2F3437]">Regular</span> members can apply
                for a loan.
              </p>
            )}
          </div>
        </Card>
      </div>

      {/* Kilos and pesos on one chart: the two halves of the same question, and
          the only place a member can see whether a heavier month actually paid
          more. Separate axes because they are different units. */}
      <h3 className="mb-3 mt-6 font-semibold text-[#2F3437]">
        Deliveries &amp; earnings — last 6 months
      </h3>
      <Card>
        {hasChartData ? (
          <ResponsiveContainer width="100%" height={260}>
            <ComposedChart data={chart} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="#F2F1ED" vertical={false} />
              <XAxis dataKey="label" {...CHART_AXIS} />
              <YAxis yAxisId="kg" width={44} {...CHART_AXIS} />
              <YAxis
                yAxisId="peso"
                orientation="right"
                width={64}
                tickFormatter={pesoAxis}
                {...CHART_AXIS}
              />
              <Tooltip
                formatter={(v, name) =>
                  name === "Delivered" ? [`${Number(v).toLocaleString()} kg`, name] : [peso(v), name]
                }
              />
              <Legend />
              <Bar yAxisId="kg" dataKey="kg" name="Delivered" fill="#346538" maxBarSize={38} />
              <Line
                yAxisId="peso"
                type="monotone"
                dataKey="net"
                name="Take-home"
                stroke="#B9701F"
                strokeWidth={2}
                dot={{ r: 3, fill: "#B9701F" }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <EmptyState
            icon={Truck}
            title="No deliveries in the last 6 months"
            hint="Each delivery you bring to the collection point shows up here with what it paid."
          />
        )}
      </Card>

      {/* The counter question this page could never answer: "my gross was ₱5,000,
          why did I take home ₱4,300?". ShowComputation explains one receipt;
          this shows the pattern across months. */}
      <h3 className="mb-3 mt-6 font-semibold text-[#2F3437]">Where your delivery money went</h3>
      <Card>
        {hasMoneyData ? (
          <>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart
                data={chart}
                layout="vertical"
                margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
              >
                <CartesianGrid stroke="#F2F1ED" horizontal={false} />
                <XAxis type="number" tickFormatter={pesoAxis} {...CHART_AXIS} />
                <YAxis type="category" dataKey="label" width={44} {...CHART_AXIS} />
                <Tooltip formatter={(v, name) => [peso(v), name]} />
                <Legend />
                {MONEY_SERIES.map((s) => (
                  <Bar
                    key={s.key}
                    dataKey={s.key}
                    name={s.label}
                    stackId="money"
                    fill={s.color}
                    maxBarSize={26}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
            {/* Said outright, because a legend alone reads every segment as a loss. */}
            <p className="mt-2 text-xs text-[#5F5E5A]">
              CBU is your own capital in the cooperative, not a fee — it builds toward Regular
              membership.
            </p>
          </>
        ) : (
          <EmptyState
            icon={Coins}
            title="No delivery payouts yet"
            hint="Once you are paid for a delivery, this breaks down your net, CBU, supplies and dayong."
          />
        )}
      </Card>

      <LoanApplyModal
        open={applying}
        onClose={() => setApplying(false)}
        onSubmitted={() => {
          setApplying(false);
          reloadLoanApps();
        }}
      />
    </div>
  );
}

// How far one loan has been repaid, counted the same way as the balance above it:
// total paid against total payable, principal AND interest, both from
// deriveTotals in backend/src/modules/finance/allocate.js. A principal-only bar
// sitting under an interest-inclusive balance is exactly the mismatch that made
// the two numbers on this card disagree.
function LoanProgress({ loan }) {
  const due = Number(loan.totalDue);
  const paid = Number(loan.totalPaid);
  const pct = due > 0 ? Math.min(100, Math.round((paid / due) * 100)) : 0;

  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
        <span className="text-[#5F5E5A]">
          <span className="font-medium text-[#2F3437]">{peso(paid)}</span> of {peso(due)} paid
        </span>
        <span className="font-medium text-[#346538]">{pct}%</span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Paid ${pct}% of ${peso(due)} total`}
        className="h-2 w-full overflow-hidden rounded-full bg-[#F2F1ED]"
      >
        <div className="h-full rounded-full bg-[#346538]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function LoanApplyModal({ open, onClose, onSubmitted }) {
  const [form, setForm] = useState({ principalAmount: "", termMonths: "12", purpose: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setForm({ principalAmount: "", termMonths: "12", purpose: "" });
      setError("");
    }
  }, [open]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post("/loan-applications", {
        principalAmount: parseFloat(form.principalAmount),
        termMonths: parseInt(form.termMonths, 10),
        purpose: form.purpose || null,
      });
      // The system decides on the spot; tell the member which way it went.
      if (data.status === "APPROVED") toast.success("Loan approved. Claim it at the cooperative office.");
      else if (data.status === "REJECTED") toast.error(`Loan not approved: ${data.decisionReason}`, { autoClose: 10000 });
      else toast.success("Loan application submitted. Staff will review it.");
      onSubmitted();
    } catch (err) {
      setError(apiError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Apply for a loan">
      <form onSubmit={submit} className="space-y-4">
        {error && (
          <div className="rounded-lg bg-[#FDEBEC] px-3 py-2 text-sm text-[#9F2F2D]">{error}</div>
        )}
        <p className="text-sm text-[#787774]">
          The system checks your credit score and decides right away; some requests go to staff for
          review. Interest is charged monthly on the diminishing
          balance at the rate set when your loan is approved, and repayments are paid in cash at the
          cooperative office, where staff record them against your schedule.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Amount requested (₱)"
            type="number"
            step="0.01"
            value={form.principalAmount}
            onChange={(e) => setForm({ ...form, principalAmount: e.target.value })}
            required
          />
          <Input
            label="Term (months)"
            type="number"
            value={form.termMonths}
            onChange={(e) => setForm({ ...form, termMonths: e.target.value })}
            required
          />
        </div>
        <Input
          label="Purpose (optional)"
          value={form.purpose}
          onChange={(e) => setForm({ ...form, purpose: e.target.value })}
          placeholder="e.g. farm inputs, equipment"
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Submitting…" : "Submit application"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

import { useState } from "react";
import api, { apiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { Modal, Button, TextSkeleton } from "./ui";
import { Calculator } from "lucide-react";

// A button that opens a modal explaining a computation step-by-step.
// `url` is a backend explain endpoint returning { title, description, steps[], result }.
// Members never see computations — staff/admin only. Single gate here covers
// every call site (self-view, deliveries, score/category cards).
export default function ShowComputation({ url, label = "Show computation", variant = "ghost", className = "" }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function openModal() {
    setOpen(true);
    setLoading(true);
    setError("");
    try {
      const res = await api.get(url);
      setData(res.data);
    } catch (err) {
      setError(apiError(err));
    } finally {
      setLoading(false);
    }
  }

  if (user?.role === "MEMBER") return null;

  return (
    <>
      <Button type="button" variant={variant} className={className} onClick={openModal}>
        <Calculator size={16} />
        {label}
      </Button>

      <Modal open={open} onClose={() => setOpen(false)} title={data?.title || "Computation"} wide>
        {loading && <TextSkeleton />}
        {error && <p className="text-sm text-[#9F2F2D]">{error}</p>}
        {data && <ComputationSteps data={data} />}
      </Modal>
    </>
  );
}

// { columns, rows, footer? }: first column is the row label, the rest are figures.
function StepTable({ table }) {
  const num = "px-3 py-1.5 text-right tabular-nums";
  return (
    <div className="mt-2 overflow-x-auto rounded-md border border-[#EAEAEA]">
      <table className="w-full text-xs">
        <thead className="bg-[#F7F6F3] text-[#5F5E5A]">
          <tr>
            {table.columns.map((c, i) => (
              <th key={c} scope="col" className={i === 0 ? "px-3 py-1.5 text-left font-medium" : `${num} font-medium`}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F0EFEC] text-[#2F3437]">
          {table.rows.map((r) => (
            <tr key={r[0]}>
              {r.map((v, i) => (i === 0 ? <th key={i} scope="row" className="px-3 py-1.5 text-left font-medium text-[#5F5E5A]">{v}</th> : <td key={i} className={`${num} ${v === "—" ? "text-[#C4C3BF]" : ""}`}>{v}</td>))}
            </tr>
          ))}
        </tbody>
        {table.footer && (
          <tfoot className="border-t border-[#EAEAEA] bg-[#F7F6F3] font-semibold text-[#2F3437]">
            <tr>
              {table.footer.map((v, i) => (i === 0 ? <th key={i} scope="row" className="px-3 py-1.5 text-left">{v}</th> : <td key={i} className={num}>{v}</td>))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function ComputationSteps({ data }) {
  return (
    <div>
      {data.description && <p className="mb-4 text-sm text-[#787774]">{data.description}</p>}
      <ol className="space-y-3">
        {data.steps.map((s, i) => (
          <li key={i} className="rounded-lg border border-[#EAEAEA] p-3">
            <p className="mb-1 text-sm font-semibold text-[#2F3437]">
              {i + 1}. {s.label}
            </p>
            <p className="font-mono text-xs text-[#787774]">{s.formula}</p>
            {s.substitution != null && <p className="mt-1 break-words font-mono text-xs text-[#787774]">= {s.substitution}</p>}
            {s.table && <StepTable table={s.table} />}
            <p className="mt-1 text-sm font-bold text-[#346538]">= {s.result}</p>
          </li>
        ))}
      </ol>
      {data.result && (
        <div className="mt-4 flex items-baseline gap-2 rounded-lg bg-[#EDF3EC] p-3 text-[#2b5330]">
          <span className="text-sm">{data.result.label}:</span>
          <span className="text-lg font-bold">{data.result.value}</span>
        </div>
      )}
    </div>
  );
}

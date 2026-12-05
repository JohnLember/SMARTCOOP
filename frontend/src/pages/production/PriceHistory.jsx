import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import api, { apiError } from "../../lib/api";
import { Badge, Button, Card, DataTable, Input, Modal, PageHeader, Pagination, Select, TableSkeleton } from "../../components/ui";
import { useConfirm } from "../../components/ConfirmDialog";
import PriceForecast from "../../components/PriceForecast";
import { usePagination } from "../../lib/usePagination";
import { Pencil, Plus, Trash2 } from "lucide-react";

const PAGE_SIZES = [12, 24, 36];
const peso = (n) => `₱${Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const monthLabel = (m) => {
  const [y, mo] = m.split("-").map(Number);
  return new Date(y, mo - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
};
const SOURCE = {
  DELIVERIES: { label: "From deliveries", color: "green" },
  ENTERED: { label: "Entered", color: "blue" },
  CARRIED: { label: "Carried over", color: "slate" },
};

// Rubber price history (panel comment, Sir Bustillo #3): every month's buying price
// and where it comes from. Staff add the coop's past prices from its records for
// months before deliveries were recorded here; the price forecast uses all of it.
export default function PriceHistory() {
  const confirm = useConfirm();
  const [data, setData] = useState(null);
  const [form, setForm] = useState({ month: "", pricePerKg: "", note: "" });
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null); // { id, month, pricePerKg, note }
  const [editError, setEditError] = useState("");
  const [pageSize, setPageSize] = useState(12);
  const [refresh, setRefresh] = useState(0); // bumps the forecast card after a change
  const { page, setPage, pageCount, pageItems } = usePagination(data?.months, pageSize);

  async function load() {
    const res = await api.get("/prices");
    setData(res.data);
  }

  useEffect(() => {
    api.get("/prices").then((res) => setData(res.data));
  }, []);

  async function changed(message) {
    await load();
    setRefresh((n) => n + 1);
    toast.success(message);
  }

  async function add(e) {
    e.preventDefault();
    setError("");
    try {
      await api.post("/prices", { month: form.month, pricePerKg: Number(form.pricePerKg), note: form.note });
      setForm({ month: "", pricePerKg: "", note: "" });
      await changed(`Price for ${monthLabel(form.month)} saved`);
    } catch (err) {
      setError(apiError(err));
    }
  }

  async function saveEdit(e) {
    e.preventDefault();
    setEditError("");
    try {
      await api.put(`/prices/${editing.id}`, { pricePerKg: Number(editing.pricePerKg), note: editing.note });
      setEditing(null);
      await changed(`Price for ${monthLabel(editing.month)} updated`);
    } catch (err) {
      setEditError(apiError(err));
    }
  }

  async function remove(entry) {
    await confirm({
      title: `Delete the price for ${monthLabel(entry.month)}?`,
      description: "The forecast stops using it. You can enter it again later.",
      details: [{ label: "Price", value: `${peso(entry.price)}/kg` }],
      confirmLabel: "Delete price",
      busyLabel: "Deleting…",
      onConfirm: async () => {
        await api.delete(`/prices/${entry.id}`);
        await changed(`Price for ${monthLabel(entry.month)} deleted`);
      },
    });
  }

  // Past months only: this month's price comes from its deliveries.
  const maxMonth = data ? (() => {
    const [y, m] = data.current.split("-").map(Number);
    const d = new Date(y, m - 2, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  })() : undefined;

  return (
    <div>
      <PageHeader
        eyebrow="Production"
        title="Rubber Prices"
        subtitle="The coop's buying price per kg, month by month. Months with deliveries use what was actually paid; for older months, enter the price from the coop's records."
      />

      <PriceForecast key={refresh} />

      <Card className="mt-4">
        <h3 className="font-semibold text-[#2F3437]">Add a past month's price</h3>
        <p className="mb-3 mt-1 text-sm text-[#787774]">For months before deliveries were recorded in SMARTCOOP. Months that have deliveries already use their own average.</p>
        <form onSubmit={add} className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_2fr_auto]">
          <Input label="Month" type="month" max={maxMonth} value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })} required />
          <Input
            label="Price per kg (₱)"
            type="number"
            min="0.01"
            step="0.01"
            value={form.pricePerKg}
            onChange={(e) => setForm({ ...form, pricePerKg: e.target.value })}
            required
          />
          <Input label="Note (optional)" placeholder="Source, e.g. 2025 buying ledger" maxLength={255} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          <Button type="submit">
            <Plus size={16} />
            Add price
          </Button>
        </form>
        {error && <p className="mt-2 text-sm text-[#9F2F2D]">{error}</p>}
      </Card>

      {!data ? (
        <TableSkeleton />
      ) : (
        <>
          <Card className="mt-4 p-0">
            <div className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-5">
              <h3 className="font-semibold text-[#2F3437]">Price by month</h3>
              <div className="w-28">
                <Select label="Rows" value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}>
                  {PAGE_SIZES.map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </Select>
              </div>
            </div>
            <DataTable>
              <thead>
                <tr>
                  <th className="px-4 py-3 font-medium">Month</th>
                  <th className="px-4 py-3 text-right font-medium">Price per kg</th>
                  <th className="px-4 py-3 font-medium">Source</th>
                  <th className="px-4 py-3 font-medium">Details</th>
                  <th className="px-4 py-3 font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((m) => (
                  <tr key={m.month} className="hover:bg-[#F7F6F3]">
                    <td className="px-4 py-3 font-medium text-[#2F3437]">
                      {monthLabel(m.month)}
                      {m.isCurrent && <span className="ml-2 text-xs font-normal text-[#787774]">so far</span>}
                    </td>
                    <td className="tabular px-4 py-3 text-right font-semibold text-[#2F3437]">{peso(m.price)}</td>
                    <td className="px-4 py-3">
                      <Badge color={SOURCE[m.source].color}>{SOURCE[m.source].label}</Badge>
                    </td>
                    <td className="px-4 py-3 text-sm text-[#787774]">
                      {m.source === "DELIVERIES" && `${m.deliveries.toLocaleString()} deliveries, ${m.kg.toLocaleString()} kg`}
                      {m.source === "ENTERED" && (m.entry.note || "—")}
                      {m.source === "CARRIED" && "No price for this month; last month's price still stands"}
                      {m.source === "DELIVERIES" && m.entry && (
                        <span className="block text-xs">Your entry {peso(m.entry.price)} isn't used: deliveries take priority</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {m.entry && (
                        <>
                          {m.source === "ENTERED" && (
                            <Button
                              variant="ghost"
                              className="px-2 py-1 text-xs"
                              onClick={() => setEditing({ id: m.entry.id, month: m.month, pricePerKg: String(m.entry.price), note: m.entry.note ?? "" })}
                            >
                              <Pencil size={14} />
                              Edit
                            </Button>
                          )}
                          <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => remove(m.entry)}>
                            <Trash2 size={14} />
                            Delete
                          </Button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
                {data.months.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-[#5F5E5A]">No prices yet. Record deliveries or add a past month's price.</td>
                  </tr>
                )}
              </tbody>
            </DataTable>
          </Card>
          <Pagination page={page} pageCount={pageCount} onPage={setPage} />
        </>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing ? `Edit price for ${monthLabel(editing.month)}` : ""}>
        {editing && (
          <form onSubmit={saveEdit} className="space-y-3">
            {editError && <p className="text-sm text-[#9F2F2D]">{editError}</p>}
            <Input
              label="Price per kg (₱)"
              type="number"
              min="0.01"
              step="0.01"
              value={editing.pricePerKg}
              onChange={(e) => setEditing({ ...editing, pricePerKg: e.target.value })}
              required
            />
            <Input label="Note (optional)" maxLength={255} value={editing.note} onChange={(e) => setEditing({ ...editing, note: e.target.value })} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

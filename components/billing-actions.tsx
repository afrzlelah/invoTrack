"use client";

import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { DeleteDialog, StatusBadge } from "@/components/management";
import { useToast } from "@/components/app-shell";
import { formatDate, formatRupiah, supabase, withRequestTimeout } from "@/lib/supabase";

export type BillingRow = Record<string, string | number | null | undefined>;
const methods = ["Transfer Bank", "E-Wallet", "QRIS", "Tunai"];
const localDate = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-"); };
const plusDays = (value: string, n: number) => { const d = new Date(value + "T00:00:00"); d.setDate(d.getDate() + n); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-"); };

function Drawer({ title, description, close, children }: { title: string; description: string; close: () => void; children: ReactNode }) {
  useEffect(() => { const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(); }; window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey); }, [close]);
  return <div className="drawer-backdrop" onMouseDown={event => event.target === event.currentTarget && close()}><aside className="workflow-drawer" role="dialog" aria-modal="true" aria-label={title}><div className="drawer-heading"><div><p className="eyebrow">INOTRACK · PT INTRASOL</p><h2>{title}</h2><p>{description}</p></div><button type="button" className="icon-button" aria-label="Tutup" onClick={close}>×</button></div>{children}</aside></div>;
}

export function InvoiceDrawer({ project, initialAmount, editing, close, afterSave }: { project: BillingRow; initialAmount?: number; editing?: BillingRow | null; close: () => void; afterSave: () => void }) {
  const toast = useToast(); const [saving, setSaving] = useState(false);
  const [dates, setDates] = useState(() => { const issued = String(editing?.tgl_terbit ?? localDate()).slice(0, 10); return { tgl_terbit: issued, jatuh_tempo: String(editing?.jatuh_tempo ?? plusDays(issued, 14)).slice(0, 10) }; });
  const [amount, setAmount] = useState(() => String(editing?.jumlah ?? initialAmount ?? project.layak_tagih_rp ?? ""));
  const remaining = Math.max(0, Number(project.nilai_kontrak ?? 0) - Number(project.total_ditagih ?? 0) + (editing ? Number(editing.jumlah ?? 0) : 0));
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); if (!supabase) return;
    const numericAmount = Number(amount);
    if (!dates.tgl_terbit || !dates.jatuh_tempo || !Number.isFinite(numericAmount) || numericAmount <= 0) { toast("Tanggal dan jumlah invoice wajib diisi dengan benar.", "error"); return; }
    setSaving(true);
    try {
      const payload = { id_proyek: String(project.id_proyek), tgl_terbit: dates.tgl_terbit, jatuh_tempo: dates.jatuh_tempo, jumlah: numericAmount };
      const result = editing ? await withRequestTimeout(supabase.from("invoice").update(payload).eq("id_invoice", String(editing.id_invoice))) : await withRequestTimeout(supabase.from("invoice").insert(payload));
      if (result.error) throw new Error(result.error.message);
      toast(editing ? "Invoice berhasil diperbarui." : "Invoice berhasil diterbitkan."); close(); afterSave();
    } catch (cause) { toast(cause instanceof Error ? cause.message : "Invoice gagal disimpan.", "error"); }
    finally { setSaving(false); }
  };
  return <Drawer title={editing ? "Ubah invoice" : "Terbitkan invoice"} description={String(project.nama) + " · " + String(project.nama_klien)} close={close}>
    <div className="billing-context drawer-context"><div><span>Nilai kontrak</span><b>{formatRupiah(project.nilai_kontrak)}</b></div><div><span>Sudah ditagih</span><b>{formatRupiah(Number(project.total_ditagih ?? 0) - (editing ? Number(editing.jumlah ?? 0) : 0))}</b></div><div><span>Sisa kontrak</span><b>{formatRupiah(remaining)}</b></div><div><span>Layak tagih</span><b>{formatRupiah(project.layak_tagih_rp)}</b></div></div>
    <form className="form-grid drawer-form" onSubmit={save}><label className="field full">Jumlah invoice (Rp)<div className="amount-entry"><input required type="text" inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} /><button type="button" className="button secondary small-button" onClick={() => setAmount(String(project.layak_tagih_rp ?? 0))}>Isi Layak Tagih</button></div></label><label className="field">Tanggal terbit<input required type="date" value={dates.tgl_terbit} onChange={event => setDates({ tgl_terbit: event.target.value, jatuh_tempo: plusDays(event.target.value, 14) })} /></label><label className="field">Jatuh tempo<input required type="date" min={dates.tgl_terbit} value={dates.jatuh_tempo} onChange={event => setDates({ ...dates, jatuh_tempo: event.target.value })} /></label><div className="drawer-actions"><button type="button" className="button secondary" onClick={close}>Batal</button><button className="button primary" disabled={saving}>{saving ? "Menyimpan…" : editing ? "Simpan perubahan" : "Terbitkan Invoice"}</button></div></form>
  </Drawer>;
}

export function PaymentDrawer({ invoice, editing: initialEditing, close, afterSave }: { invoice: BillingRow; editing?: BillingRow | null; close: () => void; afterSave: () => void }) {
  const toast = useToast(); const [history, setHistory] = useState<BillingRow[]>([]); const [editing, setEditing] = useState<BillingRow | null>(initialEditing ?? null); const [deleting, setDeleting] = useState<BillingRow | null>(null); const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(() => initialEditing ? { tgl_bayar: String(initialEditing.tgl_bayar ?? "").slice(0, 10), jumlah: String(initialEditing.jumlah ?? ""), metode: String(initialEditing.metode ?? methods[0]) } : { tgl_bayar: localDate(), jumlah: "", metode: methods[0] });
  const refresh = useCallback(async () => {
    if (!supabase) return;
    try { const result = await withRequestTimeout(supabase.from("pembayaran").select("*").eq("id_invoice", String(invoice.id_invoice)).order("tgl_bayar", { ascending: false })); if (result.error) throw new Error(result.error.message); setHistory(result.data ?? []); }
    catch (cause) { toast(cause instanceof Error ? cause.message : "Riwayat cicilan tidak dapat dimuat.", "error"); }
  }, [invoice.id_invoice, toast]);
  useEffect(() => { const timer = window.setTimeout(() => { void refresh(); }, 0); return () => window.clearTimeout(timer); }, [refresh]);
  const editPayment = (row: BillingRow | null) => { setEditing(row); setForm(row ? { tgl_bayar: String(row.tgl_bayar ?? "").slice(0, 10), jumlah: String(row.jumlah ?? ""), metode: String(row.metode ?? methods[0]) } : { tgl_bayar: localDate(), jumlah: "", metode: methods[0] }); };
  const balance = Math.max(0, Number(invoice.sisa_tagihan ?? 0) + Number(editing?.jumlah ?? 0));
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); if (!supabase) return;
    const numericAmount = Number(form.jumlah);
    if (!form.tgl_bayar || !Number.isFinite(numericAmount) || numericAmount <= 0) { toast("Tanggal dan jumlah pembayaran harus valid.", "error"); return; }
    setSaving(true);
    try {
      const payload = { id_invoice: String(invoice.id_invoice), tgl_bayar: form.tgl_bayar, jumlah: numericAmount, metode: form.metode };
      const result = editing ? await withRequestTimeout(supabase.from("pembayaran").update(payload).eq("id_pembayaran", String(editing.id_pembayaran))) : await withRequestTimeout(supabase.from("pembayaran").insert(payload));
      if (result.error) throw new Error(result.error.message);
      toast(editing ? "Pembayaran berhasil diperbarui." : "Pembayaran berhasil dicatat."); editPayment(null); await refresh(); afterSave();
    } catch (cause) { toast(cause instanceof Error ? cause.message : "Pembayaran gagal disimpan.", "error"); }
    finally { setSaving(false); }
  };
  const remove = async () => {
    if (!supabase || !deleting) return;
    try { const result = await withRequestTimeout(supabase.from("pembayaran").delete().eq("id_pembayaran", String(deleting.id_pembayaran))); if (result.error) throw new Error(result.error.message); toast("Pembayaran dihapus; status invoice dihitung ulang otomatis."); setDeleting(null); editPayment(null); await refresh(); afterSave(); }
    catch (cause) { toast(cause instanceof Error ? cause.message : "Pembayaran gagal dihapus.", "error"); }
  };
  return <><Drawer title="Catat pembayaran" description={String(invoice.id_invoice) + " · " + String(invoice.nama_klien) + " · " + String(invoice.nama_proyek)} close={close}>
    <div className="drawer-balance"><span>Sisa tagihan</span><b>{formatRupiah(invoice.sisa_tagihan)}</b><StatusBadge value={String(invoice.status_bayar)} /></div>
    <form className="form-grid drawer-form" onSubmit={save}><label className="field">Tanggal pembayaran<input required type="date" value={form.tgl_bayar} onChange={event => setForm({ ...form, tgl_bayar: event.target.value })} /></label><label className="field">Metode<select value={form.metode} onChange={event => setForm({ ...form, metode: event.target.value })}>{methods.map(method => <option key={method}>{method}</option>)}</select></label><label className="field full">Jumlah (Rp)<div className="amount-entry"><input required type="text" inputMode="decimal" value={form.jumlah} onChange={event => setForm({ ...form, jumlah: event.target.value })} /><button type="button" className="button secondary small-button" onClick={() => setForm({ ...form, jumlah: String(balance) })}>Isi Sisa Tagihan</button></div></label><div className="drawer-actions"><button type="button" className="button secondary" onClick={() => editPayment(null)}>{editing ? "Batal ubah" : "Kosongkan"}</button><button className="button primary" disabled={saving}>{saving ? "Menyimpan…" : editing ? "Simpan perubahan" : "Catat pembayaran"}</button></div></form>
    <div className="drawer-history"><h3>Riwayat cicilan</h3>{history.length ? history.map(row => <div className="installment-row" key={String(row.id_pembayaran)}><div><b>{formatRupiah(row.jumlah)}</b><small>{formatDate(String(row.tgl_bayar))} · {row.metode}</small></div><div className="row-actions"><button type="button" aria-label="Ubah pembayaran" onClick={() => editPayment(row)}>✎</button><button type="button" className="danger-action" aria-label="Hapus pembayaran" onClick={() => setDeleting(row)}>⌫</button></div></div>) : <p className="muted">Belum ada cicilan pada invoice ini.</p>}</div>
  </Drawer>{deleting && <DeleteDialog title={"Hapus " + String(deleting.id_pembayaran) + "?"} detail="Database akan menghitung ulang status invoice setelah pembayaran dihapus." onClose={() => setDeleting(null)} onConfirm={() => void remove()} />}</>;
}

export function InvoiceDeleteAction({ invoice, afterDelete }: { invoice: BillingRow; afterDelete: () => void }) {
  const toast = useToast(); const [impact, setImpact] = useState<number | null>(null); const [confirming, setConfirming] = useState(false); const [busy, setBusy] = useState(false);
  const prepare = async () => {
    if (!supabase) return;
    setBusy(true);
    try {
      const result = await withRequestTimeout(supabase.from("pembayaran").select("id_pembayaran", { count: "exact", head: true }).eq("id_invoice", String(invoice.id_invoice)));
      if (result.error) throw new Error(result.error.message);
      setImpact(result.count ?? 0); setConfirming(true);
    } catch (cause) { toast(cause instanceof Error ? cause.message : "Dampak penghapusan gagal dihitung.", "error"); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    if (!supabase) return;
    setBusy(true);
    try { const result = await withRequestTimeout(supabase.from("invoice").delete().eq("id_invoice", String(invoice.id_invoice))); if (result.error) throw new Error(result.error.message); toast("Invoice dan pembayaran terkait berhasil dihapus."); setConfirming(false); afterDelete(); }
    catch (cause) { toast(cause instanceof Error ? cause.message : "Invoice gagal dihapus.", "error"); }
    finally { setBusy(false); }
  };
  return <>{<button type="button" className="row-icon danger-action" aria-label={"Hapus invoice " + String(invoice.id_invoice)} disabled={busy} onClick={() => void prepare()}>⌫</button>}{confirming && <DeleteDialog title={"Hapus invoice " + String(invoice.id_invoice) + "?"} detail={"Menghapus invoice ini juga akan menghapus " + String(impact ?? 0) + " pembayaran terkait."} onClose={() => setConfirming(false)} onConfirm={() => void remove()} />}</>;
}

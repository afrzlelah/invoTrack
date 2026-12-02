"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabase, formatDate, formatRupiah, withRequestTimeout } from "@/lib/supabase";
import { DataTable, DeleteDialog, StateMessage, StatusBadge } from "@/components/management";
import { PageHeading, useToast } from "@/components/app-shell";

type Row = Record<string, string | number | null | undefined>;
type Values = Record<string, string>;
const TASK_STATES = ["Belum Dikerjakan", "Dikerjakan", "Selesai"];
const PAY_METHODS = ["Transfer Bank", "E-Wallet", "QRIS", "Tunai"];
const blankTask: Values = { id_proyek: "", deskripsi: "", deadline: "", status_tugas: "Belum Dikerjakan", penanggung_jawab: "" };
const blankInvoice: Values = { id_proyek: "", tgl_terbit: "", jatuh_tempo: "", jumlah: "" };
const blankPayment: Values = { id_invoice: "", tgl_bayar: "", jumlah: "", metode: "Transfer Bank" };

function FormDialog({ title, eyebrow, onClose, children }: { title: string; eyebrow: string; onClose: () => void; children: React.ReactNode }) {
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const timer = window.setTimeout(() => document.querySelector<HTMLElement>("[role='dialog'] input, [role='dialog'] select")?.focus(), 0);
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onCloseRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => { window.clearTimeout(timer); window.removeEventListener("keydown", onKey); };
  }, []);
  return <div className="modal-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}><section role="dialog" aria-modal="true" className="modal"><div className="modal-heading"><div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2></div><button type="button" className="icon-button" aria-label="Tutup" onClick={onClose}>×</button></div>{children}</section></div>;
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[] }) {
  return <label className="filter-control"><span>{label}</span><select value={value} onChange={event => onChange(event.target.value)}>{options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
}

function todayLocalIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function addDays(value: string, days: number) {
  if (!value) return "";
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function errorMessage(cause: unknown, fallback: string) {
  return cause instanceof Error ? cause.message : fallback;
}

export function TaskManagement() {
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [projects, setProjects] = useState<Row[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [projectFilter, setProjectFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [personFilter, setPersonFilter] = useState("all");
  const [unfinishedOnly, setUnfinishedOnly] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<Values>(blankTask);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [changingStatus, setChangingStatus] = useState("");
  const [today, setToday] = useState("");

  useEffect(() => { const timer = window.setTimeout(() => setToday(todayLocalIso()), 0); return () => window.clearTimeout(timer); }, []);
  const load = useCallback(async () => {
    if (!supabase) return;
    setState("loading"); setError("");
    try {
      const [taskResult, projectResult] = await withRequestTimeout(Promise.all([
        supabase.from("tugas").select("*").order("deadline"),
        supabase.from("v_proyek_progres").select("id_proyek,nama,status,persen_progres").order("nama"),
      ]));
      if (taskResult.error || projectResult.error) throw new Error(taskResult.error?.message ?? projectResult.error?.message ?? "Data tidak dapat dimuat.");
      const projectMap = new Map<string, Row>((projectResult.data ?? []).map((row: Row) => [String(row.id_proyek), row]));
      setProjects(projectResult.data ?? []);
      setRows((taskResult.data ?? []).map((row: Row) => ({ ...row, nama_proyek: projectMap.get(String(row.id_proyek))?.nama ?? "Proyek tidak ditemukan" })));
      setState("ready");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Gagal memuat tugas."); setState("error"); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  const openForm = (row?: Row) => {
    setEditing(row ?? null);
    setForm(row ? { id_proyek: String(row.id_proyek ?? ""), deskripsi: String(row.deskripsi ?? ""), deadline: String(row.deadline ?? "").slice(0, 10), status_tugas: String(row.status_tugas ?? TASK_STATES[0]), penanggung_jawab: String(row.penanggung_jawab ?? "") } : { ...blankTask, id_proyek: String(projects[0]?.id_proyek ?? "") });
    setFormOpen(true);
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); if (!supabase) return;
    if (!form.id_proyek || !form.deskripsi.trim() || !form.deadline) { toast("Proyek, deskripsi, dan deadline wajib diisi.", "error"); return; }
    setSaving(true);
    const payload = { id_proyek: form.id_proyek, deskripsi: form.deskripsi.trim(), deadline: form.deadline, status_tugas: form.status_tugas, penanggung_jawab: form.penanggung_jawab.trim() || null };
    let result;
    try { result = await withRequestTimeout(editing ? supabase.from("tugas").update(payload).eq("id_tugas", String(editing.id_tugas)) : supabase.from("tugas").insert(payload)); }
    catch (cause) { setSaving(false); toast(errorMessage(cause, "Gagal menyimpan tugas."), "error"); return; }
    setSaving(false);
    if (result.error) { toast(result.error.message, "error"); return; }
    toast(editing ? "Perubahan tugas berhasil disimpan." : "Tugas baru berhasil ditambahkan."); setFormOpen(false); setEditing(null); await load();
  };
  const changeStatus = async (row: Row, status_tugas: string) => {
    if (!supabase) return; setChangingStatus(String(row.id_tugas));
    let updateError;
    try { ({ error: updateError } = await withRequestTimeout(supabase.from("tugas").update({ status_tugas }).eq("id_tugas", String(row.id_tugas)))); }
    catch (cause) { setChangingStatus(""); toast(errorMessage(cause, "Gagal mengubah status tugas."), "error"); return; }
    setChangingStatus("");
    if (updateError) { toast(updateError.message, "error"); return; }
    toast(`Status tugas diperbarui menjadi ${status_tugas}.`); await load();
  };
  const remove = async () => {
    if (!supabase || !deleting) return;
    let deleteError;
    try { ({ error: deleteError } = await withRequestTimeout(supabase.from("tugas").delete().eq("id_tugas", String(deleting.id_tugas)))); }
    catch (cause) { toast(errorMessage(cause, "Gagal menghapus tugas."), "error"); return; }
    if (deleteError) { toast(deleteError.message, "error"); return; }
    toast("Tugas berhasil dihapus."); setDeleting(null); await load();
  };
  const people = [...new Set(rows.map(row => String(row.penanggung_jawab ?? "")).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id"));
  const filtered = rows.filter(row => (projectFilter === "all" || row.id_proyek === projectFilter) && (statusFilter === "all" || row.status_tugas === statusFilter) && (personFilter === "all" || row.penanggung_jawab === personFilter) && (!unfinishedOnly || row.status_tugas !== "Selesai"));
  const taskColumns = [
    { key: "id_tugas", label: "ID", render: (row: Row) => <span className="mono">{row.id_tugas}</span> },
    { key: "deskripsi", label: "Tugas", render: (row: Row) => <div className="project-cell"><b>{row.deskripsi}</b><small>{row.id_proyek} · <Link className="project-detail-link" href={`/proyek/detail?id_proyek=${encodeURIComponent(String(row.id_proyek))}`}>{row.nama_proyek}</Link></small></div> },
    { key: "penanggung_jawab", label: "Penanggung jawab", render: (row: Row) => row.penanggung_jawab || <span className="muted">Belum ditentukan</span> },
    { key: "deadline", label: "Deadline", render: (row: Row) => {
      const deadline = String(row.deadline ?? "").slice(0, 10);
      const days = today ? Math.floor((Date.parse(`${deadline}T00:00:00`) - Date.parse(`${today}T00:00:00`)) / 86400000) : 99;
      const overdue = days < 0 && row.status_tugas !== "Selesai";
      const near = days >= 0 && days <= 7 && row.status_tugas !== "Selesai";
      return <div className="deadline-cell"><span>{formatDate(deadline)}</span>{overdue && <StatusBadge value="Terlambat" />}{near && <StatusBadge value="Jatuh Tempo <= 7 Hari" />}</div>;
    } },
    { key: "status_tugas", label: "Status", render: (row: Row) => <select className="inline-status" aria-label={`Ubah status ${row.id_tugas}`} disabled={changingStatus === String(row.id_tugas)} value={String(row.status_tugas)} onChange={event => void changeStatus(row, event.target.value)}>{TASK_STATES.map(status => <option key={status}>{status}</option>)}</select> },
  ];
  return <>
    <PageHeading eyebrow="DELIVERY & PROGRESS" title="Tugas" description="Kelola pekerjaan lintas proyek dan pantau deadline tim." action={<button type="button" className="button primary" onClick={() => openForm()}>＋ <span>Tambah tugas</span></button>} />
    <div className="section-toolbar operations-filters"><div><h2>Daftar tugas</h2><p className="muted">{filtered.length} tugas ditampilkan dari seluruh proyek</p></div><div className="filter-group"><FilterSelect label="Proyek" value={projectFilter} onChange={setProjectFilter} options={[{ value: "all", label: "Semua proyek" }, ...projects.map(row => ({ value: String(row.id_proyek), label: String(row.nama) }))]} /><FilterSelect label="Status" value={statusFilter} onChange={setStatusFilter} options={[{ value: "all", label: "Semua status" }, ...TASK_STATES.map(value => ({ value, label: value }))]} /><FilterSelect label="Penanggung jawab" value={personFilter} onChange={setPersonFilter} options={[{ value: "all", label: "Semua anggota" }, ...people.map(value => ({ value, label: value }))]} /><label className="toggle-filter"><input type="checkbox" checked={unfinishedOnly} onChange={event => setUnfinishedOnly(event.target.checked)} /><span>Hanya belum selesai</span></label></div></div>
    {state === "loading" ? <StateMessage kind="loading" message="Mengambil daftar tugas dari Supabase." /> : state === "error" ? <StateMessage kind="error" message={error} onRetry={() => void load()} /> : <DataTable columns={taskColumns} rows={filtered} getRowKey={row => String(row.id_tugas)} onEdit={openForm} onDelete={setDeleting} emptyText="Belum ada tugas yang sesuai. Tambahkan tugas untuk mulai." />}
    {formOpen && <FormDialog title={editing ? "Ubah tugas" : "Tambah tugas"} eyebrow="DATA TUGAS" onClose={() => setFormOpen(false)}><form className="form-grid" onSubmit={save}><label className="field full">Proyek<select required value={form.id_proyek} onChange={event => setForm({ ...form, id_proyek: event.target.value })}><option value="" disabled>Pilih proyek</option>{projects.map(row => <option key={String(row.id_proyek)} value={String(row.id_proyek)}>{row.nama}</option>)}</select></label><label className="field full">Deskripsi tugas<input required maxLength={255} value={form.deskripsi} onChange={event => setForm({ ...form, deskripsi: event.target.value })} placeholder="Contoh: Pengembangan modul laporan" /></label><label className="field">Deadline<input required type="date" value={form.deadline} onChange={event => setForm({ ...form, deadline: event.target.value })} /></label><label className="field">Status<select value={form.status_tugas} onChange={event => setForm({ ...form, status_tugas: event.target.value })}>{TASK_STATES.map(value => <option key={value}>{value}</option>)}</select></label><label className="field full">Penanggung jawab <span className="optional">(opsional)</span><input maxLength={50} value={form.penanggung_jawab} onChange={event => setForm({ ...form, penanggung_jawab: event.target.value })} placeholder="Nama anggota tim" /></label><div className="modal-actions"><button type="button" className="button secondary" onClick={() => setFormOpen(false)}>Batal</button><button className="button primary" disabled={saving || !projects.length}>{saving ? "Menyimpan…" : "Simpan tugas"}</button></div></form></FormDialog>}
    {deleting && <DeleteDialog title={`Hapus tugas ${deleting.id_tugas}?`} detail={`Tugas “${deleting.deskripsi}” akan dihapus permanen.`} onClose={() => setDeleting(null)} onConfirm={remove} />}
  </>;
}

export function InvoiceManagement() {
  const toast = useToast();
  const searchParams = useSearchParams();
  const [rows, setRows] = useState<Row[]>([]); const [projects, setProjects] = useState<Row[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading"); const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("all"); const [clientFilter, setClientFilter] = useState("all");
  const [editing, setEditing] = useState<Row | null>(null); const [formOpen, setFormOpen] = useState(false); const [form, setForm] = useState<Values>(blankInvoice); const [saving, setSaving] = useState(false); const [deleting, setDeleting] = useState<Row | null>(null);
  const [today, setToday] = useState("");
  const [prefillApplied, setPrefillApplied] = useState("");
  useEffect(() => { const timer = window.setTimeout(() => setToday(todayLocalIso()), 0); return () => window.clearTimeout(timer); }, []);
  const load = useCallback(async () => {
    if (!supabase) return; setState("loading"); setError("");
    try {
      const [invoices, projectRows] = await withRequestTimeout(Promise.all([supabase.from("v_invoice_piutang").select("*").order("tgl_terbit", { ascending: false }), supabase.from("v_proyek_progres").select("*").order("nama")]));
      if (invoices.error || projectRows.error) throw new Error(invoices.error?.message ?? projectRows.error?.message ?? "Data tidak dapat dimuat.");
      setRows(invoices.data ?? []); setProjects(projectRows.data ?? []); setState("ready");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Gagal memuat invoice."); setState("error"); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);
  const openForm = useCallback((row?: Row, suggested?: Row) => {
    const current = today || todayLocalIso(); const issue = String(row?.tgl_terbit ?? current).slice(0, 10);
    setEditing(row ?? null);
    setForm({ id_proyek: String(row?.id_proyek ?? suggested?.id_proyek ?? projects[0]?.id_proyek ?? ""), tgl_terbit: issue, jatuh_tempo: String(row?.jatuh_tempo ?? addDays(issue, 14)).slice(0, 10), jumlah: String(row?.jumlah ?? suggested?.layak_tagih_rp ?? "") });
    setFormOpen(true);
  }, [projects, today]);
  const prefillProjectId = searchParams.get("proyek") ?? "";
  const prefillAmount = searchParams.get("jumlah") ?? "";
  useEffect(() => {
    const key = `${prefillProjectId}:${prefillAmount}`;
    if (state !== "ready" || !prefillProjectId || prefillApplied === key) return;
    const selected = projects.find(project => String(project.id_proyek) === prefillProjectId);
    if (!selected) return;
    const timer = window.setTimeout(() => {
      openForm(undefined, { ...selected, layak_tagih_rp: Number(prefillAmount) || selected.layak_tagih_rp });
      setPrefillApplied(key);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [state, prefillProjectId, prefillAmount, prefillApplied, projects, openForm]);
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); if (!supabase) return;
    const amount = Number(form.jumlah);
    if (!form.id_proyek || !form.tgl_terbit || !form.jatuh_tempo || !Number.isFinite(amount) || amount <= 0) { toast("Lengkapi proyek, tanggal, dan jumlah invoice yang valid.", "error"); return; }
    if (form.jatuh_tempo < form.tgl_terbit) { toast("Jatuh tempo tidak boleh sebelum tanggal terbit.", "error"); return; }
    setSaving(true);
    const payload = { id_proyek: form.id_proyek, tgl_terbit: form.tgl_terbit, jatuh_tempo: form.jatuh_tempo, jumlah: amount };
    let result;
    try { result = await withRequestTimeout(editing ? supabase.from("invoice").update(payload).eq("id_invoice", String(editing.id_invoice)) : supabase.from("invoice").insert(payload)); }
    catch (cause) { setSaving(false); toast(errorMessage(cause, "Gagal menyimpan invoice."), "error"); return; }
    setSaving(false);
    if (result.error) { toast(result.error.message, "error"); return; }
    toast(editing ? "Perubahan invoice berhasil disimpan." : "Invoice berhasil dibuat."); setFormOpen(false); setEditing(null); await load();
  };
  const remove = async () => { if (!supabase || !deleting) return; let deleteError; try { ({ error: deleteError } = await withRequestTimeout(supabase.from("invoice").delete().eq("id_invoice", String(deleting.id_invoice)))); } catch (cause) { toast(errorMessage(cause, "Gagal menghapus invoice."), "error"); return; } if (deleteError) { toast(deleteError.message, "error"); return; } toast("Invoice dan pembayaran terkait berhasil dihapus."); setDeleting(null); await load(); };
  const selectedProject = projects.find(row => String(row.id_proyek) === form.id_proyek);
  const billedBeforeThis = Number(selectedProject?.total_ditagih ?? 0) - (editing && String(editing.id_proyek) === form.id_proyek ? Number(editing.jumlah ?? 0) : 0);
  const contractRemaining = Math.max(0, Number(selectedProject?.nilai_kontrak ?? 0) - billedBeforeThis);
  const statuses = [...new Set(rows.map(row => String(row.status_tagihan ?? "")))].filter(Boolean).sort();
  const clients = [...new Map(rows.map(row => [String(row.id_klien), String(row.nama_klien)])).entries()].sort((a, b) => a[1].localeCompare(b[1], "id"));
  const filtered = rows.filter(row => (statusFilter === "all" || row.status_tagihan === statusFilter) && (clientFilter === "all" || row.id_klien === clientFilter));
  const columns = [
    { key: "id_invoice", label: "ID", render: (row: Row) => <span className="mono">{row.id_invoice}</span> },
    { key: "nama_klien", label: "Klien" },
    { key: "nama_proyek", label: "Proyek", render: (row: Row) => <Link className="project-detail-link" href={`/proyek/detail?id_proyek=${encodeURIComponent(String(row.id_proyek))}`}>{row.nama_proyek}</Link> },
    { key: "tgl_terbit", label: "Terbit", render: (row: Row) => formatDate(String(row.tgl_terbit ?? "")) },
    { key: "jatuh_tempo", label: "Jatuh tempo", render: (row: Row) => <div className="deadline-cell"><span>{formatDate(String(row.jatuh_tempo ?? ""))}</span><StatusBadge value={String(row.status_tagihan)} /></div> },
    { key: "jumlah", label: "Jumlah", render: (row: Row) => formatRupiah(row.jumlah) },
    { key: "total_dibayar", label: "Dibayar", render: (row: Row) => formatRupiah(row.total_dibayar) },
    { key: "sisa_tagihan", label: "Sisa tagihan", render: (row: Row) => <b className="money-cell">{formatRupiah(row.sisa_tagihan)}</b> },
    { key: "status_bayar", label: "Pembayaran", render: (row: Row) => <StatusBadge value={String(row.status_bayar)} /> },
  ];
  return <>
    <PageHeading eyebrow="BILLING & COLLECTION" title="Invoice" description="Terbitkan invoice dan pantau jatuh tempo serta sisa tagihan." action={<button type="button" className="button primary" onClick={() => openForm()}>＋ <span>Buat invoice</span></button>} />
    <section className="source-summary recommendation-panel"><div className="summary-title"><div><p className="eyebrow">PELUANG PENAGIHAN</p><h2>Rekomendasi Penagihan</h2></div><span className="summary-icon" aria-hidden="true">↗</span></div><div className="recommendation-list">{projects.filter(row => Number(row.layak_tagih_rp) > 0).map(row => <div className="recommendation-row" key={String(row.id_proyek)}><div><b>{row.nama}</b><small>{row.id_proyek} · {row.nama_klien}</small></div><strong>{formatRupiah(row.layak_tagih_rp)}</strong><button type="button" className="button secondary small-button" onClick={() => openForm(undefined, row)}>Buat Invoice</button></div>)}{!projects.some(row => Number(row.layak_tagih_rp) > 0) && <p className="muted recommendation-empty">Belum ada proyek dengan progres yang siap ditagihkan.</p>}</div></section>
    <div className="section-toolbar operations-filters"><div><h2>Daftar invoice</h2><p className="muted">{filtered.length} invoice ditampilkan</p></div><div className="filter-group"><FilterSelect label="Status tagihan" value={statusFilter} onChange={setStatusFilter} options={[{ value: "all", label: "Semua status" }, ...statuses.map(value => ({ value, label: value }))]} /><FilterSelect label="Klien" value={clientFilter} onChange={setClientFilter} options={[{ value: "all", label: "Semua klien" }, ...clients.map(([value, label]) => ({ value, label }))]} /></div></div>
    {state === "loading" ? <StateMessage kind="loading" message="Mengambil invoice dan status tagihannya." /> : state === "error" ? <StateMessage kind="error" message={error} onRetry={() => void load()} /> : <DataTable columns={columns} rows={filtered} getRowKey={row => String(row.id_invoice)} onEdit={openForm} onDelete={setDeleting} emptyText="Belum ada invoice. Buat invoice atau gunakan rekomendasi penagihan." />}
    {formOpen && <FormDialog title={editing ? "Ubah invoice" : "Buat invoice"} eyebrow="DATA PENAGIHAN" onClose={() => setFormOpen(false)}><form className="form-grid" onSubmit={save}><label className="field full">Proyek<select required value={form.id_proyek} onChange={event => setForm({ ...form, id_proyek: event.target.value })}><option value="" disabled>Pilih proyek</option>{projects.map(row => <option key={String(row.id_proyek)} value={String(row.id_proyek)}>{row.nama} · {row.nama_klien}</option>)}</select></label>{selectedProject && <div className="billing-context full"><div><span>Nilai kontrak</span><b>{formatRupiah(selectedProject.nilai_kontrak)}</b></div><div><span>Sudah ditagih</span><b>{formatRupiah(billedBeforeThis)}</b></div><div><span>Sisa kontrak</span><b>{formatRupiah(contractRemaining)}</b></div><div><span>Layak ditagih</span><b>{formatRupiah(selectedProject.layak_tagih_rp)}</b></div></div>}<label className="field">Tanggal terbit<input required type="date" value={form.tgl_terbit} onChange={event => setForm({ ...form, tgl_terbit: event.target.value, jatuh_tempo: addDays(event.target.value, 14) })} /></label><label className="field">Jatuh tempo<input required type="date" min={form.tgl_terbit} value={form.jatuh_tempo} onChange={event => setForm({ ...form, jatuh_tempo: event.target.value })} /><small className="field-hint">Default 14 hari setelah tanggal terbit.</small></label><label className="field full">Jumlah invoice (Rp)<input required type="number" min="1" step="1000" value={form.jumlah} onChange={event => setForm({ ...form, jumlah: event.target.value })} placeholder="Jumlah penagihan" /></label><div className="modal-actions"><button type="button" className="button secondary" onClick={() => setFormOpen(false)}>Batal</button><button className="button primary" disabled={saving || !projects.length}>{saving ? "Menyimpan…" : "Simpan invoice"}</button></div></form></FormDialog>}
    {deleting && <DeleteDialog title={`Hapus invoice ${deleting.id_invoice}?`} detail="Menghapus invoice ini juga akan menghapus seluruh pembayaran terkait." onClose={() => setDeleting(null)} onConfirm={remove} />}
  </>;
}

export function PaymentManagement() {
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>([]); const [invoices, setInvoices] = useState<Row[]>([]); const [receivables, setReceivables] = useState<Row[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading"); const [error, setError] = useState("");
  const [methodFilter, setMethodFilter] = useState("all"); const [fromDate, setFromDate] = useState(""); const [toDate, setToDate] = useState("");
  const [editing, setEditing] = useState<Row | null>(null); const [formOpen, setFormOpen] = useState(false); const [form, setForm] = useState<Values>(blankPayment); const [saving, setSaving] = useState(false); const [deleting, setDeleting] = useState<Row | null>(null);
  const load = useCallback(async () => {
    if (!supabase) return; setState("loading"); setError("");
    try {
      const [payments, invoiceRows, clients] = await withRequestTimeout(Promise.all([
        supabase.from("pembayaran").select("*").order("tgl_bayar", { ascending: false }),
        supabase.from("v_invoice_piutang").select("*").order("jatuh_tempo"),
        supabase.from("v_klien_rekap").select("*").order("total_piutang", { ascending: false }),
      ]));
      if (payments.error || invoiceRows.error || clients.error) throw new Error(payments.error?.message ?? invoiceRows.error?.message ?? clients.error?.message ?? "Data tidak dapat dimuat.");
      const invoiceMap = new Map<string, Row>((invoiceRows.data ?? []).map((row: Row) => [String(row.id_invoice), row]));
      setInvoices(invoiceRows.data ?? []); setReceivables(clients.data ?? []);
      setRows((payments.data ?? []).map((row: Row) => {
        const invoice = invoiceMap.get(String(row.id_invoice));
        return { ...row, nama_klien: invoice?.nama_klien, nama_proyek: invoice?.nama_proyek, id_proyek: invoice?.id_proyek };
      }));
      setState("ready");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Gagal memuat pembayaran."); setState("error"); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);
  const openForm = (row?: Row) => { setEditing(row ?? null); setForm(row ? { id_invoice: String(row.id_invoice ?? ""), tgl_bayar: String(row.tgl_bayar ?? "").slice(0, 10), jumlah: String(row.jumlah ?? ""), metode: String(row.metode ?? PAY_METHODS[0]) } : { ...blankPayment, id_invoice: String(invoices.find(invoice => invoice.status_bayar !== "Lunas")?.id_invoice ?? ""), tgl_bayar: todayLocalIso() }); setFormOpen(true); };
  const selectedInvoice = invoices.find(row => String(row.id_invoice) === form.id_invoice);
  const availableBalance = Math.max(0, Number(selectedInvoice?.sisa_tagihan ?? 0) + (editing && String(editing.id_invoice) === form.id_invoice ? Number(editing.jumlah ?? 0) : 0));
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); if (!supabase) return;
    const amount = Number(form.jumlah);
    if (!form.id_invoice || !form.tgl_bayar || !Number.isFinite(amount) || amount <= 0) { toast("Pilih invoice, tanggal, dan jumlah pembayaran yang valid.", "error"); return; }
    setSaving(true);
    const payload = { id_invoice: form.id_invoice, tgl_bayar: form.tgl_bayar, jumlah: amount, metode: form.metode };
    let result;
    try { result = await withRequestTimeout(editing ? supabase.from("pembayaran").update(payload).eq("id_pembayaran", String(editing.id_pembayaran)) : supabase.from("pembayaran").insert(payload)); }
    catch (cause) { setSaving(false); toast(errorMessage(cause, "Gagal menyimpan pembayaran."), "error"); return; }
    setSaving(false);
    if (result.error) { toast(result.error.message, "error"); return; }
    toast(editing ? "Perubahan pembayaran berhasil disimpan." : "Pembayaran berhasil dicatat."); setFormOpen(false); setEditing(null); await load();
  };
  const remove = async () => { if (!supabase || !deleting) return; let deleteError; try { ({ error: deleteError } = await withRequestTimeout(supabase.from("pembayaran").delete().eq("id_pembayaran", String(deleting.id_pembayaran)))); } catch (cause) { toast(errorMessage(cause, "Gagal menghapus pembayaran."), "error"); return; } if (deleteError) { toast(deleteError.message, "error"); return; } toast("Pembayaran berhasil dihapus dan status invoice diperbarui."); setDeleting(null); await load(); };
  const filtered = rows.filter(row => (methodFilter === "all" || row.metode === methodFilter) && (!fromDate || String(row.tgl_bayar) >= fromDate) && (!toDate || String(row.tgl_bayar) <= toDate));
  const columns = [
    { key: "id_pembayaran", label: "ID", render: (row: Row) => <span className="mono">{row.id_pembayaran}</span> },
    { key: "tgl_bayar", label: "Tanggal", render: (row: Row) => formatDate(String(row.tgl_bayar ?? "")) },
    { key: "id_invoice", label: "Invoice", render: (row: Row) => <span className="mono">{row.id_invoice}</span> },
    { key: "nama_klien", label: "Klien" },
    { key: "nama_proyek", label: "Proyek", render: (row: Row) => <Link className="project-detail-link" href={`/proyek/detail?id_proyek=${encodeURIComponent(String(row.id_proyek))}`}>{row.nama_proyek}</Link> },
    { key: "jumlah", label: "Jumlah", render: (row: Row) => <b className="money-cell">{formatRupiah(row.jumlah)}</b> },
    { key: "metode", label: "Metode", render: (row: Row) => <span className="source-label">{row.metode}</span> },
  ];
  return <>
    <PageHeading eyebrow="CASH FLOW & RECEIVABLES" title="Pembayaran" description="Catat cicilan dan pantau piutang klien dari satu tempat." action={<button type="button" className="button primary" onClick={() => openForm()}>＋ <span>Catat pembayaran</span></button>} />
    <div className="receivables-panel"><div className="panel-heading"><div><p className="eyebrow">TINDAK LANJUT</p><h2>Piutang Per Klien</h2></div><span className="summary-icon" aria-hidden="true">◷</span></div><div className="receivable-list">{receivables.map((row, index) => <div className="receivable-row" key={String(row.id_klien)}><span className="receivable-rank">{String(index + 1).padStart(2, "0")}</span><div className="receivable-client"><b>{row.nama}</b><small>{row.jumlah_proyek ?? 0} proyek · {row.sumber_klien}</small></div><b className={Number(row.total_piutang) > 0 ? "receivable-amount" : "receivable-clear"}>{formatRupiah(row.total_piutang)}</b></div>)}{state === "ready" && !receivables.length && <p className="muted">Belum ada data piutang klien.</p>}{state === "loading" && <p className="muted">Memuat ringkasan piutang…</p>}</div></div>
    <div className="section-toolbar operations-filters"><div><h2>Riwayat pembayaran</h2><p className="muted">{filtered.length} pembayaran ditampilkan</p></div><div className="filter-group"><FilterSelect label="Metode" value={methodFilter} onChange={setMethodFilter} options={[{ value: "all", label: "Semua metode" }, ...PAY_METHODS.map(value => ({ value, label: value }))]} /><label className="filter-control date-filter"><span>Dari</span><input type="date" value={fromDate} onChange={event => setFromDate(event.target.value)} /></label><label className="filter-control date-filter"><span>Sampai</span><input type="date" value={toDate} onChange={event => setToDate(event.target.value)} /></label></div></div>
    {state === "loading" ? <StateMessage kind="loading" message="Mengambil riwayat pembayaran." /> : state === "error" ? <StateMessage kind="error" message={error} onRetry={() => void load()} /> : <DataTable columns={columns} rows={filtered} getRowKey={row => String(row.id_pembayaran)} onEdit={openForm} onDelete={setDeleting} emptyText="Belum ada pembayaran pada rentang ini." />}
    {formOpen && <FormDialog title={editing ? "Ubah pembayaran" : "Catat pembayaran"} eyebrow="DATA PEMBAYARAN" onClose={() => setFormOpen(false)}><form className="form-grid" onSubmit={save}><label className="field full">Invoice<select required value={form.id_invoice} onChange={event => setForm({ ...form, id_invoice: event.target.value })}><option value="" disabled>Pilih invoice belum lunas</option>{invoices.filter(row => row.status_bayar !== "Lunas" || String(row.id_invoice) === String(editing?.id_invoice)).map(row => { const balance = Number(row.sisa_tagihan ?? 0) + (editing && String(editing.id_invoice) === String(row.id_invoice) ? Number(editing.jumlah ?? 0) : 0); return <option key={String(row.id_invoice)} value={String(row.id_invoice)}>{row.id_invoice} · {row.nama_klien} · sisa {formatRupiah(balance)}</option>; })}</select></label>{selectedInvoice && <div className="billing-context full"><div><span>Klien</span><b>{selectedInvoice.nama_klien}</b></div><div><span>Proyek</span><b>{selectedInvoice.nama_proyek}</b></div><div><span>Sisa tagihan</span><b>{formatRupiah(availableBalance)}</b></div></div>}<label className="field">Tanggal pembayaran<input required type="date" value={form.tgl_bayar} onChange={event => setForm({ ...form, tgl_bayar: event.target.value })} /></label><label className="field">Metode<select value={form.metode} onChange={event => setForm({ ...form, metode: event.target.value })}>{PAY_METHODS.map(value => <option key={value}>{value}</option>)}</select></label><label className="field full">Jumlah pembayaran (Rp)<div className="amount-entry"><input required type="number" min="1" step="1000" value={form.jumlah} onChange={event => setForm({ ...form, jumlah: event.target.value })} placeholder="Masukkan jumlah" /><button type="button" className="button secondary small-button" disabled={!selectedInvoice || availableBalance <= 0} onClick={() => setForm({ ...form, jumlah: String(availableBalance) })}>Isi Sisa Tagihan</button></div></label><div className="modal-actions"><button type="button" className="button secondary" onClick={() => setFormOpen(false)}>Batal</button><button className="button primary" disabled={saving || !invoices.length}>{saving ? "Menyimpan…" : "Simpan pembayaran"}</button></div></form></FormDialog>}
    {deleting && <DeleteDialog title={`Hapus pembayaran ${deleting.id_pembayaran}?`} detail={`Invoice ${deleting.id_invoice} akan dihitung ulang otomatis setelah pembayaran dihapus.`} onClose={() => setDeleting(null)} onConfirm={remove} />}
  </>;
}

export function ProjectDetail() {
  const params = useSearchParams();
  const projectId = params.get("id_proyek") ?? "";
  const [project, setProject] = useState<Row | null>(null); const [tasks, setTasks] = useState<Row[]>([]); const [invoices, setInvoices] = useState<Row[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading"); const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!supabase || !projectId) { setError("ID proyek tidak ditemukan."); setState("error"); return; }
    setState("loading"); setError("");
    try {
      const [projectResult, taskResult, invoiceResult] = await withRequestTimeout(Promise.all([
        supabase.from("v_proyek_progres").select("*").eq("id_proyek", projectId).maybeSingle(),
        supabase.from("tugas").select("*").eq("id_proyek", projectId).order("deadline"),
        supabase.from("v_invoice_piutang").select("*").eq("id_proyek", projectId).order("tgl_terbit", { ascending: false }),
      ]));
      if (projectResult.error || taskResult.error || invoiceResult.error) throw new Error(projectResult.error?.message ?? taskResult.error?.message ?? invoiceResult.error?.message ?? "Data tidak dapat dimuat.");
      if (!projectResult.data) { setError("Proyek tidak ditemukan."); setState("error"); return; }
      setProject(projectResult.data); setTasks(taskResult.data ?? []); setInvoices(invoiceResult.data ?? []); setState("ready");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Gagal memuat detail proyek."); setState("error"); }
  }, [projectId]);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);
  const taskColumns = [
    { key: "id_tugas", label: "ID", render: (row: Row) => <span className="mono">{row.id_tugas}</span> },
    { key: "deskripsi", label: "Tugas" },
    { key: "penanggung_jawab", label: "Penanggung jawab", render: (row: Row) => row.penanggung_jawab || <span className="muted">Belum ditentukan</span> },
    { key: "deadline", label: "Deadline", render: (row: Row) => formatDate(String(row.deadline ?? "")) },
    { key: "status_tugas", label: "Status", render: (row: Row) => <StatusBadge value={String(row.status_tugas)} /> },
  ];
  const invoiceColumns = [
    { key: "id_invoice", label: "ID", render: (row: Row) => <span className="mono">{row.id_invoice}</span> },
    { key: "tgl_terbit", label: "Terbit", render: (row: Row) => formatDate(String(row.tgl_terbit ?? "")) },
    { key: "jatuh_tempo", label: "Jatuh tempo", render: (row: Row) => <div className="deadline-cell">{formatDate(String(row.jatuh_tempo ?? ""))}<StatusBadge value={String(row.status_tagihan)} /></div> },
    { key: "jumlah", label: "Jumlah", render: (row: Row) => formatRupiah(row.jumlah) },
    { key: "sisa_tagihan", label: "Sisa", render: (row: Row) => formatRupiah(row.sisa_tagihan) },
    { key: "status_bayar", label: "Status pembayaran", render: (row: Row) => <StatusBadge value={String(row.status_bayar)} /> },
  ];
  return <>
    <PageHeading eyebrow="PROJECT DETAIL" title={String(project?.nama ?? "Detail proyek")} description={project ? `${project.id_proyek} · ${project.nama_klien}` : "Tugas, progres, dan penagihan proyek."} action={<Link className="button secondary" href="/proyek">← Kembali ke proyek</Link>} />
    {state === "loading" ? <StateMessage kind="loading" message="Memuat detail proyek." /> : state === "error" ? <StateMessage kind="error" message={error} onRetry={() => void load()} /> : project && <>
      <div className="detail-progress-panel"><div className="detail-progress-head"><div><p className="eyebrow">PROGRES PEKERJAAN</p><h2>{Number(project.tugas_selesai ?? 0)} dari {Number(project.jumlah_tugas ?? 0)} tugas selesai</h2></div><strong>{Number(project.persen_progres ?? 0).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%</strong></div><div className="progress-track detail-progress-track"><span style={{ width: `${Math.min(100, Number(project.persen_progres ?? 0))}%` }} /></div><div className="detail-project-meta"><span>Status <StatusBadge value={String(project.status)} /></span><span>Nilai kontrak <b>{formatRupiah(project.nilai_kontrak)}</b></span><span>Layak ditagih <b>{formatRupiah(project.layak_tagih_rp)}</b></span></div></div>
      <div className="detail-section"><div className="section-toolbar"><div><h2>Tugas proyek</h2><p className="muted">{tasks.length} tugas terdaftar</p></div><Link className="button secondary small-button" href="/tugas">Kelola semua tugas</Link></div>{tasks.length ? <DataTable columns={taskColumns} rows={tasks} getRowKey={row => String(row.id_tugas)} emptyText="Belum ada tugas pada proyek ini." /> : <StateMessage kind="empty" message="Belum ada tugas pada proyek ini." />}</div>
      <div className="detail-section"><div className="section-toolbar"><div><h2>Invoice proyek</h2><p className="muted">Tagihan dan status jatuh tempo</p></div><Link className="button secondary small-button" href="/invoice">Kelola invoice</Link></div>{invoices.length ? <DataTable columns={invoiceColumns} rows={invoices} getRowKey={row => String(row.id_invoice)} emptyText="Belum ada invoice pada proyek ini." /> : <StateMessage kind="empty" message="Belum ada invoice pada proyek ini." />}</div>
    </>}
  </>;
}

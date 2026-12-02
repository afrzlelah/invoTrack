"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { supabase, SOURCES, PROJECT_STATUSES, formatRupiah, formatDate, withRequestTimeout } from "@/lib/supabase";
import { PageHeading, useToast } from "@/components/app-shell";
import { pesanError } from "@/lib/pesanError";

type AnyRow = Record<string, string | number | null | undefined>;
type FormValues = Record<string, string>;
const blankClient: FormValues = { nama: "", email: "", asal_kota: "", sumber_klien: "Lainnya" };
const blankProject: FormValues = { nama: "", id_klien: "", status: "Direncanakan", nilai_kontrak: "" };

export function StateMessage({ kind, message, onRetry }: { kind: "loading" | "empty" | "error"; message: string; onRetry?: () => void }) {
  return <div className={`state-message ${kind}`}>{kind === "loading" ? <span className="spinner" /> : <span className="state-icon" aria-hidden="true">{kind === "error" ? "!" : "◌"}</span>}<b>{kind === "loading" ? "Memuat data" : kind === "error" ? "Data belum dapat dimuat" : "Belum ada data"}</b><p>{kind === "error" ? pesanError(message) : message}</p>{onRetry && <button type="button" className="button secondary small-button" onClick={onRetry}>Coba lagi</button>}</div>;
}

export function StatusBadge({ value }: { value: string }) {
  const tone = value === "Berjalan" || value === "Dikerjakan" || value === "Sebagian" ? "blue" : value === "Selesai" || value === "Lunas" ? "green" : value === "Dibatalkan" ? "gray" : value === "Terlambat" ? "red" : "amber";
  return <span className={`badge ${tone}`}><i aria-hidden="true" />{value}</span>;
}

export function DataTable({ columns, rows, onEdit, onDelete, emptyText, getRowKey }: { columns: { key: string; label: string; render?: (row: AnyRow) => React.ReactNode; sortable?: boolean }[]; rows: AnyRow[]; onEdit?: (row: AnyRow) => void; onDelete?: (row: AnyRow) => void; emptyText: string; getRowKey?: (row: AnyRow) => string }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({ key: "", desc: false });
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const found = rows.filter(row => !q || Object.values(row).some(value => String(value ?? "").toLowerCase().includes(q)));
    if (!sort.key) return found;
    return [...found].sort((a, b) => String(a[sort.key] ?? "").localeCompare(String(b[sort.key] ?? ""), "id", { numeric: true }) * (sort.desc ? -1 : 1));
  }, [rows, query, sort]);
  return <div className="table-panel"><div className="table-tools"><label className="search-box"><span aria-hidden="true">⌕</span><input ref={searchRef} aria-label="Cari data" placeholder="Cari nama atau informasi…" value={query} onChange={e => setQuery(e.target.value)} /><kbd>⌘ K</kbd></label><span className="result-count">{visible.length} data</span></div><div className="table-scroll"><table><thead><tr>{columns.map(col => <th key={col.key}><button type="button" className="sort-button" onClick={() => col.sortable !== false && setSort(prev => ({ key: col.key, desc: prev.key === col.key ? !prev.desc : false }))}>{col.label}{sort.key === col.key ? (sort.desc ? " ↓" : " ↑") : col.sortable === false ? "" : " ↕"}</button></th>)}{(onEdit || onDelete) && <th>Aksi</th>}</tr></thead><tbody>{visible.map((row,index) => <tr key={getRowKey?.(row) ?? String(row.id_pembayaran ?? row.id_invoice ?? row.id_tugas ?? row.id_proyek ?? row.id_klien ?? index)}>{columns.map(col => <td key={col.key}>{col.render ? col.render(row) : row[col.key] ?? "—"}</td>)}{(onEdit || onDelete) && <td><div className="row-actions">{onEdit && <button type="button" aria-label="Ubah" title="Ubah" onClick={() => onEdit(row)}>✎</button>}{onDelete && <button type="button" aria-label="Hapus" title="Hapus" className="danger-action" onClick={() => onDelete(row)}>⌫</button>}</div></td>}</tr>)}{!visible.length && <tr><td colSpan={columns.length + ((onEdit || onDelete) ? 1 : 0)}><div className="table-empty">{rows.length ? "Tidak ada data yang cocok dengan pencarian." : emptyText}</div></td></tr>}</tbody></table></div></div>;
}

export function ClientManagement() {
  const toast = useToast();
  const params = useSearchParams();
  const selectedClientId = params.get("id_klien") ?? "";
  const [rows, setRows] = useState<AnyRow[]>([]);
  const [clientProjects, setClientProjects] = useState<AnyRow[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [sources, setSources] = useState<AnyRow[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("Semua sumber");
  const [editing, setEditing] = useState<AnyRow | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormValues>(blankClient);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<AnyRow | null>(null);
  const [impact, setImpact] = useState<AnyRow | null>(null);

  useEffect(() => {
    if (!formOpen) return;
    const timer = window.setTimeout(() => document.querySelector<HTMLElement>("[aria-labelledby='client-form-title'] input")?.focus(), 0);
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setFormOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => { window.clearTimeout(timer); window.removeEventListener("keydown", onKey); };
  }, [formOpen]);

  const load = useCallback(async () => {
    if (!supabase) return;
    setStatus("loading"); setError("");
    try {
      const [clients, summary] = await withRequestTimeout(Promise.all([supabase.from("klien").select("*").order("nama"), supabase.from("v_klien_rekap").select("*")]));
      if (clients.error || summary.error) { setError(clients.error?.message ?? summary.error?.message ?? "Gagal memuat data."); setStatus("error"); return; }
      const rekap = new Map<string, AnyRow>((summary.data ?? []).map((r: AnyRow) => [String(r.id_klien), r]));
      setRows((clients.data ?? []).map((r: AnyRow) => ({ ...r, ...(rekap.get(String(r.id_klien)) ?? {}) })));
      const { data: sourceRows, error: sourceError } = await withRequestTimeout(supabase.from("v_rekap_sumber_klien").select("*").order("sumber_klien"));
      if (sourceError) { setError(sourceError.message); setStatus("error"); return; }
      setSources(sourceRows ?? []); setStatus("ready");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal memuat data klien."); setStatus("error");
    }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);
  useEffect(() => {
    const client = supabase;
    if (!client || !selectedClientId) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setProjectsLoading(true);
      void withRequestTimeout(client.from("v_proyek_progres").select("*").eq("id_klien", selectedClientId).order("nama"))
        .then(result => { if (!active) return; if (result.error) toast(result.error.message, "error"); else setClientProjects(result.data ?? []); })
        .catch(cause => { if (active) toast(cause instanceof Error ? cause.message : "Proyek klien gagal dimuat.", "error"); })
        .finally(() => { if (active) setProjectsLoading(false); });
    }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [selectedClientId, toast]);

  const openForm = (row?: AnyRow) => { setEditing(row ?? null); setFormOpen(true); setForm(row ? { nama: String(row.nama ?? ""), email: String(row.email ?? ""), asal_kota: String(row.asal_kota ?? ""), sumber_klien: String(row.sumber_klien ?? "Lainnya") } : { ...blankClient }); };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (!supabase) return;
    setBusy(true);
    const email = String(form.email).trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) { toast("Format email tidak valid.", "error"); setBusy(false); return; }
    const duplicate = await supabase.from("klien").select("id_klien").eq("email", email).maybeSingle();
    if (duplicate.data && duplicate.data.id_klien !== editing?.id_klien) { toast("Email sudah digunakan oleh klien lain.", "error"); setBusy(false); return; }
    const payload = { nama: String(form.nama).trim(), email, asal_kota: String(form.asal_kota).trim() || null, sumber_klien: form.sumber_klien };
    const result = editing ? await supabase.from("klien").update(payload).eq("id_klien", String(editing.id_klien)) : await supabase.from("klien").insert(payload);
    setBusy(false);
    if (result.error) { toast(result.error.message, "error"); return; }
    toast(editing ? "Perubahan klien berhasil disimpan." : "Klien baru berhasil ditambahkan."); setEditing(null); setFormOpen(false); await load();
  };
  const prepareDelete = async (row: AnyRow) => {
    if (!supabase) return;
    const { data: projects, error } = await supabase.from("proyek").select("id_proyek").eq("id_klien", String(row.id_klien));
    if (error) { toast(error.message, "error"); return; }
    const projectIds = (projects ?? []).map((p: AnyRow) => p.id_proyek);
    let tasks = 0, invoices: AnyRow[] = [];
    if (projectIds.length) {
      const [taskData, invoiceData] = await Promise.all([supabase.from("tugas").select("id_tugas", { count: "exact", head: true }).in("id_proyek", projectIds), supabase.from("invoice").select("id_invoice").in("id_proyek", projectIds)]);
      if (taskData.error || invoiceData.error) { toast(taskData.error?.message ?? invoiceData.error?.message ?? "Gagal menghitung dampak.", "error"); return; }
      tasks = taskData.count ?? 0; invoices = invoiceData.data ?? [];
    }
    let payments = 0;
    if (invoices.length) { const p = await supabase.from("pembayaran").select("id_pembayaran", { count: "exact", head: true }).in("id_invoice", invoices.map((i: AnyRow) => i.id_invoice)); if (p.error) { toast(p.error.message, "error"); return; } payments = p.count ?? 0; }
    setImpact({ projects: projectIds.length, tasks, invoices: invoices.length, payments }); setDeleting(row);
  };
  const confirmDelete = async () => { if (!supabase || !deleting) return; const { error: err } = await supabase.from("klien").delete().eq("id_klien", String(deleting.id_klien)); if (err) toast(err.message, "error"); else { toast("Klien dan data turunannya berhasil dihapus."); setDeleting(null); await load(); } };
  const filtered = rows.filter(r => filter === "Semua sumber" || r.sumber_klien === filter);
  const columns = [
    { key: "id_klien", label: "ID", render: (r: AnyRow) => <span className="mono">{r.id_klien}</span> },
    { key: "nama", label: "Klien", render: (r: AnyRow) => <div className="person-cell"><span className="avatar soft">{String(r.nama).split(" ").slice(0,2).map((s:string)=>s[0]).join("")}</span><div><Link className="project-detail-link" href={"/klien?id_klien=" + encodeURIComponent(String(r.id_klien))}><b>{r.nama}</b></Link><small>{r.email}</small></div></div> },
    { key: "asal_kota", label: "Kota" }, { key: "sumber_klien", label: "Sumber", render: (r: AnyRow) => <span className="source-label">{r.sumber_klien}</span> },
    { key: "jumlah_proyek", label: "Proyek", render: (r: AnyRow) => <Link className="project-detail-link" href={"/klien?id_klien=" + encodeURIComponent(String(r.id_klien))}>{r.jumlah_proyek ?? 0} proyek ↗</Link> },
    { key: "total_nilai_kontrak", label: "Nilai kontrak", render: (r: AnyRow) => formatRupiah(r.total_nilai_kontrak) },
    { key: "total_dibayar", label: "Sudah dibayar", render: (r: AnyRow) => formatRupiah(r.total_dibayar) },
    { key: "total_piutang", label: "Piutang", render: (r: AnyRow) => <b className="money-cell">{formatRupiah(r.total_piutang)}</b> },
  ];
  const selectedClient = rows.find(row => String(row.id_klien) === selectedClientId);
  return <><PageHeading eyebrow="RELATIONSHIP MANAGEMENT" title="Klien" description="Kelola relasi klien dan lihat ringkasan kontribusinya." action={<button type="button" className="button primary" onClick={() => openForm()}>＋ <span>Tambah klien</span></button>} />
    {selectedClient && <section className="workflow-section client-project-section"><div className="section-toolbar"><div><p className="eyebrow">PORTOFOLIO KLIEN</p><h2>{selectedClient.nama}</h2><p className="muted">{selectedClient.email} · {selectedClient.asal_kota || "Kota belum dicatat"}</p></div><Link className="button secondary small-button" href="/klien">Tutup detail</Link></div>{projectsLoading ? <p className="muted">Memuat proyek klien…</p> : clientProjects.length ? <div className="client-project-list">{clientProjects.map(project => <Link key={String(project.id_proyek)} href={"/proyek/detail?id_proyek=" + encodeURIComponent(String(project.id_proyek))}><span><b>{project.nama}</b><small>{project.id_proyek}</small></span><StatusBadge value={String(project.status)} /><strong>{formatRupiah(project.nilai_kontrak)}</strong></Link>)}</div> : <p className="muted">Klien ini belum memiliki proyek.</p>}</section>}
    <div className="source-summary"><div className="summary-title"><div><p className="eyebrow">SUMBER AKUISISI</p><h2>Rekap Sumber Klien</h2></div><span className="summary-icon" aria-hidden="true">↗</span></div><div className="source-grid">{sources.map(source => <div className="source-item" key={source.sumber_klien}><div><b>{source.sumber_klien}</b><span>{source.jumlah_klien} klien · {source.jumlah_proyek} proyek</span></div><strong>{formatRupiah(source.total_nilai_kontrak)}</strong></div>)}{!sources.length && <p className="muted">Rekap sumber klien belum tersedia.</p>}</div></div>
    <div className="section-toolbar"><div><h2>Daftar klien</h2><p className="muted">Informasi kontak dan nilai hubungan bisnis</p></div><label className="filter-control"><span>Filter sumber</span><select value={filter} onChange={e => setFilter(e.target.value)}><option>Semua sumber</option>{SOURCES.map(s => <option key={s}>{s}</option>)}</select></label></div>
    {status === "loading" ? <StateMessage kind="loading" message="Mengambil data klien dari Supabase." /> : status === "error" ? <StateMessage kind="error" message={error} onRetry={() => void load()} /> : <DataTable columns={columns} rows={filtered} getRowKey={r => String(r.id_klien)} onEdit={openForm} onDelete={prepareDelete} emptyText="Tambahkan klien pertama untuk mulai mengelola relasi." />}
    {formOpen ? <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setFormOpen(false)}><section role="dialog" aria-modal="true" aria-labelledby="client-form-title" className="modal"><div className="modal-heading"><div><p className="eyebrow">DATA KLIEN</p><h2 id="client-form-title">{editing ? "Ubah informasi klien" : "Tambah klien baru"}</h2></div><button type="button" className="icon-button" onClick={() => setFormOpen(false)} aria-label="Tutup">×</button></div><form onSubmit={save} className="form-grid"><label className="field full">Nama klien<input required maxLength={100} value={form.nama} onChange={e => setForm({...form,nama:e.target.value})} placeholder="Contoh: Rina Maharani" /></label><label className="field full">Email<input required type="email" maxLength={100} value={form.email} onChange={e => setForm({...form,email:e.target.value})} placeholder="nama@perusahaan.co.id" /></label><label className="field">Asal kota <span className="optional">(opsional)</span><input maxLength={50} value={form.asal_kota} onChange={e => setForm({...form,asal_kota:e.target.value})} placeholder="Kota" /></label><label className="field">Sumber klien<select value={form.sumber_klien} onChange={e => setForm({...form,sumber_klien:e.target.value})}>{SOURCES.map(s=><option key={s}>{s}</option>)}</select></label><div className="modal-actions"><button className="button secondary" type="button" onClick={() => setFormOpen(false)}>Batal</button><button type="submit" className="button primary" disabled={busy}>{busy ? "Menyimpan…" : "Simpan klien"}</button></div></form></section></div> : null}
    {deleting && <DeleteDialog title={`Hapus ${deleting.nama}?`} detail={`Menghapus klien ini juga akan menghapus ${impact?.projects ?? 0} proyek, ${impact?.tasks ?? 0} tugas, ${impact?.invoices ?? 0} invoice, dan ${impact?.payments ?? 0} pembayaran.`} onClose={() => setDeleting(null)} onConfirm={confirmDelete} />}
  </>;
}

export function ProjectManagement() {
  const toast = useToast();
  const [rows, setRows] = useState<AnyRow[]>([]); const [clients, setClients] = useState<AnyRow[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading"); const [error, setError] = useState("");
  const [filter,setFilter]=useState("Semua status"); const [editing,setEditing]=useState<AnyRow|null>(null); const [formOpen,setFormOpen]=useState(false); const [form,setForm]=useState<FormValues>(blankProject); const [busy,setBusy]=useState(false); const [deleting,setDeleting]=useState<AnyRow|null>(null); const [impact,setImpact]=useState<AnyRow|null>(null);
  useEffect(()=>{if(!formOpen)return;const timer=window.setTimeout(()=>document.querySelector<HTMLElement>("[aria-labelledby='project-form-title'] input")?.focus(),0);const onKey=(event:KeyboardEvent)=>{if(event.key==="Escape")setFormOpen(false);};window.addEventListener("keydown",onKey);return()=>{window.clearTimeout(timer);window.removeEventListener("keydown",onKey);};},[formOpen]);
  const load=useCallback(async()=>{if(!supabase)return;setStatus("loading");setError("");try{const [projects,clientRows]=await withRequestTimeout(Promise.all([supabase.from("v_proyek_progres").select("*").order("nama"),supabase.from("klien").select("id_klien,nama").order("nama")]));if(projects.error||clientRows.error){setError(projects.error?.message??clientRows.error?.message??"Gagal memuat data.");setStatus("error");return;}setRows(projects.data??[]);setClients(clientRows.data??[]);setStatus("ready");}catch(cause){setError(cause instanceof Error?cause.message:"Gagal memuat data proyek.");setStatus("error");}},[]);
  useEffect(()=>{const timer=window.setTimeout(()=>{void load();},0);return()=>window.clearTimeout(timer);},[load]);
  const openForm=(row?:AnyRow)=>{setEditing(row??null);setFormOpen(true);setForm(row?{nama:String(row.nama??""),id_klien:String(row.id_klien??""),status:String(row.status??"Direncanakan"),nilai_kontrak:String(row.nilai_kontrak??"")}:{...blankProject,id_klien:String(clients[0]?.id_klien??"")});};
  const save=async(e:React.FormEvent)=>{e.preventDefault();if(!supabase)return;setBusy(true);const payload={nama:String(form.nama).trim(),id_klien:String(form.id_klien),status:String(form.status),nilai_kontrak:Number(form.nilai_kontrak)};const result=editing?await supabase.from("proyek").update(payload).eq("id_proyek",String(editing.id_proyek)):await supabase.from("proyek").insert(payload);setBusy(false);if(result.error){toast(result.error.message,"error");return;}toast(editing?"Perubahan proyek berhasil disimpan.":"Proyek baru berhasil ditambahkan.");setEditing(null);setFormOpen(false);await load();};
  const prepareDelete=async(row:AnyRow)=>{if(!supabase)return;const projectId=String(row.id_proyek);const [tasks,invoices]=await Promise.all([supabase.from("tugas").select("id_tugas",{count:"exact",head:true}).eq("id_proyek",projectId),supabase.from("invoice").select("id_invoice").eq("id_proyek",projectId)]);if(tasks.error||invoices.error){toast(tasks.error?.message??invoices.error?.message??"Gagal menghitung dampak.","error");return;}let payments=0;if(invoices.data?.length){const p=await supabase.from("pembayaran").select("id_pembayaran",{count:"exact",head:true}).in("id_invoice",invoices.data.map((i:AnyRow)=>String(i.id_invoice)));if(p.error){toast(p.error.message,"error");return;}payments=p.count??0;}setImpact({tasks:tasks.count??0,invoices:invoices.data?.length??0,payments});setDeleting(row);};
  const confirmDelete=async()=>{if(!supabase||!deleting)return;const {error:err}=await supabase.from("proyek").delete().eq("id_proyek",String(deleting.id_proyek));if(err)toast(err.message,"error");else{toast("Proyek dan data turunannya berhasil dihapus.");setDeleting(null);await load();}};
  const filtered=rows.filter(r=>filter==="Semua status"||r.status===filter);
  const columns=[{key:"id_proyek",label:"ID",render:(r:AnyRow)=><span className="mono">{r.id_proyek}</span>},{key:"nama",label:"Proyek",render:(r:AnyRow)=><div className="project-cell"><Link href={`/proyek/detail?id_proyek=${encodeURIComponent(String(r.id_proyek))}`} className="project-detail-link"><b>{r.nama}</b></Link><small>{r.id_klien} · {r.nama_klien}</small></div>},{key:"status",label:"Status",render:(r:AnyRow)=><StatusBadge value={String(r.status??"")}/>},{key:"nilai_kontrak",label:"Nilai kontrak",render:(r:AnyRow)=>formatRupiah(r.nilai_kontrak)},{key:"persen_progres",label:"Progres",render:(r:AnyRow)=><div className="progress-cell"><div className="progress-track"><span style={{width:`${Math.min(100,Number(r.persen_progres))}%`}} /></div><b>{Number(r.persen_progres).toLocaleString("id-ID",{maximumFractionDigits:0})}%</b></div>},{key:"total_ditagih",label:"Ditagih",render:(r:AnyRow)=>formatRupiah(r.total_ditagih)},{key:"total_dibayar",label:"Dibayar",render:(r:AnyRow)=><b className="money-cell">{formatRupiah(r.total_dibayar)}</b>}];
  return <><PageHeading eyebrow="DELIVERY & BILLING" title="Proyek" description="Pantau nilai kontrak, progres pekerjaan, dan penagihan." action={<Link href="/proyek/baru" className="button primary">＋ <span>Proyek Baru</span></Link>} />
    <div className="section-toolbar"><div><h2>Daftar proyek</h2><p className="muted">Progres terhubung dengan tugas dan kesiapan penagihan</p></div><label className="filter-control"><span>Filter status</span><select value={filter} onChange={e=>setFilter(e.target.value)}><option>Semua status</option>{PROJECT_STATUSES.map(s=><option key={s}>{s}</option>)}</select></label></div>
    {status==="loading"?<StateMessage kind="loading" message="Mengambil progres proyek dari Supabase."/>:status==="error"?<StateMessage kind="error" message={error} onRetry={()=>void load()}/>:<DataTable columns={columns} rows={filtered} getRowKey={r => String(r.id_proyek)} onEdit={openForm} onDelete={prepareDelete} emptyText="Tambahkan proyek untuk mulai menghubungkan progres dan penagihan."/>}
    {formOpen?<div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&setFormOpen(false)}><section role="dialog" aria-modal="true" aria-labelledby="project-form-title" className="modal"><div className="modal-heading"><div><p className="eyebrow">DATA PROYEK</p><h2 id="project-form-title">{editing?"Ubah informasi proyek":"Tambah proyek baru"}</h2></div><button type="button" className="icon-button" onClick={()=>setFormOpen(false)} aria-label="Tutup">×</button></div><form onSubmit={save} className="form-grid"><label className="field full">Nama proyek<input required maxLength={150} value={form.nama} onChange={e=>setForm({...form,nama:e.target.value})} placeholder="Contoh: Website company profile"/></label><label className="field full">Klien<select required value={form.id_klien} onChange={e=>setForm({...form,id_klien:e.target.value})}><option value="" disabled>Pilih klien</option>{clients.map(c=><option key={String(c.id_klien)} value={String(c.id_klien)}>{c.nama} · {c.id_klien}</option>)}</select>{!clients.length&&<small className="field-hint">Tambahkan klien terlebih dahulu.</small>}</label><label className="field">Status<select value={form.status} onChange={e=>setForm({...form,status:e.target.value})}>{PROJECT_STATUSES.map(s=><option key={s}>{s}</option>)}</select></label><label className="field">Nilai kontrak (Rp)<input required min="1" type="number" step="1000" value={form.nilai_kontrak} onChange={e=>setForm({...form,nilai_kontrak:e.target.value})} placeholder="15000000"/></label><div className="modal-actions"><button className="button secondary" type="button" onClick={()=>setFormOpen(false)}>Batal</button><button type="submit" className="button primary" disabled={busy||!clients.length}>{busy?"Menyimpan…":"Simpan proyek"}</button></div></form></section></div>:null}
    {deleting&&<DeleteDialog title={`Hapus proyek ${deleting.nama}?`} detail={`Menghapus proyek ini juga akan menghapus ${impact?.tasks??0} tugas, ${impact?.invoices??0} invoice, dan ${impact?.payments??0} pembayaran.`} onClose={()=>setDeleting(null)} onConfirm={confirmDelete}/>}
  </>;
}

export function DeleteDialog({ title, detail, onClose, onConfirm }: { title: string; detail: string; onClose: () => void; onConfirm: () => void }) {
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const timer = window.setTimeout(() => document.querySelector<HTMLElement>("[role='alertdialog'] button")?.focus(), 0);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onCloseRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => { window.clearTimeout(timer); window.removeEventListener("keydown", onKey); };
  }, []);
  return <div className="modal-backdrop"><section role="alertdialog" aria-modal="true" className="confirm-dialog"><div className="warning-symbol" aria-hidden="true">!</div><h2>{title}</h2><p>{detail}</p><div className="modal-actions"><button type="button" className="button secondary" onClick={onClose}>Batal</button><button type="button" className="button destructive" onClick={onConfirm}>Hapus permanen</button></div></section></div>;
}

export function Dashboard() {
  const [invoices,setInvoices]=useState<AnyRow[]>([]);const [projects,setProjects]=useState<AnyRow[]>([]);const [summary,setSummary]=useState<AnyRow>({});const [busy,setBusy]=useState(true);const [error,setError]=useState("");
  const [today,setToday]=useState("Hari ini");
  useEffect(()=>{const timer=window.setTimeout(()=>setToday(new Intl.DateTimeFormat("id-ID",{weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(new Date())),0);return()=>window.clearTimeout(timer);},[]);
  const load=useCallback(async()=>{if(!supabase)return;setBusy(true);setError("");try{const [i,p,s]=await withRequestTimeout(Promise.all([supabase.from("v_invoice_piutang").select("*"),supabase.from("v_proyek_progres").select("*"),supabase.from("v_rekap_dashboard").select("*").single()]));if(i.error||p.error||s.error){setError(i.error?.message??p.error?.message??s.error?.message??"Gagal memuat ringkasan.");setBusy(false);return;}setInvoices(i.data??[]);setProjects(p.data??[]);setSummary(s.data??{});setBusy(false);}catch(cause){setError(cause instanceof Error?cause.message:"Gagal memuat ringkasan.");setBusy(false);}},[]);
  useEffect(()=>{const timer=window.setTimeout(()=>{void load();},0);return()=>window.clearTimeout(timer);},[load]);
  const outstanding=Number(summary.total_piutang??0);const paid=Number(summary.total_dibayar??0);const late=invoices.filter(r=>r.status_tagihan==="Terlambat");
  return <><PageHeading eyebrow="SELAMAT DATANG KEMBALI" title="Ringkasan" description="Pantau kesehatan proyek dan arus pembayaran Anda." action={<span className="date-pill">◷ &nbsp;{today}</span>}/>
    {error&&<div className="inline-error">{error} <button onClick={()=>void load()}>Muat ulang</button></div>}
    <div className="welcome-banner"><div><p className="eyebrow">RUANG KERJA INTRASOL</p><h2>Progres nyata, penagihan lebih terarah.</h2><p>Satu tempat untuk melihat tim, proyek, dan komitmen pembayaran.</p></div><div className="banner-art" aria-hidden="true"><span>◷</span><i>↗</i></div></div>
     <div className="stats-grid">{[["Nilai kontrak",formatRupiah(summary.total_nilai_kontrak),"Seluruh proyek terdaftar","▤","green-icon"],["Pembayaran diterima",formatRupiah(paid),"Akumulasi pembayaran","↙","blue-icon"],["Piutang berjalan",formatRupiah(outstanding),`${summary.invoice_terlambat??0} invoice terlambat`,"◷","amber-icon"],["Klien terdaftar",String(summary.jumlah_klien??0),`${summary.jumlah_proyek??0} proyek tercatat`,"♙","violet-icon"]].map(([label,value,detail,icon,color])=><div className="stat-card" key={label}><span className={`stat-icon ${color}`}>{icon}</span><span className="stat-label">{label}</span><b className="stat-value">{busy?<span className="skeleton"/>:value}</b><small>{detail}</small><span className="stat-spark">↗</span></div>)}</div>
    <div className="dashboard-grid"><section className="dashboard-panel project-overview"><div className="panel-heading"><div><p className="eyebrow">DELIVERY</p><h2>Proyek berjalan</h2></div><a href="/proyek">Lihat semua ↗</a></div>{busy?<StateMessage kind="loading" message="Memuat progres proyek."/>:!projects.length?<StateMessage kind="empty" message="Belum ada proyek yang tercatat."/>:<div className="overview-list">{projects.filter(p=>p.status!=="Dibatalkan"&&p.status!=="Selesai").slice(0,4).map(p=><div className="overview-row" key={String(p.id_proyek)}><div className="overview-project"><span className="project-token">{String(p.id_proyek).slice(-2)}</span><div><b>{p.nama}</b><small>{p.nama_klien}</small></div></div><div className="overview-progress"><div className="progress-track"><span style={{width:`${p.persen_progres}%`}}/></div><small>{Number(p.persen_progres).toFixed(0)}%</small></div><StatusBadge value={String(p.status??"")}/></div>)}</div>}</section>
      <section className="dashboard-panel invoice-overview"><div className="panel-heading"><div><p className="eyebrow">CASH FLOW</p><h2>Perlu perhatian</h2></div><span className="alert-count">{summary.invoice_terlambat??0} terlambat</span></div>{busy?<StateMessage kind="loading" message="Memuat status invoice."/>:!invoices.length?<StateMessage kind="empty" message="Belum ada invoice terdaftar."/>:<div className="invoice-list">{[...late,...invoices.filter(r=>r.status_tagihan!=="Lunas"&&r.status_tagihan!=="Terlambat")].slice(0,4).map(i=><div className="invoice-row" key={String(i.id_invoice)}><span className={`invoice-icon ${i.status_tagihan==="Terlambat"?"late":"due"}`}>▧</span><div className="invoice-details"><b>{i.nama_proyek}</b><small>{i.id_invoice} · tempo {formatDate(String(i.jatuh_tempo??""))}</small></div><div className="invoice-amount"><b>{formatRupiah(i.sisa_tagihan)}</b><small>{i.status_tagihan}</small></div></div>)}</div>}</section></div>
    <section className="dashboard-panel activity-panel"><div className="panel-heading"><div><p className="eyebrow">PROJECT PORTFOLIO</p><h2>Portofolio proyek</h2></div><a href="/proyek">Buka manajemen proyek ↗</a></div>{busy?<StateMessage kind="loading" message="Memuat portofolio."/>:<div className="portfolio-grid">{projects.slice(0,3).map(p=><div className="portfolio-card" key={String(p.id_proyek)}><div className="portfolio-top"><span className="project-token">{p.id_proyek}</span><StatusBadge value={String(p.status??"")}/></div><h3>{p.nama}</h3><p>{p.nama_klien}</p><div className="portfolio-bottom"><span>{formatRupiah(p.nilai_kontrak)}</span><span>{Number(p.persen_progres).toFixed(0)}% selesai</span></div><div className="progress-track"><span style={{width:`${p.persen_progres}%`}}/></div></div>)}</div>}</section>
  </>;
}

export function PlaceholderPage({ title }: { title: string }) { return <><PageHeading eyebrow="RUANG KERJA INOTRACK" title={title} description={`Ruang kerja ${title.toLowerCase()} akan terhubung dengan alur operasional InvoTrack.`}/><section className="dashboard-panel coming-soon"><div className="coming-icon">✦</div><h2>{title} segera hadir</h2><p>Halaman ini sudah tersedia dalam navigasi. Pengelolaan klien dan proyek dapat digunakan sekarang.</p></section></>; }

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PageHeading, useToast } from "@/components/app-shell";
import { StateMessage } from "@/components/management";
import { PROJECT_STATUSES, SOURCES, formatDate, supabase, withRequestTimeout } from "@/lib/supabase";

type Row = Record<string, string | number | null | undefined>;
type TaskDraft = { deskripsi: string; deadline: string; penanggung_jawab: string };
const dateNow = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-"); };
const afterDays = (value: string, days: number) => { const d = new Date(value + "T00:00:00"); d.setDate(d.getDate() + days); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-"); };

export default function ProjectCreate() {
  const router = useRouter(); const toast = useToast();
  const [clients, setClients] = useState<Row[]>([]); const [loading, setLoading] = useState(true); const [loadError, setLoadError] = useState(""); const [saving, setSaving] = useState(false);
  const [clientId, setClientId] = useState(""); const [newClient, setNewClient] = useState(false);
  const [client, setClient] = useState({ nama: "", email: "", asal_kota: "", sumber_klien: "Lainnya" });
  const [project, setProject] = useState({ nama: "", status: "Direncanakan", nilai_kontrak: "" });
  const [tasks, setTasks] = useState<TaskDraft[]>([]); const [task, setTask] = useState<TaskDraft>({ deskripsi: "", deadline: "", penanggung_jawab: "" });
  const [hasInvoice, setHasInvoice] = useState(false); const [invoice, setInvoice] = useState({ jumlah: "", tgl_terbit: "", jatuh_tempo: "" }); const [percent, setPercent] = useState("");

  const loadClients = useCallback(async () => {
    if (!supabase) return; setLoading(true); setLoadError("");
    try { const result = await withRequestTimeout(supabase.from("klien").select("id_klien,nama,email,asal_kota,sumber_klien").order("nama")); if (result.error) throw new Error(result.error.message); setClients(result.data ?? []); }
    catch (cause) { setLoadError(cause instanceof Error ? cause.message : "Daftar klien belum dapat dimuat."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { const date = dateNow(); setInvoice({ jumlah: "", tgl_terbit: date, jatuh_tempo: afterDays(date, 14) }); void loadClients(); }, 0); return () => window.clearTimeout(timer); }, [loadClients]);

  const addTask = () => { if (!task.deskripsi.trim() || !task.deadline) { toast("Isi deskripsi dan deadline tugas terlebih dahulu.", "error"); return; } setTasks(rows => [...rows, task]); setTask({ deskripsi: "", deadline: "", penanggung_jawab: "" }); };
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); if (!supabase) return;
    if ((!newClient && !clientId) || (newClient && (!client.nama.trim() || !/^\S+@\S+\.\S+$/.test(client.email.trim())))) { toast("Pilih klien atau isi nama dan email klien baru dengan benar.", "error"); return; }
    const contract = Number(project.nilai_kontrak);
    if (!project.nama.trim() || !Number.isFinite(contract) || contract <= 0) { toast("Nama proyek dan nilai kontrak di atas nol wajib diisi.", "error"); return; }
    if (hasInvoice && (!invoice.tgl_terbit || !invoice.jatuh_tempo || Number(invoice.jumlah) <= 0 || Number(invoice.jumlah) > contract)) { toast("Jumlah dan tanggal termin pertama belum valid.", "error"); return; }
    setSaving(true);
    const payload = {
      klien: newClient ? { nama: client.nama.trim(), email: client.email.trim().toLowerCase(), asal_kota: client.asal_kota.trim() || null, sumber_klien: client.sumber_klien } : { id_klien: clientId },
      proyek: { nama: project.nama.trim(), status: project.status, nilai_kontrak: contract },
      tugas: tasks.map(item => ({ deskripsi: item.deskripsi.trim(), deadline: item.deadline, penanggung_jawab: item.penanggung_jawab.trim() || null })),
      termin_pertama: hasInvoice ? { ...invoice, jumlah: Number(invoice.jumlah) } : null,
    };
    try {
      const result = await withRequestTimeout(supabase.rpc("buat_proyek_lengkap", { payload }));
      if (result.error) throw new Error(result.error.message);
      const id = String(result.data ?? ""); if (!id) throw new Error("ID proyek tidak diterima dari database.");
      toast("Klien, proyek, tugas, dan termin berhasil disimpan bersama.");
      router.push("/proyek/detail?id_proyek=" + encodeURIComponent(id));
    } catch (cause) { toast(cause instanceof Error ? cause.message : "Proyek gagal disimpan.", "error"); }
    finally { setSaving(false); }
  };
  const setInvoiceAmount = (value: string) => { setInvoice({ ...invoice, jumlah: value }); setPercent(Number(project.nilai_kontrak) ? String((Number(value) / Number(project.nilai_kontrak) * 100).toFixed(2)) : ""); };
  const setInvoicePercent = (value: string) => { setPercent(value); setInvoice({ ...invoice, jumlah: String(Math.round(Number(project.nilai_kontrak || 0) * Number(value || 0) / 100)) }); };
  const selectedClient = clients.find(row => String(row.id_klien) === clientId);
  return <>
    <PageHeading eyebrow="RUANG KERJA PROYEK" title="Proyek Baru" description="Siapkan klien, pekerjaan, dan termin awal dalam satu kali simpan." action={<Link className="button secondary" href="/proyek">← Daftar proyek</Link>} />
    {loading ? <StateMessage kind="loading" message="Memuat pilihan klien." /> : loadError ? <StateMessage kind="error" message={loadError} onRetry={() => void loadClients()} /> : <form className="workflow-form" onSubmit={save}>
      <section className="workflow-section"><div className="workflow-section-heading"><span>01</span><div><h2>Klien</h2><p>Pilih klien lama atau tambahkan baru di sini.</p></div></div><label className="field">Klien<select value={newClient ? "__baru" : clientId} onChange={event => { setNewClient(event.target.value === "__baru"); setClientId(event.target.value === "__baru" ? "" : event.target.value); }}><option value="">Pilih klien…</option>{clients.map(row => <option key={String(row.id_klien)} value={String(row.id_klien)}>{row.nama} · {row.id_klien}</option>)}<option value="__baru">＋ Klien baru</option></select></label>
        {selectedClient && !newClient && <div className="selected-client-summary"><b>{selectedClient.nama}</b><span>{selectedClient.email}</span><span>{selectedClient.asal_kota || "Kota belum dicatat"} · {selectedClient.sumber_klien}</span></div>}
        {newClient && <div className="inline-client-fields"><label className="field">Nama<input required maxLength={100} value={client.nama} onChange={event => setClient({ ...client, nama: event.target.value })} /></label><label className="field">Email<input required type="email" maxLength={100} value={client.email} onChange={event => setClient({ ...client, email: event.target.value })} /></label><label className="field">Kota (opsional)<input maxLength={50} value={client.asal_kota} onChange={event => setClient({ ...client, asal_kota: event.target.value })} /></label><label className="field">Sumber klien<select value={client.sumber_klien} onChange={event => setClient({ ...client, sumber_klien: event.target.value })}>{SOURCES.map(source => <option key={source}>{source}</option>)}</select></label></div>}
      </section>
      <section className="workflow-section"><div className="workflow-section-heading"><span>02</span><div><h2>Proyek</h2><p>Invoice proyek tidak dapat melampaui nilai kontrak.</p></div></div><div className="form-grid"><label className="field full">Nama proyek<input required maxLength={150} value={project.nama} onChange={event => setProject({ ...project, nama: event.target.value })} /></label><label className="field">Status<select value={project.status} onChange={event => setProject({ ...project, status: event.target.value })}>{PROJECT_STATUSES.map(status => <option key={status}>{status}</option>)}</select></label><label className="field">Nilai kontrak (Rp)<input required type="number" min="1" step="1000" value={project.nilai_kontrak} onChange={event => { const value = event.target.value; setProject({ ...project, nilai_kontrak: value }); if (percent) setInvoicePercent(percent); }} /></label></div></section>
      <section className="workflow-section"><div className="workflow-section-heading"><span>03</span><div><h2>Tugas awal <small>(opsional)</small></h2><p>Susun tahapan kerja agar progres langsung terlihat.</p></div></div><div className="inline-task-builder"><label className="field">Deskripsi<input maxLength={255} value={task.deskripsi} onChange={event => setTask({ ...task, deskripsi: event.target.value })} /></label><label className="field">Deadline<input type="date" value={task.deadline} onChange={event => setTask({ ...task, deadline: event.target.value })} /></label><label className="field">Penanggung jawab<input maxLength={50} value={task.penanggung_jawab} onChange={event => setTask({ ...task, penanggung_jawab: event.target.value })} /></label><button type="button" className="button secondary" onClick={addTask}>＋ Tambah tugas</button></div>{tasks.length > 0 && <ul className="draft-task-list">{tasks.map((item, index) => <li key={item.deadline + index}><span><b>{item.deskripsi}</b><small>{formatDate(item.deadline)} · {item.penanggung_jawab || "Belum ditentukan"}</small></span><button type="button" className="text-danger" onClick={() => setTasks(rows => rows.filter((_, i) => i !== index))}>Hapus</button></li>)}</ul>}</section>
      <section className="workflow-section"><div className="workflow-section-heading"><span>04</span><div><h2>Termin pertama <small>(opsional)</small></h2><p>Persentase kontrak mengisi jumlah secara otomatis.</p></div><label className="toggle-filter"><input type="checkbox" checked={hasInvoice} onChange={event => setHasInvoice(event.target.checked)} /><span>Buat termin</span></label></div>{hasInvoice && <div className="form-grid"><label className="field">Persentase kontrak<input type="number" min="0" max="100" step="0.01" value={percent} onChange={event => setInvoicePercent(event.target.value)} /></label><label className="field">Jumlah termin (Rp)<input required type="number" min="1" step="1000" value={invoice.jumlah} onChange={event => setInvoiceAmount(event.target.value)} /></label><label className="field">Tanggal terbit<input required type="date" value={invoice.tgl_terbit} onChange={event => setInvoice({ ...invoice, tgl_terbit: event.target.value, jatuh_tempo: afterDays(event.target.value, 14) })} /></label><label className="field">Jatuh tempo<input required type="date" min={invoice.tgl_terbit} value={invoice.jatuh_tempo} onChange={event => setInvoice({ ...invoice, jatuh_tempo: event.target.value })} /></label></div>}</section>
      <div className="workflow-submit"><span>Satu klik menyimpan seluruh bagian dalam satu transaksi database.</span><button type="submit" className="button primary" disabled={saving}>{saving ? "Menyimpan seluruh proyek…" : "Simpan Proyek"}</button></div>
    </form>}
  </>;
}

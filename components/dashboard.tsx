"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase, formatDate, formatRupiah, withRequestTimeout } from "@/lib/supabase";
import { PageHeading, useToast } from "@/components/app-shell";
import { StateMessage, StatusBadge } from "@/components/management";

type Row = Record<string, string | number | null | undefined>;
type PaymentMonth = { key: string; bulan: string; jumlah: number };

function localToday() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function monthSeries(payments: Row[], today: string): PaymentMonth[] {
  const [year, month] = today.split("-").map(Number);
  const months: PaymentMonth[] = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(year, month - 1 - offset, 1));
    const key = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
    months.push({ key, bulan: new Intl.DateTimeFormat("id-ID", { month: "short" }).format(date), jumlah: 0 });
  }
  const monthMap = new Map(months.map(item => [item.key, item]));
  payments.forEach(payment => {
    const key = String(payment.tgl_bayar ?? "").slice(0, 7);
    const item = monthMap.get(key);
    if (item) item.jumlah += Number(payment.jumlah ?? 0);
  });
  return months;
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: { value?: number }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return <div className="chart-tooltip"><small>{label}</small><b>{formatRupiah(payload[0].value)}</b></div>;
}

export default function Dashboard() {
  const toast = useToast();
  const [projects, setProjects] = useState<Row[]>([]);
  const [invoices, setInvoices] = useState<Row[]>([]);
  const [tasks, setTasks] = useState<Row[]>([]);
  const [sources, setSources] = useState<Row[]>([]);
  const [monthlyPayments, setMonthlyPayments] = useState<PaymentMonth[]>([]);
  const [today, setToday] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (asOf: string) => {
    if (!supabase) return;
    setLoading(true); setError("");
    try {
      const chartStart = (() => {
        const [year, month] = asOf.split("-").map(Number);
        return new Date(Date.UTC(year, month - 6, 1)).toISOString().slice(0, 10);
      })();
      const [projectResult, invoiceResult, sourceResult, taskResult, paymentResult] = await withRequestTimeout(Promise.all([
        supabase.from("v_proyek_progres").select("*").order("nama"),
        supabase.from("v_invoice_piutang").select("*").order("jatuh_tempo"),
        supabase.from("v_rekap_sumber_klien").select("*").order("sumber_klien"),
        supabase.from("tugas").select("id_tugas,id_proyek,deskripsi,deadline,status_tugas,penanggung_jawab").neq("status_tugas", "Selesai").order("deadline").limit(8),
        supabase.from("pembayaran").select("tgl_bayar,jumlah").gte("tgl_bayar", chartStart).lte("tgl_bayar", asOf),
      ]));
      const failure = projectResult.error ?? invoiceResult.error ?? sourceResult.error ?? taskResult.error ?? paymentResult.error;
      if (failure) throw new Error(failure.message);
      const projectRows = projectResult.data ?? [];
      const projectMap = new Map<string, Row>(projectRows.map((row: Row) => [String(row.id_proyek), row]));
      setProjects(projectRows);
      setInvoices(invoiceResult.data ?? []);
      setSources(sourceResult.data ?? []);
      setTasks((taskResult.data ?? []).map((task: Row) => ({ ...task, nama_proyek: projectMap.get(String(task.id_proyek))?.nama ?? "Proyek tidak ditemukan" })));
      setMonthlyPayments(monthSeries(paymentResult.data ?? [], asOf));
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Ringkasan dashboard gagal dimuat.";
      setError(message); toast(message, "error");
    } finally { setLoading(false); }
  }, [toast]);

  useEffect(() => {
    const timer = window.setTimeout(() => { const date = localToday(); setToday(date); void load(date); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const activeProjects = projects.filter(project => project.status === "Berjalan");
  const activeContracts = projects.filter(project => project.status === "Berjalan" || project.status === "Direncanakan");
  const activeContractValue = activeContracts.reduce((sum, project) => sum + Number(project.nilai_kontrak ?? 0), 0);
  const totalReceivable = invoices.reduce((sum, invoice) => sum + Number(invoice.sisa_tagihan ?? 0), 0);
  const totalReceived = invoices.reduce((sum, invoice) => sum + Number(invoice.total_dibayar ?? 0), 0);
  const overdueCount = invoices.filter(invoice => invoice.status_tagihan === "Terlambat").length;
  const invoiceAttention = useMemo(() => invoices.filter(invoice => invoice.status_tagihan === "Terlambat" || invoice.status_tagihan === "Jatuh Tempo <= 7 Hari").sort((a, b) => {
    if (a.status_tagihan === "Terlambat" && b.status_tagihan !== "Terlambat") return -1;
    if (b.status_tagihan === "Terlambat" && a.status_tagihan !== "Terlambat") return 1;
    if (a.status_tagihan === "Terlambat" && b.status_tagihan === "Terlambat") return Number(b.hari_terlambat ?? 0) - Number(a.hari_terlambat ?? 0);
    return String(a.jatuh_tempo).localeCompare(String(b.jatuh_tempo));
  }).slice(0, 7), [invoices]);
  const paymentBars = useMemo(() => monthlyPayments.map(item => ({ ...item, jumlah_label: formatRupiah(item.jumlah) })), [monthlyPayments]);
  const sourceBars = useMemo(() => sources.map(row => ({ sumber: row.sumber_klien, nilai: Number(row.total_nilai_kontrak ?? 0) })), [sources]);

  const totalSixMonthPayments = useMemo(() => monthlyPayments.reduce((sum, item) => sum + item.jumlah, 0), [monthlyPayments]);
  const totalBilledPool = totalReceived + totalReceivable;
  const collectionRate = totalBilledPool > 0 ? Math.round((totalReceived / totalBilledPool) * 100) : 0;

  const cards = [
    { title: "Proyek berjalan", value: String(activeProjects.length), note: "Sedang dikerjakan tim", trend: "↗ Aktif", trendTone: "positive", icon: "▤", tone: "green-icon", href: "/proyek" },
    { title: "Nilai kontrak aktif", value: formatRupiah(activeContractValue), note: "Proyek direncanakan & berjalan", trend: `${activeContracts.length} kontrak`, trendTone: "neutral", icon: "◈", tone: "blue-icon", href: "/proyek" },
    { title: "Total piutang", value: formatRupiah(totalReceivable), note: "Sisa dari seluruh invoice", trend: totalReceivable > 0 ? "◷ Tertagih" : "✓ Nihil", trendTone: totalReceivable > 0 ? "warning" : "positive", icon: "◷", tone: "amber-icon", href: "/tagihan" },
    { title: "Sudah diterima", value: formatRupiah(totalReceived), note: "Total pembayaran masuk", trend: `↗ ${collectionRate}%`, trendTone: "positive", icon: "↙", tone: "violet-icon", href: "/tagihan" },
    { title: "Invoice terlambat", value: String(overdueCount), note: "Perlu tindak lanjut klien", trend: overdueCount > 0 ? "! Tindak lanjut" : "✓ Aman", trendTone: overdueCount > 0 ? "danger" : "positive", icon: "!", tone: "red-icon", href: "/tagihan?status=Terlambat" },
  ];

  return <>
    <PageHeading
      eyebrow="MONITORING TERPADU"
      title="Dashboard"
      description="Satu pandangan untuk progres proyek, kewajiban penagihan, dan arus pembayaran."
      action={<div className="heading-actions"><span className="date-pill">◷ &nbsp;{today || "Hari ini"}</span><Link href="/tagihan" className="button primary small-button">＋ Buka Tagihan</Link></div>}
    />
    {error && <div className="inline-error">{error} <button type="button" onClick={() => void load(today || localToday())}>Muat ulang</button></div>}

    <div className="stats-grid dashboard-stats">
      {cards.map(card => (
        <Link href={card.href} className={`stat-card dashboard-stat ${card.trendTone === "danger" ? "stat-card-alert" : ""}`} key={card.title}>
          <div className="stat-card-head">
            <span className={`stat-icon ${card.tone}`} aria-hidden="true">{card.icon}</span>
            <span className={`kpi-trend ${card.trendTone}`}>{card.trend}</span>
          </div>
          <span className="stat-label">{card.title}</span>
          <b className="stat-value">{loading ? <span className="skeleton" /> : card.value}</b>
          <small>{card.note}</small>
        </Link>
      ))}
    </div>

    <div className="dash-grid">
      <section className="dashboard-panel chart-panel dash-span-8">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">CASH FLOW</p>
            <h2>Pembayaran masuk per bulan</h2>
          </div>
          <div className="panel-meta-actions">
            <span className="chart-legend-pill"><i aria-hidden="true" /> 6 bulan: <b>{loading ? "—" : formatRupiah(totalSixMonthPayments)}</b></span>
            <Link href="/tagihan">Riwayat ↗</Link>
          </div>
        </div>
        {loading ? <StateMessage kind="loading" message="Memuat pembayaran bulanan." /> : error ? <StateMessage kind="error" message="Grafik belum dapat dimuat." onRetry={() => void load(today || localToday())} /> : (
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={paymentBars} margin={{ top: 8, right: 8, left: -6, bottom: 0 }}>
                <CartesianGrid stroke="rgba(63, 98, 18, 0.1)" vertical={false} />
                <XAxis dataKey="bulan" axisLine={false} tickLine={false} tick={{ fill: "#365314", fontSize: 12 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: "#3f5922", fontSize: 11 }} tickFormatter={value => value >= 1000000 ? `${Math.round(Number(value) / 1000000)} jt` : String(value)} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(217, 249, 157, 0.45)" }} />
                <Bar dataKey="jumlah" fill="#84cc16" stroke="#3f6212" strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={38} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <section className="dashboard-panel overdue-panel dash-span-4">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">COLLECTION</p>
            <h2>Invoice Jatuh Tempo / Terlambat</h2>
          </div>
          <Link href="/tagihan">Semua ↗</Link>
        </div>
        {loading ? <StateMessage kind="loading" message="Memuat jatuh tempo invoice." /> : error ? <StateMessage kind="error" message="Status invoice belum dapat dimuat." onRetry={() => void load(today || localToday())} /> : !invoiceAttention.length ? <StateMessage kind="empty" message="Tidak ada invoice yang jatuh tempo dalam tujuh hari." /> : (
          <div className="urgent-list">
            {invoiceAttention.map(invoice => (
              <Link href="/tagihan" className="overdue-row" key={String(invoice.id_invoice)}>
                <span className={`invoice-icon ${invoice.status_tagihan === "Terlambat" ? "late" : "due"}`} aria-hidden="true">▧</span>
                <span className="overdue-client">
                  <b>{invoice.nama_klien}</b>
                  <small>{invoice.id_invoice} · {invoice.nama_proyek}</small>
                </span>
                <span className="overdue-balance">
                  <b>{formatRupiah(invoice.sisa_tagihan)}</b>
                  <small>{Number(invoice.hari_terlambat ?? 0) > 0 ? `${invoice.hari_terlambat} hari terlambat` : `Tempo ${formatDate(String(invoice.jatuh_tempo))}`}</small>
                </span>
                <StatusBadge value={String(invoice.status_tagihan)} />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>

    <div className="dash-grid">
      <section className="dashboard-panel project-health dash-span-7">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">DELIVERY VS COLLECTION</p>
            <h2>Progres kerja & penagihan proyek berjalan</h2>
          </div>
          <div className="panel-meta-actions">
            <span className="health-legend"><i className="work-dot" aria-hidden="true" /> Kerja <i className="paid-dot" aria-hidden="true" /> Dibayar</span>
            <Link href="/proyek">Portofolio ↗</Link>
          </div>
        </div>
        {loading ? <StateMessage kind="loading" message="Memuat progres seluruh proyek berjalan." /> : error ? <StateMessage kind="error" message="Progres proyek belum dapat dimuat." onRetry={() => void load(today || localToday())} /> : !activeProjects.length ? <StateMessage kind="empty" message="Belum ada proyek berstatus Berjalan." /> : (
          <div className="health-list">
            {activeProjects.map(project => {
              const work = Number(project.persen_progres ?? 0);
              const paid = Number(project.nilai_kontrak) > 0 ? Number(project.total_dibayar ?? 0) / Number(project.nilai_kontrak) * 100 : 0;
              const gap = work - paid;
              return (
                <Link className="health-row" href={`/proyek/detail?id_proyek=${encodeURIComponent(String(project.id_proyek))}`} key={String(project.id_proyek)}>
                  <div className="health-project">
                    <span className="project-token">{String(project.id_proyek).slice(-2)}</span>
                    <span><b>{project.nama}</b><small>{project.nama_klien}</small></span>
                  </div>
                  <div className="health-metric">
                    <span><b>Progres kerja</b><strong>{work.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%</strong></span>
                    <div className="progress-track"><i className="work-bar" style={{ width: `${Math.min(100, Math.max(0, work))}%` }} /></div>
                  </div>
                  <div className="health-metric paid-metric">
                    <span><b>Nilai terbayar</b><strong>{paid.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%</strong></span>
                    <div className="progress-track"><i className="paid-bar" style={{ width: `${Math.min(100, Math.max(0, paid))}%` }} /></div>
                  </div>
                  <span className={`balance-gap ${gap > 10 ? "behind" : "balanced"}`}>{gap > 10 ? `Tertinggal ${gap.toLocaleString("id-ID", { maximumFractionDigits: 0 })} pt` : "Seimbang"}</span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section className="dashboard-panel urgent-panel dash-span-5">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">BILLING OPPORTUNITY</p>
            <h2>Perlu Ditagih Sekarang</h2>
          </div>
          <Link href="/tagihan">Lihat tagihan ↗</Link>
        </div>
        {loading ? <StateMessage kind="loading" message="Memuat rekomendasi penagihan." /> : error ? <StateMessage kind="error" message="Rekomendasi belum dapat dimuat." onRetry={() => void load(today || localToday())} /> : projects.filter(project => Number(project.layak_tagih_rp) > 0).length === 0 ? <StateMessage kind="empty" message="Belum ada proyek dengan progres yang siap ditagihkan." /> : (
          <div className="urgent-list">
            {projects.filter(project => Number(project.layak_tagih_rp) > 0).slice(0, 6).map(project => (
              <div className="urgent-row" key={String(project.id_proyek)}>
                <Link href={`/proyek/detail?id_proyek=${encodeURIComponent(String(project.id_proyek))}`} className="urgent-project">
                  <span className="project-token">{String(project.id_proyek).slice(-2)}</span>
                  <span><b>{project.nama}</b><small>{project.nama_klien}</small></span>
                </Link>
                <b className="money-cell">{formatRupiah(project.layak_tagih_rp)}</b>
                <Link className="button secondary small-button" href={`/tagihan?proyek=${encodeURIComponent(String(project.id_proyek))}&jumlah=${encodeURIComponent(String(project.layak_tagih_rp))}`}>Buat Invoice</Link>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>

    <div className="dash-grid">
      <section className="dashboard-panel task-urgent-panel dash-span-7">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">TEAM FOCUS</p>
            <h2>Tugas Mendesak</h2>
          </div>
          <Link href="/proyek">Lihat proyek ↗</Link>
        </div>
        {loading ? <StateMessage kind="loading" message="Memuat daftar tugas." /> : error ? <StateMessage kind="error" message="Tugas mendesak belum dapat dimuat." onRetry={() => void load(today || localToday())} /> : !tasks.length ? <StateMessage kind="empty" message="Tidak ada tugas aktif." /> : (
          <div className="urgent-list">
            {tasks.slice(0, 8).map(task => {
              const deadline = String(task.deadline ?? "").slice(0, 10);
              const late = Boolean(today && deadline < today);
              return (
                <Link className="task-urgent-row" href={`/proyek/detail?id_proyek=${encodeURIComponent(String(task.id_proyek))}&tab=Tugas`} key={String(task.id_tugas)}>
                  <span className={`task-deadline-mark ${late ? "late" : "soon"}`} aria-hidden="true">▤</span>
                  <span className="task-urgent-copy"><b>{task.deskripsi}</b><small>{task.id_proyek} · {task.nama_proyek}</small></span>
                  <span className="task-owner">{task.penanggung_jawab || "Belum ditentukan"}</span>
                  <span className={`task-deadline ${late ? "late" : ""}`}>{formatDate(deadline)}{late && <small>Terlambat</small>}</span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section className="dashboard-panel chart-panel source-chart-panel dash-span-5">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">CLIENT ACQUISITION</p>
            <h2>Nilai kontrak per sumber klien</h2>
          </div>
          <Link href="/klien">Data klien ↗</Link>
        </div>
        {loading ? <StateMessage kind="loading" message="Memuat nilai kontrak per sumber." /> : error ? <StateMessage kind="error" message="Grafik belum dapat dimuat." onRetry={() => void load(today || localToday())} /> : (
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sourceBars} layout="vertical" margin={{ top: 5, right: 16, left: 4, bottom: 0 }}>
                <CartesianGrid stroke="rgba(63, 98, 18, 0.1)" horizontal={false} />
                <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: "#3f5922", fontSize: 11 }} tickFormatter={value => value >= 1000000 ? `${Math.round(Number(value) / 1000000)} jt` : String(value)} />
                <YAxis type="category" dataKey="sumber" axisLine={false} tickLine={false} width={120} interval={0} tick={{ fill: "#1a2e05", fontSize: 11 }} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(217, 249, 157, 0.45)" }} />
                <Bar dataKey="nilai" fill="#365314" radius={[0, 4, 4, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  </>;
}

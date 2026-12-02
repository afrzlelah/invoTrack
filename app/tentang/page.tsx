import { PageHeading } from "@/components/app-shell";

const features = [
  ["F1", "Dashboard monitoring terpadu", "Ringkasan proyek, progres kerja, potensi penagihan, invoice terlambat, tugas mendesak, dan grafik."],
  ["F2", "Manajemen klien & proyek", "Data relasi, sumber klien, kontrak, dan ringkasan per klien."],
  ["F3", "Manajemen tugas & progres", "Format tugas seragam, penanggung jawab, deadline, serta progres proyek."],
  ["F4", "Penagihan invoice", "Penerbitan invoice, jatuh tempo, rekomendasi penagihan, dan status tagihan."],
  ["F5", "Pembayaran & piutang", "Pencatatan cicilan, riwayat pembayaran, status otomatis, dan tindak lanjut piutang."],
];

const problems = [
  { title: "Invoice dan pembayaran manual; keterlambatan tidak terpantau", features: "F1, F4, F5", detail: "Dashboard menyorot invoice yang perlu ditindaklanjuti. Invoice mencatat jatuh tempo dan pembayaran memperbarui status serta sisa tagihan." },
  { title: "Tugas, jadwal, dan keuangan tersebar", features: "F1, F3, F4", detail: "Progres tugas terhubung dengan progres proyek dan rekomendasi nilai yang siap ditagihkan." },
  { title: "Pencatatan tugas tidak seragam", features: "F3", detail: "Setiap tugas memakai proyek, deskripsi, deadline, status, dan penanggung jawab yang sama." },
  { title: "Sumber asal klien tidak tercatat", features: "F1, F2", detail: "Sumber klien dicatat pada data relasi dan divisualisasikan bersama nilai kontrak." },
];

export default function TentangPage() {
  return <>
    <PageHeading eyebrow="INOTRACK · PT INTRASOL" title="Tentang Sistem" description="Bagaimana fitur InvoTrack menjawab kebutuhan operasional tim." />
    <section className="about-feature-grid">{features.map(([id, title, detail]) => <article className="about-feature" key={id}><span className="feature-code">{id}</span><h2>{title}</h2><p>{detail}</p></article>)}</section>
    <section className="about-problems"><div className="panel-heading"><div><p className="eyebrow">BUSINESS FIT</p><h2>Masalah bisnis & solusi fitur</h2></div></div><div className="problem-list">{problems.map((problem, index) => <article className="problem-row" key={problem.title}><span className="problem-number">0{index + 1}</span><div><h3>{problem.title}</h3><p>{problem.detail}</p></div><span className="feature-tags">{problem.features.split(", ").map(feature => <span key={feature}>{feature}</span>)}</span></article>)}</div></section>
    <p className="about-footnote">InvoTrack menghubungkan data klien, proyek, tugas, invoice, dan pembayaran dalam satu alur kerja yang menggunakan Supabase sebagai sumber data.</p>
  </>;
}

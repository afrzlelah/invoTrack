"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { pesanError } from "@/lib/pesanError";
import { useToast } from "@/components/app-shell";

type FieldErrors = Partial<Record<"nama" | "email" | "password" | "konfirmasi", string>>;

export default function DaftarPage() {
  const router = useRouter();
  const toast = useToast();
  const [nama, setNama] = useState("");
  const [usaha, setUsaha] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [konfirmasi, setKonfirmasi] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [sentTo, setSentTo] = useState("");

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || busy) return;
    const nextErrors: FieldErrors = {};
    if (!nama.trim()) nextErrors.nama = "Nama lengkap wajib diisi.";
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) nextErrors.email = "Masukkan alamat email yang valid.";
    if (password.length < 8) nextErrors.password = "Kata sandi minimal 8 karakter.";
    if (konfirmasi !== password) nextErrors.konfirmasi = "Konfirmasi kata sandi harus sama.";
    setErrors(nextErrors);
    setFormError("");
    if (Object.keys(nextErrors).length) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { nama_lengkap: nama.trim(), nama_usaha: usaha.trim() } } });
      if (error) throw error;
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setFormError("Email sudah terdaftar. Silakan masuk.");
        return;
      }
      if (data.session) {
        toast("Akun berhasil dibuat.");
        router.replace("/");
        return;
      }
      setSentTo(email.trim());
    } catch (error) {
      setFormError(pesanError(error));
    } finally {
      setBusy(false);
    }
  };

  if (sentTo) return <main className="auth-success-wrap"><section className="auth-success-card"><div className="brand-mark">I</div><span className="success-check">✓</span><p className="eyebrow">AKUN BERHASIL DIBUAT</p><h1>Periksa email Anda</h1><p>Pendaftaran berhasil. Kami mengirim tautan konfirmasi ke <b>{sentTo}</b>. Buka email Anda lalu masuk.</p><Link className="button primary" href="/masuk">Ke halaman Masuk</Link></section></main>;

  return <main className="login-page auth-page"><div className="login-aside"><LinkMark/><div className="login-art"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="art-document"><span className="doc-line long"/><span className="doc-line"/><span className="doc-line short"/><div className="doc-total"><small>PROYEK TERKELOLA</small><b>Satu ruang kerja</b><span>✓ SIAP DIMULAI</span></div></div><div className="art-check">✓</div><div className="art-caption"><span>●</span> Mulai dengan langkah terarah</div></div><div className="aside-copy"><h2>Kelola proyek, tugas, invoice, dan pembayaran dalam satu tempat.</h2><ul className="auth-benefits"><li>Pantau progres tugas</li><li>Terbitkan invoice bertahap</li><li>Lacak sisa tagihan otomatis</li></ul></div><small className="copyright">InvoTrack · Ruang kerja proyek Anda</small></div><section className="login-main"><div className="login-mobile-brand"><LinkMark/></div><div className="login-form-wrap"><p className="eyebrow">MULAI GRATIS</p><h1>Buat akun Anda</h1><p className="muted">Siapkan ruang kerja proyek dalam beberapa langkah.</p>{formError && <div role="alert" className="auth-error">{formError}</div>}<form onSubmit={submit} className="login-form" noValidate>
    <label className="field">Nama lengkap<input autoComplete="name" value={nama} onChange={e => setNama(e.target.value)} aria-invalid={Boolean(errors.nama)} placeholder="Nama Anda"/>{errors.nama && <small className="field-error">{errors.nama}</small>}</label>
    <label className="field">Nama usaha <span className="optional-label">(opsional)</span><input autoComplete="organization" value={usaha} onChange={e => setUsaha(e.target.value)} placeholder="Nama usaha atau tim"/></label>
    <label className="field">Email<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} aria-invalid={Boolean(errors.email)} placeholder="nama@email.com"/>{errors.email && <small className="field-error">{errors.email}</small>}</label>
    <label className="field">Kata sandi<div className="password-field"><input type={showPassword ? "text" : "password"} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} aria-invalid={Boolean(errors.password)} placeholder="Minimal 8 karakter"/><button type="button" onClick={() => setShowPassword(value => !value)}>{showPassword ? "Sembunyikan" : "Tampilkan"}</button></div>{errors.password && <small className="field-error">{errors.password}</small>}</label>
    <label className="field">Konfirmasi kata sandi<input type="password" autoComplete="new-password" value={konfirmasi} onChange={e => setKonfirmasi(e.target.value)} aria-invalid={Boolean(errors.konfirmasi)} placeholder="Ulangi kata sandi"/>{errors.konfirmasi && <small className="field-error">{errors.konfirmasi}</small>}</label>
    <button className="button primary login-submit" disabled={busy}>{busy ? <><span className="button-spinner"/> Membuat akun…</> : <>Daftar <span>→</span></>}</button>
  </form><p className="auth-switch">Sudah punya akun? <Link href="/masuk">Masuk</Link></p></div><small className="login-footer">Autentikasi akun dikelola dengan aman oleh Supabase</small></section></main>;
}

function LinkMark(){return <div className="brand login-brand"><span className="brand-mark">I</span><span><b>InvoTrack</b><small>RUANG KERJA PROYEK</small></span></div>}

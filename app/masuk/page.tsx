"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { pesanError } from "@/lib/pesanError";
import { useToast } from "@/components/app-shell";

export default function MasukPage() {
  const router = useRouter();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const signIn = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || busy) return;
    setBusy(true);
    setError("");
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (authError) { setError(pesanError(authError)); return; }
      toast("Berhasil masuk.");
      router.replace("/");
    } catch (error) {
      setError(pesanError(error));
    } finally {
      setBusy(false);
    }
  };

  return <main className="login-page auth-page"><div className="login-aside"><LinkMark/><div className="login-art"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="art-document"><span className="doc-line long"/><span className="doc-line"/><span className="doc-line short"/><div className="doc-total"><small>INVOICE TERBAYAR</small><b>Terpantau rapi</b><span>✓ TERKENDALI</span></div></div><div className="art-check">✓</div><div className="art-caption"><span>●</span> Semua proyek dalam kendali</div></div><div className="aside-copy"><h2>Kelola proyek, tugas, invoice, dan pembayaran dalam satu tempat.</h2><ul className="auth-benefits"><li>Pantau progres tugas</li><li>Terbitkan invoice bertahap</li><li>Lacak sisa tagihan otomatis</li></ul></div><small className="copyright">InvoTrack · Ruang kerja proyek Anda</small></div><section className="login-main"><div className="login-mobile-brand"><LinkMark/></div><div className="login-form-wrap"><p className="eyebrow">SELAMAT DATANG KEMBALI</p><h1>Masuk ke akun</h1><p className="muted">Masuk untuk melanjutkan pekerjaan Anda.</p>{error && <div role="alert" className="auth-error">{error}</div>}<form onSubmit={signIn} className="login-form"><label className="field">Email<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} placeholder="nama@email.com"/></label><label className="field">Kata sandi<div className="password-field"><input type={showPassword ? "text" : "password"} autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="Masukkan kata sandi"/><button type="button" onClick={() => setShowPassword(value => !value)}>{showPassword ? "Sembunyikan" : "Tampilkan"}</button></div></label><button className="button primary login-submit" disabled={busy}>{busy?<><span className="button-spinner"/> Memverifikasi…</>:<>Masuk <span>→</span></>}</button></form><p className="auth-switch">Belum punya akun? <Link href="/daftar">Daftar</Link></p></div><small className="login-footer">Autentikasi akun dikelola dengan aman oleh Supabase</small></section></main>;
}

function LinkMark(){return <div className="brand login-brand"><span className="brand-mark">I</span><span><b>InvoTrack</b><small>RUANG KERJA PROYEK</small></span></div>}

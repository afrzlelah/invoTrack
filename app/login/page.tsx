"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/components/app-shell";

export default function LoginPage() {
  const toast = useToast();
  const [email,setEmail]=useState(""); const [password,setPassword]=useState(""); const [busy,setBusy]=useState(false);
  const signIn=async(e:React.FormEvent)=>{e.preventDefault();if(!supabase)return;setBusy(true);const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password});setBusy(false);if(error)toast(error.message,"error");};
  return <main className="login-page"><div className="login-aside"><LinkMark/><div className="login-art"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="art-document"><span className="doc-line long"/><span className="doc-line"/><span className="doc-line short"/><div className="doc-total"><small>INVOICE TERBAYAR</small><b>Rp 8.000.000</b><span>✓ LUNAS</span></div></div><div className="art-check">✓</div><div className="art-caption"><span>●</span> Semua proyek dalam kendali</div></div><div className="aside-copy"><h2>Ruang kerja yang menyatukan progres dan pembayaran.</h2><p>Kenali perjalanan proyek, pantau tagihan, dan jaga kepercayaan klien.</p></div><small className="copyright">© 2026 InvoTrack · PT Intrasol</small></div><section className="login-main"><div className="login-mobile-brand"><LinkMark/></div><div className="login-form-wrap"><p className="eyebrow">SELAMAT DATANG KEMBALI</p><h1>Masuk ke akun</h1><p className="muted">Gunakan akun admin yang telah dibuat di Supabase.</p><form onSubmit={signIn} className="login-form"><label className="field">Email<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="admin@intrasol.id"/></label><label className="field">Kata sandi<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Masukkan kata sandi"/></label><button className="button primary login-submit" disabled={busy}>{busy?<><span className="button-spinner"/> Memverifikasi…</>:<>Masuk <span>→</span></>}</button></form><div className="login-note"><span>⌑</span><p>Akses ini khusus untuk tim Intrasol.<br/>Hubungi administrator jika memerlukan akun.</p></div></div><small className="login-footer">Dikelola dengan aman oleh Supabase Auth</small></section></main>;
}

function LinkMark(){return <div className="brand login-brand"><span className="brand-mark">I</span><span><b>InvoTrack</b><small>PROJECT & INVOICE MANAGEMENT</small></span></div>}

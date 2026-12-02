"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { PageHeading, useToast } from "@/components/app-shell";
import { supabase } from "@/lib/supabase";
import { pesanError } from "@/lib/pesanError";

export default function ProfilPage() {
  const { user, signOut } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [nama, setNama] = useState("");
  const [usaha, setUsaha] = useState("");
  const [password, setPassword] = useState("");
  const [konfirmasi, setKonfirmasi] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleteText, setDeleteText] = useState("");

  useEffect(() => {
    setNama(String(user?.user_metadata?.nama_lengkap ?? ""));
    setUsaha(String(user?.user_metadata?.nama_usaha ?? ""));
  }, [user]);

  const updateProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || savingProfile) return;
    if (!nama.trim()) { toast("Nama lengkap wajib diisi.", "error"); return; }
    setSavingProfile(true);
    const { error } = await supabase.auth.updateUser({ data: { nama_lengkap: nama.trim(), nama_usaha: usaha.trim() } });
    setSavingProfile(false);
    if (error) { toast(pesanError(error), "error"); return; }
    toast("Informasi akun berhasil diperbarui.");
  };

  const updatePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || savingPassword) return;
    if (password.length < 8) { toast("Kata sandi minimal 8 karakter.", "error"); return; }
    if (password !== konfirmasi) { toast("Konfirmasi kata sandi harus sama.", "error"); return; }
    setSavingPassword(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSavingPassword(false);
    if (error) { toast(pesanError(error), "error"); return; }
    setPassword(""); setKonfirmasi("");
    toast("Kata sandi berhasil diganti.");
  };

  const loadSample = async () => {
    if (!supabase || loadingSample) return;
    setLoadingSample(true);
    const { error } = await supabase.rpc("muat_data_contoh");
    setLoadingSample(false);
    if (error) { toast(pesanError(error), "error"); return; }
    toast("Data contoh berhasil dimuat.");
    window.location.assign("/");
  };

  const clearData = async () => {
    if (!supabase || deleteText !== "HAPUS" || clearing) return;
    setClearing(true);
    const { error } = await supabase.rpc("hapus_semua_data_saya");
    setClearing(false);
    if (error) { toast(pesanError(error), "error"); return; }
    setShowDeleteDialog(false);
    toast("Semua data Anda berhasil dikosongkan.");
    window.location.assign("/");
  };

  const logout = async () => {
    try { await signOut(); router.replace("/masuk"); }
    catch (error) { toast(pesanError(error), "error"); }
  };

  return <><PageHeading eyebrow="PENGATURAN AKUN" title="Profil" description="Kelola informasi akun, keamanan, dan data ruang kerja Anda."/>
    <div className="profile-grid">
      <section className="dashboard-panel profile-card"><div className="profile-card-heading"><span className="profile-icon">♙</span><div><h2>Informasi akun</h2><p className="muted">Email akun hanya dapat dilihat.</p></div></div><form className="profile-form" onSubmit={updateProfile}><label className="field">Email<input type="email" value={user?.email ?? ""} readOnly disabled/></label><label className="field">Nama lengkap<input value={nama} onChange={event => setNama(event.target.value)} required autoComplete="name"/></label><label className="field">Nama usaha <span className="optional-label">(opsional)</span><input value={usaha} onChange={event => setUsaha(event.target.value)} autoComplete="organization"/></label><button className="button primary" disabled={savingProfile}>{savingProfile ? "Menyimpan…" : "Simpan perubahan"}</button></form></section>
      <section className="dashboard-panel profile-card"><div className="profile-card-heading"><span className="profile-icon">⌑</span><div><h2>Ganti kata sandi</h2><p className="muted">Gunakan kata sandi baru minimal 8 karakter.</p></div></div><form className="profile-form" onSubmit={updatePassword}><label className="field">Kata sandi baru<input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="new-password" minLength={8} required placeholder="Minimal 8 karakter"/></label><label className="field">Konfirmasi kata sandi<input type="password" value={konfirmasi} onChange={event => setKonfirmasi(event.target.value)} autoComplete="new-password" required placeholder="Ulangi kata sandi baru"/></label><button className="button primary" disabled={savingPassword}>{savingPassword ? "Memperbarui…" : "Perbarui kata sandi"}</button></form></section>
      <section className="dashboard-panel profile-card profile-data-card"><div className="profile-card-heading"><span className="profile-icon">▧</span><div><h2>Data aplikasi</h2><p className="muted">Kelola data proyek yang tersimpan di ruang kerja akun ini.</p></div></div><div className="profile-actions"><button className="button secondary" onClick={() => void loadSample()} disabled={loadingSample}>{loadingSample ? "Memuat data…" : "Muat Data Contoh"}</button><button className="button danger-outline" onClick={() => { setDeleteText(""); setShowDeleteDialog(true); }}>Kosongkan Semua Data Saya</button></div></section>
    </div>
    <div className="profile-logout"><div><b>Keluar dari InvoTrack</b><small>Sesi akun ini akan ditutup di perangkat ini.</small></div><button className="button secondary" onClick={() => void logout()}>Keluar</button></div>
    {showDeleteDialog && <div className="dialog-backdrop" role="presentation"><section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="clear-title"><span className="danger-dialog-icon">!</span><h2 id="clear-title">Kosongkan semua data?</h2><p>Semua klien, proyek, tugas, invoice, dan pembayaran milik akun Anda akan dihapus. Tindakan ini tidak dapat dibatalkan.</p><label className="field">Ketik <b>HAPUS</b> untuk melanjutkan<input autoFocus value={deleteText} onChange={event => setDeleteText(event.target.value)} placeholder="HAPUS"/></label><div className="dialog-actions"><button className="button secondary" onClick={() => setShowDeleteDialog(false)}>Batal</button><button className="button danger" disabled={deleteText !== "HAPUS" || clearing} onClick={() => void clearData()}>{clearing ? "Menghapus…" : "Hapus semua data"}</button></div></section></div>}
  </>;
}

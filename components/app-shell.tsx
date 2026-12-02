"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { isSupabaseConfigured } from "@/lib/supabase";
import { pesanError } from "@/lib/pesanError";
import { useAuth } from "@/contexts/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";

type ToastValue = (message: string, kind?: "success" | "error") => void;
const ToastContext = createContext<ToastValue>(() => {});
export const useToast = () => useContext(ToastContext);

const nav = [
  ["/", "Dashboard", "▦"], ["/proyek", "Proyek", "▤"], ["/klien", "Klien", "♙"], ["/tagihan", "Tagihan", "▧"], ["/profil", "Profil", "◉"],
];

function SetupGuide() {
  return <main className="setup-wrap"><section className="setup-card"><div className="brand-mark">I</div><p className="eyebrow">MULAI DENGAN SUPABASE</p><h1>Hubungkan ruang kerja InvoTrack</h1><p className="muted">Aplikasi belum menemukan kredensial Supabase. Tambahkan URL proyek dan anon key agar data dapat dimuat dengan aman.</p><ol><li>Buat proyek PostgreSQL di Supabase, lalu jalankan <code>database/schema.sql</code> di SQL Editor.</li><li>Buat akun melalui halaman Daftar atau Supabase Auth.</li><li>Isi variabel berikut pada file <code>.env.local</code>, lalu mulai ulang server.</li></ol><pre>VITE_SUPABASE_URL=https://project.supabase.co<br />VITE_SUPABASE_ANON_KEY=eyJhbGciOi...</pre><small>Kunci service_role tidak pernah digunakan di browser.</small></section></main>;
}

function FullScreenLoading() {
  return <div className="screen-loading"><span className="spinner" /> Memuat ruang kerja…</div>;
}

function PendingRoute({ children }: { children: ReactNode }) {
  return <><div className="prerendered-route" aria-hidden="true" inert>{children}</div><FullScreenLoading /></>;
}

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { session, user, loading, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; kind: "success" | "error" } | null>(null);
  const notify = useCallback<ToastValue>((message, kind = "success") => {
    setToast({ message: kind === "error" ? pesanError(message) : message, kind });
    window.setTimeout(() => setToast(null), 3800);
  }, []);
  const publicRoute = pathname === "/masuk" || pathname === "/daftar";
  const displayName = String(user?.user_metadata?.nama_lengkap || user?.email || "Akun");
  const initials = displayName.trim().slice(0, 2).toUpperCase();

  useEffect(() => {
    if (!loading && session && publicRoute) router.replace("/");
  }, [loading, session, publicRoute, pathname, router]);

  if (!isSupabaseConfigured) return <SetupGuide />;
  if (loading) return <ToastContext.Provider value={notify}><PendingRoute>{children}</PendingRoute></ToastContext.Provider>;
  if (publicRoute) {
    if (session) return <ToastContext.Provider value={notify}><PendingRoute>{children}</PendingRoute></ToastContext.Provider>;
    return <ToastContext.Provider value={notify}>{children}{toast && <div role="status" className={`toast ${toast.kind}`}>{toast.message}</div>}</ToastContext.Provider>;
  }
  if (!session) return <ToastContext.Provider value={notify}><ProtectedRoute>{children}</ProtectedRoute></ToastContext.Provider>;

  return <ToastContext.Provider value={notify}><div className="app-frame">
    {menuOpen && <button type="button" aria-label="Tutup menu" className="mobile-scrim" onClick={() => setMenuOpen(false)} />}
    <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
      <Link href="/" className="brand"><span className="brand-mark">I</span><span><b>InvoTrack</b><small>Manajemen Proyek</small></span></Link>
      <div className="nav-caption">MENU UTAMA</div><nav aria-label="Navigasi utama">{nav.map(([href, label, icon]) => <Link key={href} href={href} title={label} aria-label={label} onClick={() => setMenuOpen(false)} className={`nav-link ${pathname === href || (href === "/proyek" && pathname.startsWith("/proyek/")) ? "active" : ""}`}><span className="nav-icon" aria-hidden="true">{icon}</span><span className="nav-label">{label}</span></Link>)}</nav>
      <div className="sidebar-bottom"><div className="workspace-chip"><span className="avatar">{initials}</span><span><b>{displayName}</b><small>{user?.email}</small></span><span className="dots" aria-hidden="true">···</span></div><button type="button" title="Keluar" className="logout-button" onClick={async () => { try { await signOut(); router.replace("/masuk"); } catch (error) { notify(pesanError(error), "error"); } }}><span aria-hidden="true">↪</span> <span className="nav-label">Keluar</span></button></div>
    </aside>
    <div className="main-frame"><header className="topbar"><button type="button" className="menu-toggle" aria-label="Buka menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>☰</button><div className="crumb">Ruang kerja <span aria-hidden="true">/</span> <b>{nav.find(([href]) => href === pathname)?.[1] ?? (pathname.startsWith("/proyek/") ? "Detail Proyek" : "InvoTrack")}</b></div><div className="top-actions"><span className="today-label">Kelola proyek, tetap terarah.</span><Link href="/profil" className="user-chip"><span className="avatar small">{initials}</span><span>{displayName}</span></Link><button type="button" className="top-logout" onClick={async () => { try { await signOut(); router.replace("/masuk"); } catch (error) { notify(pesanError(error), "error"); } }}>Keluar</button></div></header><main className="content"><ProtectedRoute>{children}</ProtectedRoute></main></div>
    {toast && <div role="status" className={`toast ${toast.kind}`}><span aria-hidden="true">{toast.kind === "success" ? "✓" : "!"}</span> {toast.message}</div>}
  </div></ToastContext.Provider>;
}

export function PageHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return <div className="page-heading"><div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1>{description && <p className="muted">{description}</p>}</div>{action}</div>;
}

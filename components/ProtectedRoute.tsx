"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";

export default function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/masuk");
  }, [loading, user, router]);

  if (loading || !user) return <div className="screen-loading"><span className="spinner" /> Memuat ruang kerja…</div>;
  return children;
}

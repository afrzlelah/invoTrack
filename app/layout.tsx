import type { Metadata } from "next";
import type { ReactNode } from "react";
import AppShell from "@/components/app-shell";
import { AuthProvider } from "@/contexts/AuthContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "InvoTrack",
  description: "Sistem manajemen proyek.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" className="h-full antialiased">
      <meta name="google-site-verification" content="IzDKg9ABaT6aUcTWUkikQmArMsj9ZJzfc0ceC1I3piw" />
      <body className="min-h-full"><AuthProvider><AppShell>{children}</AppShell></AuthProvider></body>
    </html>
  );
}

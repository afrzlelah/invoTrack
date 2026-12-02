type ErrorLike = {
  message?: unknown;
  code?: unknown;
  status?: unknown;
  statusCode?: unknown;
};

export function pesanError(error: unknown): string {
  const value = (error && typeof error === "object" ? error : {}) as ErrorLike;
  const message = typeof error === "string"
    ? error
    : typeof value.message === "string" ? value.message : "";
  const code = String(value.code ?? "");
  const status = Number(value.status ?? value.statusCode ?? 0);
  const lower = message.toLowerCase();

  if (lower === "invalid login credentials") return "Email atau kata sandi salah.";
  if (lower === "email not confirmed") return "Email belum dikonfirmasi. Cek kotak masuk Anda.";
  if (lower === "user already registered") return "Email sudah terdaftar. Silakan masuk.";
  if (lower.includes("at least") && lower.includes("characters")) return "Kata sandi minimal 8 karakter.";
  if (lower.includes("rate limit") || status === 429) return "Terlalu banyak percobaan. Coba lagi beberapa menit lagi.";
  if (lower.includes("row-level security") || code === "42501") return "Anda tidak memiliki akses ke data ini.";
  if ((code === "23505" || lower.includes("23505") || lower.includes("uq_klien_pemilik_email")) && lower.includes("uq_klien_pemilik_email")) return "Email klien ini sudah ada di data Anda.";

  // Pesan trigger bisnis PostgreSQL harus ditampilkan persis seperti dari database.
  const pesanTrigger = [
    "Klien tidak ditemukan atau bukan milik akun Anda",
    "Proyek tidak ditemukan atau bukan milik akun Anda",
    "Invoice tidak ditemukan atau bukan milik akun Anda",
    "Pemilik data tidak dapat diubah",
    "Total pembayaran melebihi nilai invoice",
    "Total invoice melebihi nilai kontrak proyek",
    "Kirim salah satu payload proyek saja",
    "Data proyek tidak valid",
    "Daftar tugas tidak valid",
    "Data contoh hanya dapat dimuat pada akun yang masih kosong",
  ];
  if (message && (code === "P0001" || pesanTrigger.some(trigger => message.includes(trigger)))) return message;
  return "Terjadi kesalahan. Coba lagi.";
}

-- InvoTrack multi-akun untuk Supabase.
-- Jalankan seluruh berkas ini di SQL Editor. Bagian 0 bersifat destruktif.

-- ============================================================
-- 0 Reset
-- PERINGATAN: bagian ini menghapus semua data aplikasi.
-- Hanya jalankan pada instalasi kosong atau setelah backup.
-- ============================================================
DROP VIEW IF EXISTS public.v_rekap_dashboard CASCADE;
DROP VIEW IF EXISTS public.v_rekap_sumber_klien CASCADE;
DROP VIEW IF EXISTS public.v_klien_rekap CASCADE;
DROP VIEW IF EXISTS public.v_proyek_progres CASCADE;
DROP VIEW IF EXISTS public.v_invoice_piutang CASCADE;

DROP FUNCTION IF EXISTS public.buat_proyek_lengkap(JSONB) CASCADE;
DROP FUNCTION IF EXISTS public.buat_proyek_lengkap(JSONB, JSONB) CASCADE;
DROP FUNCTION IF EXISTS public.muat_data_contoh() CASCADE;
DROP FUNCTION IF EXISTS public.hapus_semua_data_saya() CASCADE;
DROP FUNCTION IF EXISTS public.cek_batas_pembayaran() CASCADE;
DROP FUNCTION IF EXISTS public.cek_batas_invoice() CASCADE;
DROP FUNCTION IF EXISTS public.perbarui_status_invoice(VARCHAR) CASCADE;
DROP FUNCTION IF EXISTS public.sinkron_status_dari_pembayaran() CASCADE;
DROP FUNCTION IF EXISTS public.sinkron_status_dari_jumlah_invoice() CASCADE;
DROP FUNCTION IF EXISTS public.set_pemilik_proyek() CASCADE;
DROP FUNCTION IF EXISTS public.set_pemilik_tugas() CASCADE;
DROP FUNCTION IF EXISTS public.set_pemilik_invoice() CASCADE;
DROP FUNCTION IF EXISTS public.set_pemilik_pembayaran() CASCADE;
DROP FUNCTION IF EXISTS public.tolak_perubahan_pemilik() CASCADE;

DROP TABLE IF EXISTS public.pembayaran CASCADE;
DROP TABLE IF EXISTS public.invoice CASCADE;
DROP TABLE IF EXISTS public.tugas CASCADE;
DROP TABLE IF EXISTS public.proyek CASCADE;
DROP TABLE IF EXISTS public.klien CASCADE;

DROP SEQUENCE IF EXISTS public.seq_klien CASCADE;
DROP SEQUENCE IF EXISTS public.seq_proyek CASCADE;
DROP SEQUENCE IF EXISTS public.seq_tugas CASCADE;
DROP SEQUENCE IF EXISTS public.seq_invoice CASCADE;
DROP SEQUENCE IF EXISTS public.seq_pembayaran CASCADE;
-- Sequence versi single-user lama ikut dibersihkan saat reset.
DROP SEQUENCE IF EXISTS public.klien_id_seq CASCADE;
DROP SEQUENCE IF EXISTS public.proyek_id_seq CASCADE;
DROP SEQUENCE IF EXISTS public.tugas_id_seq CASCADE;
DROP SEQUENCE IF EXISTS public.invoice_id_seq CASCADE;
DROP SEQUENCE IF EXISTS public.pembayaran_id_seq CASCADE;

-- ============================================================
-- 1 Sequence
-- ============================================================
CREATE SEQUENCE public.seq_klien START WITH 1;
CREATE SEQUENCE public.seq_proyek START WITH 1;
CREATE SEQUENCE public.seq_tugas START WITH 1;
CREATE SEQUENCE public.seq_invoice START WITH 1;
CREATE SEQUENCE public.seq_pembayaran START WITH 1;

-- ============================================================
-- 2 Tabel
-- ============================================================
CREATE TABLE public.klien (
  id_klien VARCHAR(10) PRIMARY KEY DEFAULT ('K' || LPAD(NEXTVAL('public.seq_klien')::TEXT, 3, '0')),
  id_pemilik UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  nama VARCHAR(100) NOT NULL,
  email VARCHAR(100) NOT NULL,
  asal_kota VARCHAR(50) NULL,
  sumber_klien VARCHAR(30) NOT NULL DEFAULT 'Lainnya'
    CHECK (sumber_klien IN ('Kenalan Pribadi','Relasi Tim','Instagram/Threads','Dosen/Akademik','Lainnya')),
  CONSTRAINT uq_klien_pemilik_email UNIQUE (id_pemilik, email)
);

CREATE TABLE public.proyek (
  id_proyek VARCHAR(10) PRIMARY KEY DEFAULT ('P' || LPAD(NEXTVAL('public.seq_proyek')::TEXT, 3, '0')),
  id_pemilik UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  id_klien VARCHAR(10) NOT NULL REFERENCES public.klien(id_klien) ON DELETE CASCADE ON UPDATE CASCADE,
  nama VARCHAR(150) NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('Direncanakan','Berjalan','Selesai','Dibatalkan')),
  nilai_kontrak NUMERIC(15,2) NOT NULL CHECK (nilai_kontrak > 0)
);

CREATE TABLE public.tugas (
  id_tugas VARCHAR(10) PRIMARY KEY DEFAULT ('T' || LPAD(NEXTVAL('public.seq_tugas')::TEXT, 3, '0')),
  id_pemilik UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  id_proyek VARCHAR(10) NOT NULL REFERENCES public.proyek(id_proyek) ON DELETE CASCADE ON UPDATE CASCADE,
  deskripsi VARCHAR(255) NOT NULL,
  deadline DATE NOT NULL,
  status_tugas VARCHAR(20) NOT NULL CHECK (status_tugas IN ('Belum Dikerjakan','Dikerjakan','Selesai')),
  penanggung_jawab VARCHAR(50) NULL
);

CREATE TABLE public.invoice (
  id_invoice VARCHAR(10) PRIMARY KEY DEFAULT ('INV' || LPAD(NEXTVAL('public.seq_invoice')::TEXT, 3, '0')),
  id_pemilik UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  id_proyek VARCHAR(10) NOT NULL REFERENCES public.proyek(id_proyek) ON DELETE CASCADE ON UPDATE CASCADE,
  tgl_terbit DATE NOT NULL,
  jatuh_tempo DATE NOT NULL,
  jumlah NUMERIC(15,2) NOT NULL CHECK (jumlah > 0),
  status_bayar VARCHAR(20) NOT NULL DEFAULT 'Belum Dibayar'
    CHECK (status_bayar IN ('Belum Dibayar','Sebagian','Lunas')),
  CONSTRAINT ck_invoice_jatuh_tempo CHECK (jatuh_tempo >= tgl_terbit)
);

CREATE TABLE public.pembayaran (
  id_pembayaran VARCHAR(10) PRIMARY KEY DEFAULT ('PAY' || LPAD(NEXTVAL('public.seq_pembayaran')::TEXT, 3, '0')),
  id_pemilik UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  id_invoice VARCHAR(10) NOT NULL REFERENCES public.invoice(id_invoice) ON DELETE CASCADE ON UPDATE CASCADE,
  tgl_bayar DATE NOT NULL,
  jumlah NUMERIC(15,2) NOT NULL CHECK (jumlah > 0),
  metode VARCHAR(30) NOT NULL CHECK (metode IN ('Transfer Bank','E-Wallet','QRIS','Tunai'))
);

CREATE INDEX ix_proyek_id_klien ON public.proyek(id_klien);
CREATE INDEX ix_tugas_id_proyek ON public.tugas(id_proyek);
CREATE INDEX ix_invoice_id_proyek ON public.invoice(id_proyek);
CREATE INDEX ix_pembayaran_id_invoice ON public.pembayaran(id_invoice);
CREATE INDEX ix_klien_id_pemilik ON public.klien(id_pemilik);
CREATE INDEX ix_proyek_id_pemilik ON public.proyek(id_pemilik);
CREATE INDEX ix_tugas_id_pemilik ON public.tugas(id_pemilik);
CREATE INDEX ix_invoice_id_pemilik ON public.invoice(id_pemilik);
CREATE INDEX ix_pembayaran_id_pemilik ON public.pembayaran(id_pemilik);

-- ============================================================
-- 3 Trigger pemilik
-- Pemilik setiap baris turunan disalin dari induk yang terlihat
-- oleh RLS. Baris milik akun lain tampak seperti tidak ditemukan.
-- ============================================================
CREATE OR REPLACE FUNCTION public.set_pemilik_proyek()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE v_pemilik UUID;
BEGIN
  SELECT k.id_pemilik INTO v_pemilik
  FROM public.klien k
  WHERE k.id_klien = NEW.id_klien;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Klien tidak ditemukan atau bukan milik akun Anda';
  END IF;
  NEW.id_pemilik := v_pemilik;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_pemilik_tugas()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE v_pemilik UUID;
BEGIN
  SELECT p.id_pemilik INTO v_pemilik
  FROM public.proyek p
  WHERE p.id_proyek = NEW.id_proyek;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Proyek tidak ditemukan atau bukan milik akun Anda';
  END IF;
  NEW.id_pemilik := v_pemilik;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_pemilik_invoice()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE v_pemilik UUID;
BEGIN
  SELECT p.id_pemilik INTO v_pemilik
  FROM public.proyek p
  WHERE p.id_proyek = NEW.id_proyek;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Proyek tidak ditemukan atau bukan milik akun Anda';
  END IF;
  NEW.id_pemilik := v_pemilik;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_pemilik_pembayaran()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE v_pemilik UUID;
BEGIN
  SELECT i.id_pemilik INTO v_pemilik
  FROM public.invoice i
  WHERE i.id_invoice = NEW.id_invoice;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice tidak ditemukan atau bukan milik akun Anda';
  END IF;
  NEW.id_pemilik := v_pemilik;
  RETURN NEW;
END;
$$;

CREATE TRIGGER proyek_set_pemilik
BEFORE INSERT OR UPDATE ON public.proyek
FOR EACH ROW EXECUTE FUNCTION public.set_pemilik_proyek();

CREATE TRIGGER tugas_set_pemilik
BEFORE INSERT OR UPDATE ON public.tugas
FOR EACH ROW EXECUTE FUNCTION public.set_pemilik_tugas();

CREATE TRIGGER invoice_set_pemilik
BEFORE INSERT OR UPDATE ON public.invoice
FOR EACH ROW EXECUTE FUNCTION public.set_pemilik_invoice();

CREATE TRIGGER pembayaran_set_pemilik
BEFORE INSERT OR UPDATE ON public.pembayaran
FOR EACH ROW EXECUTE FUNCTION public.set_pemilik_pembayaran();

CREATE OR REPLACE FUNCTION public.tolak_perubahan_pemilik()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NEW.id_pemilik IS DISTINCT FROM OLD.id_pemilik THEN
    RAISE EXCEPTION 'Pemilik data tidak dapat diubah';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER klien_pemilik_tetap
BEFORE UPDATE ON public.klien
FOR EACH ROW EXECUTE FUNCTION public.tolak_perubahan_pemilik();
CREATE TRIGGER proyek_pemilik_tetap
BEFORE UPDATE ON public.proyek
FOR EACH ROW EXECUTE FUNCTION public.tolak_perubahan_pemilik();
CREATE TRIGGER tugas_pemilik_tetap
BEFORE UPDATE ON public.tugas
FOR EACH ROW EXECUTE FUNCTION public.tolak_perubahan_pemilik();
CREATE TRIGGER invoice_pemilik_tetap
BEFORE UPDATE ON public.invoice
FOR EACH ROW EXECUTE FUNCTION public.tolak_perubahan_pemilik();
CREATE TRIGGER pembayaran_pemilik_tetap
BEFORE UPDATE ON public.pembayaran
FOR EACH ROW EXECUTE FUNCTION public.tolak_perubahan_pemilik();

-- ============================================================
-- 4 Trigger bisnis
-- ============================================================
CREATE OR REPLACE FUNCTION public.cek_batas_pembayaran()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_batas NUMERIC(15,2);
  v_total_lain NUMERIC(15,2);
BEGIN
  SELECT i.jumlah INTO v_batas
  FROM public.invoice i
  WHERE i.id_invoice = NEW.id_invoice
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice tidak ditemukan atau bukan milik akun Anda';
  END IF;

  SELECT COALESCE(SUM(p.jumlah), 0) INTO v_total_lain
  FROM public.pembayaran p
  WHERE p.id_invoice = NEW.id_invoice
    AND (TG_OP = 'INSERT' OR p.id_pembayaran <> OLD.id_pembayaran);

  IF v_total_lain + NEW.jumlah > v_batas THEN
    RAISE EXCEPTION 'Total pembayaran melebihi nilai invoice';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER pembayaran_cek_batas
BEFORE INSERT OR UPDATE ON public.pembayaran
FOR EACH ROW EXECUTE FUNCTION public.cek_batas_pembayaran();

CREATE OR REPLACE FUNCTION public.cek_batas_invoice()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_batas NUMERIC(15,2);
  v_total_lain NUMERIC(15,2);
BEGIN
  SELECT p.nilai_kontrak INTO v_batas
  FROM public.proyek p
  WHERE p.id_proyek = NEW.id_proyek
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Proyek tidak ditemukan atau bukan milik akun Anda';
  END IF;

  SELECT COALESCE(SUM(i.jumlah), 0) INTO v_total_lain
  FROM public.invoice i
  WHERE i.id_proyek = NEW.id_proyek
    AND (TG_OP = 'INSERT' OR i.id_invoice <> OLD.id_invoice);

  IF v_total_lain + NEW.jumlah > v_batas THEN
    RAISE EXCEPTION 'Total invoice melebihi nilai kontrak proyek';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER invoice_cek_batas
BEFORE INSERT OR UPDATE ON public.invoice
FOR EACH ROW EXECUTE FUNCTION public.cek_batas_invoice();

CREATE OR REPLACE FUNCTION public.perbarui_status_invoice(p_id_invoice VARCHAR)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_jumlah NUMERIC(15,2);
  v_total NUMERIC(15,2);
  v_status VARCHAR(20);
BEGIN
  SELECT i.jumlah INTO v_jumlah
  FROM public.invoice i
  WHERE i.id_invoice = p_id_invoice;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT COALESCE(SUM(p.jumlah), 0) INTO v_total
  FROM public.pembayaran p
  WHERE p.id_invoice = p_id_invoice;

  v_status := CASE
    WHEN v_total = 0 THEN 'Belum Dibayar'
    WHEN v_total < v_jumlah THEN 'Sebagian'
    ELSE 'Lunas'
  END;

  UPDATE public.invoice
  SET status_bayar = v_status
  WHERE id_invoice = p_id_invoice
    AND status_bayar IS DISTINCT FROM v_status;
END;
$$;

CREATE OR REPLACE FUNCTION public.sinkron_status_dari_pembayaran()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.perbarui_status_invoice(OLD.id_invoice);
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    PERFORM public.perbarui_status_invoice(OLD.id_invoice);
    IF NEW.id_invoice IS DISTINCT FROM OLD.id_invoice THEN
      PERFORM public.perbarui_status_invoice(NEW.id_invoice);
    END IF;
    RETURN NEW;
  END IF;

  PERFORM public.perbarui_status_invoice(NEW.id_invoice);
  RETURN NEW;
END;
$$;

CREATE TRIGGER pembayaran_sinkron_status
AFTER INSERT OR UPDATE OR DELETE ON public.pembayaran
FOR EACH ROW EXECUTE FUNCTION public.sinkron_status_dari_pembayaran();

CREATE OR REPLACE FUNCTION public.sinkron_status_dari_jumlah_invoice()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  PERFORM public.perbarui_status_invoice(NEW.id_invoice);
  RETURN NEW;
END;
$$;

CREATE TRIGGER invoice_sinkron_status_jumlah
AFTER UPDATE OF jumlah ON public.invoice
FOR EACH ROW
WHEN (OLD.jumlah IS DISTINCT FROM NEW.jumlah)
EXECUTE FUNCTION public.sinkron_status_dari_jumlah_invoice();

-- ============================================================
-- 5 View
-- Semua view memakai RLS pemanggil dan tidak mengekspos id_pemilik.
-- ============================================================
CREATE VIEW public.v_invoice_piutang
WITH (security_invoker = true)
AS
WITH pembayaran_per_invoice AS (
  SELECT p.id_invoice, SUM(p.jumlah)::NUMERIC(15,2) AS total_dibayar
  FROM public.pembayaran p
  GROUP BY p.id_invoice
), data_invoice AS (
  SELECT i.id_invoice, i.id_proyek, pr.nama AS nama_proyek,
         k.id_klien, k.nama AS nama_klien,
         i.tgl_terbit, i.jatuh_tempo, i.jumlah,
         COALESCE(pi.total_dibayar, 0)::NUMERIC(15,2) AS total_dibayar,
         GREATEST(0, i.jumlah - COALESCE(pi.total_dibayar, 0))::NUMERIC(15,2) AS sisa_tagihan,
         i.status_bayar
  FROM public.invoice i
  JOIN public.proyek pr ON pr.id_proyek = i.id_proyek
  JOIN public.klien k ON k.id_klien = pr.id_klien
  LEFT JOIN pembayaran_per_invoice pi ON pi.id_invoice = i.id_invoice
)
SELECT di.id_invoice, di.id_proyek, di.nama_proyek, di.id_klien, di.nama_klien,
       di.tgl_terbit, di.jatuh_tempo, di.jumlah, di.total_dibayar,
       di.sisa_tagihan, di.status_bayar,
       CASE WHEN CURRENT_DATE > di.jatuh_tempo AND di.sisa_tagihan > 0
            THEN CURRENT_DATE - di.jatuh_tempo ELSE 0 END AS hari_terlambat,
       CASE WHEN di.sisa_tagihan <= 0 THEN 'Lunas'
            WHEN CURRENT_DATE > di.jatuh_tempo AND di.sisa_tagihan > 0 THEN 'Terlambat'
            WHEN di.jatuh_tempo - CURRENT_DATE <= 7 THEN 'Jatuh Tempo <= 7 Hari'
            ELSE 'Belum Jatuh Tempo' END AS status_tagihan
FROM data_invoice di;

CREATE VIEW public.v_proyek_progres
WITH (security_invoker = true)
AS
WITH tugas_per_proyek AS (
  SELECT t.id_proyek, COUNT(*)::INTEGER AS jumlah_tugas,
         COUNT(*) FILTER (WHERE t.status_tugas = 'Selesai')::INTEGER AS tugas_selesai
  FROM public.tugas t
  GROUP BY t.id_proyek
), invoice_per_proyek AS (
  SELECT i.id_proyek, SUM(i.jumlah)::NUMERIC(15,2) AS total_ditagih,
         COALESCE(SUM(pp.total_dibayar), 0)::NUMERIC(15,2) AS total_dibayar
  FROM public.invoice i
  LEFT JOIN (
    SELECT p.id_invoice, SUM(p.jumlah)::NUMERIC(15,2) AS total_dibayar
    FROM public.pembayaran p
    GROUP BY p.id_invoice
  ) pp ON pp.id_invoice = i.id_invoice
  GROUP BY i.id_proyek
)
SELECT pr.id_proyek, pr.nama, k.id_klien, k.nama AS nama_klien,
       pr.status, pr.nilai_kontrak,
       COALESCE(tp.jumlah_tugas, 0)::INTEGER AS jumlah_tugas,
       COALESCE(tp.tugas_selesai, 0)::INTEGER AS tugas_selesai,
       CASE WHEN COALESCE(tp.jumlah_tugas, 0) = 0 THEN 0::NUMERIC
            ELSE ROUND(100.0 * tp.tugas_selesai / tp.jumlah_tugas, 1) END AS persen_progres,
       COALESCE(ip.total_ditagih, 0)::NUMERIC(15,2) AS total_ditagih,
       COALESCE(ip.total_dibayar, 0)::NUMERIC(15,2) AS total_dibayar,
       (CASE WHEN COALESCE(tp.jumlah_tugas, 0) = 0 THEN 0
             ELSE ROUND(100.0 * tp.tugas_selesai / tp.jumlah_tugas, 1) END
        / 100.0 * pr.nilai_kontrak)::NUMERIC(15,2) AS nilai_terealisasi,
       GREATEST(0,
         (CASE WHEN COALESCE(tp.jumlah_tugas, 0) = 0 THEN 0
               ELSE ROUND(100.0 * tp.tugas_selesai / tp.jumlah_tugas, 1) END
          / 100.0 * pr.nilai_kontrak) - COALESCE(ip.total_ditagih, 0)
       )::NUMERIC(15,2) AS layak_tagih_rp
FROM public.proyek pr
JOIN public.klien k ON k.id_klien = pr.id_klien
LEFT JOIN tugas_per_proyek tp ON tp.id_proyek = pr.id_proyek
LEFT JOIN invoice_per_proyek ip ON ip.id_proyek = pr.id_proyek;

CREATE VIEW public.v_klien_rekap
WITH (security_invoker = true)
AS
WITH pembayaran_per_proyek AS (
  SELECT pr.id_proyek, COALESCE(SUM(pb.jumlah), 0)::NUMERIC(15,2) AS total_dibayar
  FROM public.proyek pr
  LEFT JOIN public.invoice iv ON iv.id_proyek = pr.id_proyek
  LEFT JOIN public.pembayaran pb ON pb.id_invoice = iv.id_invoice
  GROUP BY pr.id_proyek
), invoice_per_proyek AS (
  SELECT iv.id_proyek, COALESCE(SUM(iv.jumlah), 0)::NUMERIC(15,2) AS total_ditagih
  FROM public.invoice iv
  GROUP BY iv.id_proyek
), proyek_per_klien AS (
  SELECT pr.id_klien, COUNT(*)::INTEGER AS jumlah_proyek,
         SUM(pr.nilai_kontrak)::NUMERIC(15,2) AS total_nilai_kontrak,
         COALESCE(SUM(pp.total_dibayar), 0)::NUMERIC(15,2) AS total_dibayar,
         COALESCE(SUM(ip.total_ditagih), 0)::NUMERIC(15,2) AS total_ditagih
  FROM public.proyek pr
  LEFT JOIN pembayaran_per_proyek pp ON pp.id_proyek = pr.id_proyek
  LEFT JOIN invoice_per_proyek ip ON ip.id_proyek = pr.id_proyek
  GROUP BY pr.id_klien
)
SELECT k.id_klien, k.nama, k.sumber_klien,
       COALESCE(pk.jumlah_proyek, 0)::INTEGER AS jumlah_proyek,
       COALESCE(pk.total_nilai_kontrak, 0)::NUMERIC(15,2) AS total_nilai_kontrak,
       COALESCE(pk.total_dibayar, 0)::NUMERIC(15,2) AS total_dibayar,
       GREATEST(0, COALESCE(pk.total_ditagih, 0) - COALESCE(pk.total_dibayar, 0))::NUMERIC(15,2) AS total_piutang
FROM public.klien k
LEFT JOIN proyek_per_klien pk ON pk.id_klien = k.id_klien;

CREATE VIEW public.v_rekap_sumber_klien
WITH (security_invoker = true)
AS
WITH sumber AS (
  SELECT UNNEST(ARRAY['Kenalan Pribadi','Relasi Tim','Instagram/Threads','Dosen/Akademik','Lainnya']::VARCHAR[]) AS sumber_klien
), proyek_per_klien AS (
  SELECT pr.id_klien, COUNT(*)::INTEGER AS jumlah_proyek,
         SUM(pr.nilai_kontrak)::NUMERIC(15,2) AS total_nilai_kontrak
  FROM public.proyek pr
  GROUP BY pr.id_klien
)
SELECT s.sumber_klien, COUNT(DISTINCT k.id_klien)::INTEGER AS jumlah_klien,
       COALESCE(SUM(COALESCE(pk.jumlah_proyek, 0)), 0)::INTEGER AS jumlah_proyek,
       COALESCE(SUM(COALESCE(pk.total_nilai_kontrak, 0)), 0)::NUMERIC(15,2) AS total_nilai_kontrak
FROM sumber s
LEFT JOIN public.klien k ON k.sumber_klien = s.sumber_klien
LEFT JOIN proyek_per_klien pk ON pk.id_klien = k.id_klien
GROUP BY s.sumber_klien;

-- View tambahan ini mempertahankan kontrak data Dashboard yang sudah dipakai UI.
CREATE VIEW public.v_rekap_dashboard
WITH (security_invoker = true)
AS
SELECT
  (SELECT COUNT(*)::INTEGER FROM public.klien) AS jumlah_klien,
  (SELECT COUNT(*)::INTEGER FROM public.proyek) AS jumlah_proyek,
  (SELECT COALESCE(SUM(pr.nilai_kontrak), 0)::NUMERIC(15,2) FROM public.proyek pr) AS total_nilai_kontrak,
  (SELECT COALESCE(SUM(iv.jumlah), 0)::NUMERIC(15,2) FROM public.invoice iv) AS total_ditagih,
  (SELECT COALESCE(SUM(pb.jumlah), 0)::NUMERIC(15,2) FROM public.pembayaran pb) AS total_dibayar,
  (SELECT COALESCE(SUM(v.sisa_tagihan), 0)::NUMERIC(15,2) FROM public.v_invoice_piutang v) AS total_piutang,
  (SELECT COUNT(*)::INTEGER FROM public.v_invoice_piutang v WHERE v.status_tagihan = 'Terlambat') AS invoice_terlambat,
  (SELECT COALESCE(SUM(v.layak_tagih_rp), 0)::NUMERIC(15,2) FROM public.v_proyek_progres v) AS total_layak_tagih;

-- ============================================================
-- 6 RLS
-- ============================================================
ALTER TABLE public.klien ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proyek ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tugas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pembayaran ENABLE ROW LEVEL SECURITY;

CREATE POLICY akses_pemilik ON public.klien
FOR ALL TO authenticated
USING (id_pemilik = (select auth.uid()))
WITH CHECK (id_pemilik = (select auth.uid()));
CREATE POLICY akses_pemilik ON public.proyek
FOR ALL TO authenticated
USING (id_pemilik = (select auth.uid()))
WITH CHECK (id_pemilik = (select auth.uid()));
CREATE POLICY akses_pemilik ON public.tugas
FOR ALL TO authenticated
USING (id_pemilik = (select auth.uid()))
WITH CHECK (id_pemilik = (select auth.uid()));
CREATE POLICY akses_pemilik ON public.invoice
FOR ALL TO authenticated
USING (id_pemilik = (select auth.uid()))
WITH CHECK (id_pemilik = (select auth.uid()));
CREATE POLICY akses_pemilik ON public.pembayaran
FOR ALL TO authenticated
USING (id_pemilik = (select auth.uid()))
WITH CHECK (id_pemilik = (select auth.uid()));

-- ============================================================
-- 7 Grant
-- ============================================================
REVOKE ALL PRIVILEGES ON TABLE public.klien, public.proyek, public.tugas, public.invoice, public.pembayaran
FROM anon, PUBLIC;
REVOKE ALL PRIVILEGES ON TABLE public.v_invoice_piutang, public.v_proyek_progres,
  public.v_klien_rekap, public.v_rekap_sumber_klien, public.v_rekap_dashboard
FROM anon, PUBLIC;
REVOKE ALL PRIVILEGES ON SEQUENCE public.seq_klien, public.seq_proyek, public.seq_tugas,
  public.seq_invoice, public.seq_pembayaran
FROM anon, PUBLIC;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.klien, public.proyek, public.tugas, public.invoice, public.pembayaran
TO authenticated;
GRANT SELECT ON TABLE public.v_invoice_piutang, public.v_proyek_progres,
  public.v_klien_rekap, public.v_rekap_sumber_klien, public.v_rekap_dashboard
TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.seq_klien, public.seq_proyek, public.seq_tugas,
  public.seq_invoice, public.seq_pembayaran TO authenticated;

-- ============================================================
-- 8 Fungsi RPC
-- Parameter bernama payload menjaga kompatibilitas dengan frontend
-- saat ini; p_payload juga didukung sebagai alias untuk integrasi baru.
-- ============================================================
CREATE OR REPLACE FUNCTION public.buat_proyek_lengkap(payload JSONB DEFAULT NULL, p_payload JSONB DEFAULT NULL)
RETURNS VARCHAR
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_data JSONB := COALESCE(p_payload, payload);
  v_klien JSONB;
  v_proyek JSONB;
  v_tugas JSONB;
  v_invoice JSONB;
  v_id_klien VARCHAR(10);
  v_id_proyek VARCHAR(10);
  v_item JSONB;
BEGIN
  IF payload IS NOT NULL AND p_payload IS NOT NULL THEN
    RAISE EXCEPTION 'Kirim salah satu payload proyek saja';
  END IF;
  IF v_data IS NULL OR jsonb_typeof(v_data) <> 'object' THEN
    RAISE EXCEPTION 'Data proyek tidak valid';
  END IF;

  v_klien := v_data->'klien';
  v_proyek := COALESCE(v_data->'proyek', v_data->'project');
  v_tugas := COALESCE(v_data->'tugas', v_data->'tasks', '[]'::JSONB);
  v_invoice := COALESCE(v_data->'invoice', v_data->'termin_pertama');

  IF COALESCE(v_klien->>'id_klien', '') <> '' THEN
    v_id_klien := v_klien->>'id_klien';
    IF NOT EXISTS (SELECT 1 FROM public.klien k WHERE k.id_klien = v_id_klien) THEN
      RAISE EXCEPTION 'Klien tidak ditemukan atau bukan milik akun Anda';
    END IF;
  ELSE
    v_klien := COALESCE(v_klien->'baru', v_klien);
    INSERT INTO public.klien (nama, email, asal_kota, sumber_klien)
    VALUES (
      NULLIF(BTRIM(v_klien->>'nama'), ''),
      LOWER(NULLIF(BTRIM(v_klien->>'email'), '')),
      NULLIF(BTRIM(v_klien->>'asal_kota'), ''),
      COALESCE(NULLIF(v_klien->>'sumber_klien', ''), 'Lainnya')
    )
    RETURNING id_klien INTO v_id_klien;
  END IF;

  IF v_proyek IS NULL OR jsonb_typeof(v_proyek) <> 'object' THEN
    RAISE EXCEPTION 'Data proyek tidak valid';
  END IF;
  INSERT INTO public.proyek (id_klien, nama, status, nilai_kontrak)
  VALUES (
    v_id_klien,
    NULLIF(BTRIM(v_proyek->>'nama'), ''),
    COALESCE(NULLIF(v_proyek->>'status', ''), 'Direncanakan'),
    NULLIF(v_proyek->>'nilai_kontrak', '')::NUMERIC(15,2)
  )
  RETURNING id_proyek INTO v_id_proyek;

  IF v_tugas IS NULL THEN v_tugas := '[]'::JSONB; END IF;
  IF jsonb_typeof(v_tugas) <> 'array' THEN
    RAISE EXCEPTION 'Daftar tugas tidak valid';
  END IF;
  FOR v_item IN SELECT value FROM jsonb_array_elements(v_tugas)
  LOOP
    INSERT INTO public.tugas (id_proyek, deskripsi, deadline, status_tugas, penanggung_jawab)
    VALUES (
      v_id_proyek,
      NULLIF(BTRIM(v_item->>'deskripsi'), ''),
      NULLIF(v_item->>'deadline', '')::DATE,
      COALESCE(NULLIF(v_item->>'status_tugas', ''), 'Belum Dikerjakan'),
      NULLIF(BTRIM(v_item->>'penanggung_jawab'), '')
    );
  END LOOP;

  IF v_invoice IS NOT NULL AND jsonb_typeof(v_invoice) <> 'null' THEN
    INSERT INTO public.invoice (id_proyek, tgl_terbit, jatuh_tempo, jumlah)
    VALUES (
      v_id_proyek,
      NULLIF(v_invoice->>'tgl_terbit', '')::DATE,
      NULLIF(v_invoice->>'jatuh_tempo', '')::DATE,
      NULLIF(v_invoice->>'jumlah', '')::NUMERIC(15,2)
    );
  END IF;

  RETURN v_id_proyek;
END;
$$;

CREATE OR REPLACE FUNCTION public.muat_data_contoh()
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  k1 VARCHAR(10); k2 VARCHAR(10); k3 VARCHAR(10); k4 VARCHAR(10); k5 VARCHAR(10);
  p1 VARCHAR(10); p2 VARCHAR(10); p3 VARCHAR(10); p4 VARCHAR(10); p5 VARCHAR(10); p6 VARCHAR(10);
  i1 VARCHAR(10); i2 VARCHAR(10); i3 VARCHAR(10); i4 VARCHAR(10); i5 VARCHAR(10); i6 VARCHAR(10);
BEGIN
  IF EXISTS (SELECT 1 FROM public.klien) THEN
    RAISE EXCEPTION 'Data contoh hanya dapat dimuat pada akun yang masih kosong';
  END IF;

  INSERT INTO public.klien (nama,email,asal_kota,sumber_klien)
  VALUES ('Rina Maharani','rina.maharani@gmail.com','Semarang','Kenalan Pribadi')
  RETURNING id_klien INTO k1;
  INSERT INTO public.klien (nama,email,asal_kota,sumber_klien)
  VALUES ('Budi Santoso','budi.santoso@gmail.com','Surabaya','Relasi Tim')
  RETURNING id_klien INTO k2;
  INSERT INTO public.klien (nama,email,asal_kota,sumber_klien)
  VALUES ('PT Maju Digital','admin@majudigital.co.id','Jakarta','Dosen/Akademik')
  RETURNING id_klien INTO k3;
  INSERT INTO public.klien (nama,email,asal_kota,sumber_klien)
  VALUES ('Sinta Dewi','sinta.dewi@yahoo.com',NULL,'Instagram/Threads')
  RETURNING id_klien INTO k4;
  INSERT INTO public.klien (nama,email,asal_kota,sumber_klien)
  VALUES ('Kopi Senja','halo@kopisenja.id','Bandung','Instagram/Threads')
  RETURNING id_klien INTO k5;

  INSERT INTO public.proyek (id_klien,nama,status,nilai_kontrak)
  VALUES (k1,'Website Company Profile Batik','Selesai',8000000) RETURNING id_proyek INTO p1;
  INSERT INTO public.proyek (id_klien,nama,status,nilai_kontrak)
  VALUES (k2,'Sistem Kasir Berbasis Web','Berjalan',15000000) RETURNING id_proyek INTO p2;
  INSERT INTO public.proyek (id_klien,nama,status,nilai_kontrak)
  VALUES (k3,'Aplikasi Manajemen Inventaris','Berjalan',25000000) RETURNING id_proyek INTO p3;
  INSERT INTO public.proyek (id_klien,nama,status,nilai_kontrak)
  VALUES (k4,'Landing Page Event Wisuda','Direncanakan',3500000) RETURNING id_proyek INTO p4;
  INSERT INTO public.proyek (id_klien,nama,status,nilai_kontrak)
  VALUES (k5,'Integrasi QRIS Toko Online','Berjalan',6000000) RETURNING id_proyek INTO p5;
  INSERT INTO public.proyek (id_klien,nama,status,nilai_kontrak)
  VALUES (k4,'Redesain Blog Pribadi','Dibatalkan',2000000) RETURNING id_proyek INTO p6;

  INSERT INTO public.tugas (id_proyek,deskripsi,deadline,status_tugas,penanggung_jawab) VALUES
  (p1,'Perancangan antarmuka halaman utama','2026-09-10','Selesai','Nisa'),
  (p1,'Pengembangan halaman katalog','2026-09-25','Selesai','Rizal'),
  (p1,'Deployment ke hosting','2026-10-05','Selesai','Rizal'),
  (p2,'Perancangan database kasir','2026-10-20','Selesai','Andi'),
  (p2,'Pengembangan API transaksi','2026-11-20','Dikerjakan','Andi'),
  (p2,'Modul laporan penjualan','2026-12-10','Belum Dikerjakan','Nisa'),
  (p3,'Analisis kebutuhan inventaris','2026-10-15','Selesai','Rizal'),
  (p3,'Pengembangan modul stok masuk-keluar','2026-11-30','Dikerjakan','Andi'),
  (p3,'Integrasi notifikasi WhatsApp','2026-12-20','Belum Dikerjakan','Nisa'),
  (p3,'Pengujian dan deployment','2027-01-15','Belum Dikerjakan','Rizal'),
  (p4,'Desain mockup landing page','2026-12-05','Belum Dikerjakan','Nisa'),
  (p5,'Integrasi API payment QRIS','2026-11-25','Dikerjakan','Andi'),
  (p5,'Pengujian transaksi sandbox','2026-12-05','Belum Dikerjakan','Rizal'),
  (p6,'Audit tampilan blog lama','2026-08-30','Belum Dikerjakan','Nisa'),
  (p6,'Rancangan tema baru','2026-09-15','Belum Dikerjakan','Nisa');

  INSERT INTO public.invoice (id_proyek,tgl_terbit,jatuh_tempo,jumlah) VALUES
  (p1,'2026-09-01','2026-09-15',4000000) RETURNING id_invoice INTO i1;
  INSERT INTO public.invoice (id_proyek,tgl_terbit,jatuh_tempo,jumlah) VALUES
  (p1,'2026-10-06','2026-10-20',4000000) RETURNING id_invoice INTO i2;
  INSERT INTO public.invoice (id_proyek,tgl_terbit,jatuh_tempo,jumlah) VALUES
  (p2,'2026-10-01','2026-10-15',7500000) RETURNING id_invoice INTO i3;
  INSERT INTO public.invoice (id_proyek,tgl_terbit,jatuh_tempo,jumlah) VALUES
  (p3,'2026-10-05','2026-10-19',10000000) RETURNING id_invoice INTO i4;
  INSERT INTO public.invoice (id_proyek,tgl_terbit,jatuh_tempo,jumlah) VALUES
  (p5,'2026-11-01','2026-11-15',3000000) RETURNING id_invoice INTO i5;
  INSERT INTO public.invoice (id_proyek,tgl_terbit,jatuh_tempo,jumlah) VALUES
  (p3,'2026-11-12','2026-11-26',7500000) RETURNING id_invoice INTO i6;

  INSERT INTO public.pembayaran (id_invoice,tgl_bayar,jumlah,metode) VALUES
  (i1,'2026-09-03',4000000,'Transfer Bank'),
  (i2,'2026-10-08',4000000,'QRIS'),
  (i3,'2026-10-03',7500000,'Transfer Bank'),
  (i4,'2026-10-09',4000000,'E-Wallet'),
  (i4,'2026-10-25',2000000,'Tunai');
END;
$$;

CREATE OR REPLACE FUNCTION public.hapus_semua_data_saya()
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.klien;
END;
$$;

REVOKE ALL ON FUNCTION public.buat_proyek_lengkap(JSONB, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.muat_data_contoh() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.hapus_semua_data_saya() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buat_proyek_lengkap(JSONB, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.muat_data_contoh() TO authenticated;
GRANT EXECUTE ON FUNCTION public.hapus_semua_data_saya() TO authenticated;

NOTIFY pgrst, 'reload schema';

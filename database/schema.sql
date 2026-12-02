-- InvoTrack — jalankan satu kali di Supabase SQL Editor pada proyek baru.

CREATE SEQUENCE public.klien_id_seq START 1;
CREATE SEQUENCE public.proyek_id_seq START 1;
CREATE SEQUENCE public.tugas_id_seq START 1;
CREATE SEQUENCE public.invoice_id_seq START 1;
CREATE SEQUENCE public.pembayaran_id_seq START 1;

CREATE TABLE public.klien (
  id_klien VARCHAR(10) PRIMARY KEY DEFAULT ('K' || LPAD(nextval('public.klien_id_seq')::TEXT, 3, '0')),
  nama VARCHAR(100) NOT NULL,
  email VARCHAR(100) NOT NULL UNIQUE,
  asal_kota VARCHAR(50),
  sumber_klien VARCHAR(30) NOT NULL DEFAULT 'Lainnya'
    CHECK (sumber_klien IN ('Kenalan Pribadi','Relasi Tim','Instagram/Threads','Dosen/Akademik','Lainnya'))
);

CREATE TABLE public.proyek (
  id_proyek VARCHAR(10) PRIMARY KEY DEFAULT ('P' || LPAD(nextval('public.proyek_id_seq')::TEXT, 3, '0')),
  id_klien VARCHAR(10) NOT NULL REFERENCES public.klien(id_klien) ON DELETE CASCADE ON UPDATE CASCADE,
  nama VARCHAR(150) NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('Direncanakan','Berjalan','Selesai','Dibatalkan')),
  nilai_kontrak NUMERIC(15,2) NOT NULL CHECK (nilai_kontrak > 0)
);

CREATE TABLE public.tugas (
  id_tugas VARCHAR(10) PRIMARY KEY DEFAULT ('T' || LPAD(nextval('public.tugas_id_seq')::TEXT, 3, '0')),
  id_proyek VARCHAR(10) NOT NULL REFERENCES public.proyek(id_proyek) ON DELETE CASCADE ON UPDATE CASCADE,
  deskripsi VARCHAR(255) NOT NULL,
  deadline DATE NOT NULL,
  status_tugas VARCHAR(20) NOT NULL CHECK (status_tugas IN ('Belum Dikerjakan','Dikerjakan','Selesai')),
  penanggung_jawab VARCHAR(50)
);

CREATE TABLE public.invoice (
  id_invoice VARCHAR(10) PRIMARY KEY DEFAULT ('INV' || LPAD(nextval('public.invoice_id_seq')::TEXT, 3, '0')),
  id_proyek VARCHAR(10) NOT NULL REFERENCES public.proyek(id_proyek) ON DELETE CASCADE ON UPDATE CASCADE,
  tgl_terbit DATE NOT NULL,
  jatuh_tempo DATE NOT NULL CHECK (jatuh_tempo >= tgl_terbit),
  jumlah NUMERIC(15,2) NOT NULL CHECK (jumlah > 0),
  status_bayar VARCHAR(20) NOT NULL DEFAULT 'Belum Dibayar' CHECK (status_bayar IN ('Belum Dibayar','Sebagian','Lunas'))
);

CREATE TABLE public.pembayaran (
  id_pembayaran VARCHAR(10) PRIMARY KEY DEFAULT ('PAY' || LPAD(nextval('public.pembayaran_id_seq')::TEXT, 3, '0')),
  id_invoice VARCHAR(10) NOT NULL REFERENCES public.invoice(id_invoice) ON DELETE CASCADE ON UPDATE CASCADE,
  tgl_bayar DATE NOT NULL,
  jumlah NUMERIC(15,2) NOT NULL CHECK (jumlah > 0),
  metode VARCHAR(30) NOT NULL CHECK (metode IN ('Transfer Bank','E-Wallet','QRIS','Tunai'))
);

-- Mencegah total pembayaran melampaui nilai invoice, termasuk saat invoice pembayaran dipindahkan.
CREATE OR REPLACE FUNCTION public.cek_batas_pembayaran()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE total_lain NUMERIC(15,2); batas NUMERIC(15,2);
BEGIN
  SELECT jumlah INTO batas FROM public.invoice WHERE id_invoice = NEW.id_invoice FOR UPDATE;
  IF batas IS NULL THEN RAISE EXCEPTION 'Invoice tidak ditemukan.'; END IF;
  SELECT COALESCE(SUM(jumlah), 0) INTO total_lain FROM public.pembayaran
   WHERE id_invoice = NEW.id_invoice AND (TG_OP = 'INSERT' OR id_pembayaran <> OLD.id_pembayaran);
  IF total_lain + NEW.jumlah > batas THEN
    RAISE EXCEPTION 'Total pembayaran melebihi jumlah invoice. Sisa yang dapat dibayar: Rp %.', TO_CHAR(GREATEST(0, batas-total_lain), 'FM999G999G999G999G990D00');
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER pembayaran_cek_batas BEFORE INSERT OR UPDATE ON public.pembayaran
FOR EACH ROW EXECUTE FUNCTION public.cek_batas_pembayaran();

-- Total invoice aktif per proyek tidak boleh melampaui nilai kontraknya.
CREATE OR REPLACE FUNCTION public.cek_batas_invoice()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE total_lain NUMERIC(15,2); batas NUMERIC(15,2);
BEGIN
  SELECT nilai_kontrak INTO batas FROM public.proyek WHERE id_proyek = NEW.id_proyek FOR UPDATE;
  IF batas IS NULL THEN RAISE EXCEPTION 'Proyek tidak ditemukan.'; END IF;
  SELECT COALESCE(SUM(jumlah), 0) INTO total_lain FROM public.invoice
   WHERE id_proyek = NEW.id_proyek AND (TG_OP = 'INSERT' OR id_invoice <> OLD.id_invoice);
  IF total_lain + NEW.jumlah > batas THEN
    RAISE EXCEPTION 'Total invoice melebihi nilai kontrak proyek. Sisa yang dapat ditagihkan: Rp %.', TO_CHAR(GREATEST(0, batas-total_lain), 'FM999G999G999G999G990D00');
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER invoice_cek_batas BEFORE INSERT OR UPDATE ON public.invoice
FOR EACH ROW EXECUTE FUNCTION public.cek_batas_invoice();

CREATE OR REPLACE FUNCTION public.perbarui_status_invoice(p_id_invoice VARCHAR)
RETURNS VOID LANGUAGE plpgsql SET search_path = public AS $$
DECLARE total NUMERIC(15,2); jumlah_invoice NUMERIC(15,2);
BEGIN
  SELECT jumlah INTO jumlah_invoice FROM public.invoice WHERE id_invoice = p_id_invoice;
  IF jumlah_invoice IS NULL THEN RETURN; END IF;
  SELECT COALESCE(SUM(jumlah),0) INTO total FROM public.pembayaran WHERE id_invoice = p_id_invoice;
  UPDATE public.invoice SET status_bayar = CASE
    WHEN total = 0 THEN 'Belum Dibayar'
    WHEN total < jumlah_invoice THEN 'Sebagian'
    ELSE 'Lunas' END
  WHERE id_invoice = p_id_invoice;
END; $$;

CREATE OR REPLACE FUNCTION public.sinkron_status_dari_pembayaran()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN PERFORM public.perbarui_status_invoice(OLD.id_invoice); RETURN OLD; END IF;
  PERFORM public.perbarui_status_invoice(NEW.id_invoice);
  IF TG_OP = 'UPDATE' AND OLD.id_invoice <> NEW.id_invoice THEN PERFORM public.perbarui_status_invoice(OLD.id_invoice); END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER pembayaran_sinkron_status AFTER INSERT OR UPDATE OR DELETE ON public.pembayaran
FOR EACH ROW EXECUTE FUNCTION public.sinkron_status_dari_pembayaran();

CREATE OR REPLACE FUNCTION public.sinkron_status_dari_jumlah_invoice()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  PERFORM public.perbarui_status_invoice(NEW.id_invoice);
  RETURN NEW;
END; $$;
CREATE TRIGGER invoice_sinkron_status_jumlah AFTER UPDATE OF jumlah ON public.invoice
FOR EACH ROW WHEN (OLD.jumlah IS DISTINCT FROM NEW.jumlah)
EXECUTE FUNCTION public.sinkron_status_dari_jumlah_invoice();

CREATE VIEW public.v_invoice_piutang WITH (security_invoker = true) AS
SELECT i.id_invoice, i.id_proyek, pr.nama AS nama_proyek, k.id_klien, k.nama AS nama_klien,
       i.tgl_terbit, i.jatuh_tempo, i.jumlah,
       COALESCE(p.total_dibayar,0)::NUMERIC(15,2) AS total_dibayar,
       GREATEST(0, i.jumlah-COALESCE(p.total_dibayar,0))::NUMERIC(15,2) AS sisa_tagihan,
       i.status_bayar,
       CASE WHEN i.status_bayar = 'Lunas' THEN 0 ELSE GREATEST(0, CURRENT_DATE-i.jatuh_tempo) END AS hari_terlambat,
       CASE WHEN i.status_bayar = 'Lunas' THEN 'Lunas'
            WHEN i.jatuh_tempo < CURRENT_DATE THEN 'Terlambat'
            WHEN i.jatuh_tempo <= CURRENT_DATE+7 THEN 'Jatuh Tempo <= 7 Hari'
            ELSE 'Belum Jatuh Tempo' END AS status_tagihan
FROM public.invoice i
JOIN public.proyek pr ON pr.id_proyek = i.id_proyek
JOIN public.klien k ON k.id_klien = pr.id_klien
LEFT JOIN (SELECT id_invoice, SUM(jumlah) AS total_dibayar FROM public.pembayaran GROUP BY id_invoice) p ON p.id_invoice=i.id_invoice;

CREATE VIEW public.v_proyek_progres WITH (security_invoker = true) AS
WITH tugas_agregat AS (
  SELECT id_proyek, COUNT(*)::INTEGER AS jumlah_tugas,
         COUNT(*) FILTER (WHERE status_tugas='Selesai')::INTEGER AS tugas_selesai
  FROM public.tugas GROUP BY id_proyek
), invoice_agregat AS (
  SELECT i.id_proyek, SUM(i.jumlah)::NUMERIC(15,2) AS total_ditagih,
         COALESCE(SUM(p.total_dibayar),0)::NUMERIC(15,2) AS total_dibayar
  FROM public.invoice i LEFT JOIN (SELECT id_invoice,SUM(jumlah) AS total_dibayar FROM public.pembayaran GROUP BY id_invoice) p ON p.id_invoice=i.id_invoice
  GROUP BY i.id_proyek
)
SELECT pr.id_proyek, pr.nama, k.id_klien, k.nama AS nama_klien, pr.status, pr.nilai_kontrak,
       COALESCE(t.jumlah_tugas,0)::INTEGER AS jumlah_tugas,
       COALESCE(t.tugas_selesai,0)::INTEGER AS tugas_selesai,
       CASE WHEN COALESCE(t.jumlah_tugas,0)=0 THEN 0 ELSE ROUND(100.0*t.tugas_selesai/t.jumlah_tugas,2) END AS persen_progres,
       COALESCE(i.total_ditagih,0)::NUMERIC(15,2) AS total_ditagih,
       COALESCE(i.total_dibayar,0)::NUMERIC(15,2) AS total_dibayar,
       CASE WHEN COALESCE(t.jumlah_tugas,0)=0 THEN 0 ELSE ROUND(t.tugas_selesai::NUMERIC/t.jumlah_tugas*pr.nilai_kontrak,2) END::NUMERIC(15,2) AS nilai_terealisasi,
       GREATEST(0, CASE WHEN COALESCE(t.jumlah_tugas,0)=0 THEN 0 ELSE ROUND(t.tugas_selesai::NUMERIC/t.jumlah_tugas*pr.nilai_kontrak,2) END-COALESCE(i.total_ditagih,0))::NUMERIC(15,2) AS layak_tagih_rp
FROM public.proyek pr JOIN public.klien k ON k.id_klien=pr.id_klien
LEFT JOIN tugas_agregat t ON t.id_proyek=pr.id_proyek
LEFT JOIN invoice_agregat i ON i.id_proyek=pr.id_proyek;

CREATE VIEW public.v_klien_rekap WITH (security_invoker = true) AS
WITH pembayaran_proyek AS (
  SELECT pr.id_proyek, COALESCE(SUM(pb.jumlah),0)::NUMERIC(15,2) AS total_dibayar
  FROM public.proyek pr LEFT JOIN public.invoice iv ON iv.id_proyek=pr.id_proyek
  LEFT JOIN public.pembayaran pb ON pb.id_invoice=iv.id_invoice GROUP BY pr.id_proyek
), piutang_proyek AS (
  SELECT iv.id_proyek, SUM(GREATEST(0,iv.jumlah-COALESCE(pb.total_dibayar,0)))::NUMERIC(15,2) AS total_piutang
  FROM public.invoice iv LEFT JOIN (SELECT id_invoice,SUM(jumlah) AS total_dibayar FROM public.pembayaran GROUP BY id_invoice) pb ON pb.id_invoice=iv.id_invoice
  GROUP BY iv.id_proyek
)
SELECT k.id_klien, k.nama, k.sumber_klien,
       COUNT(pr.id_proyek)::INTEGER AS jumlah_proyek,
       COALESCE(SUM(pr.nilai_kontrak),0)::NUMERIC(15,2) AS total_nilai_kontrak,
       COALESCE(SUM(pp.total_dibayar),0)::NUMERIC(15,2) AS total_dibayar,
       COALESCE(SUM(ip.total_piutang),0)::NUMERIC(15,2) AS total_piutang
FROM public.klien k LEFT JOIN public.proyek pr ON pr.id_klien=k.id_klien
LEFT JOIN pembayaran_proyek pp ON pp.id_proyek=pr.id_proyek
LEFT JOIN piutang_proyek ip ON ip.id_proyek=pr.id_proyek
GROUP BY k.id_klien, k.nama, k.sumber_klien;

CREATE VIEW public.v_rekap_sumber_klien WITH (security_invoker = true) AS
WITH sumber AS (
  SELECT UNNEST(ARRAY['Kenalan Pribadi','Relasi Tim','Instagram/Threads','Dosen/Akademik','Lainnya']::VARCHAR[]) AS sumber_klien
)
SELECT s.sumber_klien, COUNT(DISTINCT k.id_klien)::INTEGER AS jumlah_klien,
       COUNT(pr.id_proyek)::INTEGER AS jumlah_proyek,
       COALESCE(SUM(pr.nilai_kontrak),0)::NUMERIC(15,2) AS total_nilai_kontrak
FROM sumber s LEFT JOIN public.klien k ON k.sumber_klien=s.sumber_klien
LEFT JOIN public.proyek pr ON pr.id_klien=k.id_klien
GROUP BY s.sumber_klien;

-- Satu baris angka ringkasan global, agar frontend tidak menghitung agregat sendiri.
CREATE VIEW public.v_rekap_dashboard WITH (security_invoker = true) AS
SELECT
  (SELECT COUNT(*)::INTEGER FROM public.klien) AS jumlah_klien,
  (SELECT COUNT(*)::INTEGER FROM public.proyek) AS jumlah_proyek,
  (SELECT COALESCE(SUM(nilai_kontrak),0)::NUMERIC(15,2) FROM public.proyek) AS total_nilai_kontrak,
  (SELECT COALESCE(SUM(jumlah),0)::NUMERIC(15,2) FROM public.invoice) AS total_ditagih,
  (SELECT COALESCE(SUM(jumlah),0)::NUMERIC(15,2) FROM public.pembayaran) AS total_dibayar,
  (SELECT COALESCE(SUM(sisa_tagihan),0)::NUMERIC(15,2) FROM public.v_invoice_piutang) AS total_piutang,
  (SELECT COUNT(*)::INTEGER FROM public.v_invoice_piutang WHERE status_tagihan='Terlambat') AS invoice_terlambat,
  (SELECT COALESCE(SUM(layak_tagih_rp),0)::NUMERIC(15,2) FROM public.v_proyek_progres) AS total_layak_tagih;

ALTER TABLE public.klien ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proyek ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tugas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pembayaran ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated dapat mengelola klien" ON public.klien FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated dapat mengelola proyek" ON public.proyek FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated dapat mengelola tugas" ON public.tugas FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated dapat mengelola invoice" ON public.invoice FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated dapat mengelola pembayaran" ON public.pembayaran FOR ALL TO authenticated USING (true) WITH CHECK (true);

REVOKE ALL ON public.klien, public.proyek, public.tugas, public.invoice, public.pembayaran FROM PUBLIC, anon;
REVOKE ALL ON public.v_invoice_piutang, public.v_proyek_progres, public.v_klien_rekap, public.v_rekap_sumber_klien, public.v_rekap_dashboard FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.klien, public.proyek, public.tugas, public.invoice, public.pembayaran TO authenticated;
GRANT SELECT ON public.v_invoice_piutang, public.v_proyek_progres, public.v_klien_rekap, public.v_rekap_sumber_klien, public.v_rekap_dashboard TO authenticated;
REVOKE ALL ON SEQUENCE public.klien_id_seq, public.proyek_id_seq, public.tugas_id_seq, public.invoice_id_seq, public.pembayaran_id_seq FROM PUBLIC, anon;
GRANT USAGE, SELECT ON SEQUENCE public.klien_id_seq, public.proyek_id_seq, public.tugas_id_seq, public.invoice_id_seq, public.pembayaran_id_seq TO authenticated;

-- Seed disisipkan dalam urutan yang memenuhi foreign key.
INSERT INTO public.klien (id_klien,nama,email,asal_kota,sumber_klien) VALUES
('K001','Rina Maharani','rina.maharani@gmail.com','Semarang','Kenalan Pribadi'),('K002','Budi Santoso','budi.santoso@gmail.com','Surabaya','Relasi Tim'),('K003','PT Maju Digital','admin@majudigital.co.id','Jakarta','Dosen/Akademik'),('K004','Sinta Dewi','sinta.dewi@yahoo.com',NULL,'Instagram/Threads'),('K005','Kopi Senja','halo@kopisenja.id','Bandung','Instagram/Threads');
INSERT INTO public.proyek (id_proyek,id_klien,nama,status,nilai_kontrak) VALUES
('P001','K001','Website Company Profile Batik','Selesai',8000000),('P002','K002','Sistem Kasir Berbasis Web','Berjalan',15000000),('P003','K003','Aplikasi Manajemen Inventaris','Berjalan',25000000),('P004','K004','Landing Page Event Wisuda','Direncanakan',3500000),('P005','K005','Integrasi QRIS Toko Online','Berjalan',6000000),('P006','K004','Redesain Blog Pribadi','Dibatalkan',2000000);
INSERT INTO public.tugas (id_tugas,id_proyek,deskripsi,deadline,status_tugas,penanggung_jawab) VALUES
('T001','P001','Perancangan antarmuka halaman utama','2026-09-10','Selesai','Nisa'),('T002','P001','Pengembangan halaman katalog','2026-09-25','Selesai','Rizal'),('T003','P001','Deployment ke hosting','2026-10-05','Selesai','Rizal'),('T004','P002','Perancangan database kasir','2026-10-20','Selesai','Andi'),('T005','P002','Pengembangan API transaksi','2026-11-20','Dikerjakan','Andi'),('T006','P002','Modul laporan penjualan','2026-12-10','Belum Dikerjakan','Nisa'),('T007','P003','Analisis kebutuhan inventaris','2026-10-15','Selesai','Rizal'),('T008','P003','Pengembangan modul stok masuk-keluar','2026-11-30','Dikerjakan','Andi'),('T009','P003','Integrasi notifikasi WhatsApp','2026-12-20','Belum Dikerjakan','Nisa'),('T010','P003','Pengujian dan deployment','2027-01-15','Belum Dikerjakan','Rizal'),('T011','P004','Desain mockup landing page','2026-12-05','Belum Dikerjakan','Nisa'),('T012','P005','Integrasi API payment QRIS','2026-11-25','Dikerjakan','Andi'),('T013','P005','Pengujian transaksi sandbox','2026-12-05','Belum Dikerjakan','Rizal'),('T014','P006','Audit tampilan blog lama','2026-08-30','Belum Dikerjakan','Nisa'),('T015','P006','Rancangan tema baru','2026-09-15','Belum Dikerjakan','Nisa');
INSERT INTO public.invoice (id_invoice,id_proyek,tgl_terbit,jatuh_tempo,jumlah,status_bayar) VALUES
('INV001','P001','2026-09-01','2026-09-15',4000000,'Belum Dibayar'),('INV002','P001','2026-10-06','2026-10-20',4000000,'Belum Dibayar'),('INV003','P002','2026-10-01','2026-10-15',7500000,'Belum Dibayar'),('INV004','P003','2026-10-05','2026-10-19',10000000,'Belum Dibayar'),('INV005','P005','2026-11-01','2026-11-15',3000000,'Belum Dibayar'),('INV006','P003','2026-11-12','2026-11-26',7500000,'Belum Dibayar');
INSERT INTO public.pembayaran (id_pembayaran,id_invoice,tgl_bayar,jumlah,metode) VALUES
('PAY001','INV001','2026-09-03',4000000,'Transfer Bank'),('PAY002','INV002','2026-10-08',4000000,'QRIS'),('PAY003','INV003','2026-10-03',7500000,'Transfer Bank'),('PAY004','INV004','2026-10-09',4000000,'E-Wallet'),('PAY005','INV004','2026-10-25',2000000,'Tunai');

SELECT setval('public.klien_id_seq',5,true);
SELECT setval('public.proyek_id_seq',6,true);
SELECT setval('public.tugas_id_seq',15,true);
SELECT setval('public.invoice_id_seq',6,true);
SELECT setval('public.pembayaran_id_seq',5,true);

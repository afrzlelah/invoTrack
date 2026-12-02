-- Jalankan setelah database/schema.sql di Supabase SQL Editor.
-- Membuat klien (opsional), proyek, tugas, dan termin pertama dalam satu transaksi.
CREATE OR REPLACE FUNCTION public.buat_proyek_lengkap(payload JSONB)
RETURNS VARCHAR(10)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_id_klien VARCHAR(10);
  v_id_proyek VARCHAR(10);
  v_tugas JSONB;
  v_termin JSONB;
BEGIN
  IF payload IS NULL OR jsonb_typeof(payload) <> 'object' THEN
    RAISE EXCEPTION 'Data proyek tidak valid.';
  END IF;

  IF COALESCE(payload #>> '{klien,id_klien}', '') <> '' THEN
    v_id_klien := payload #>> '{klien,id_klien}';
    IF NOT EXISTS (SELECT 1 FROM public.klien WHERE id_klien = v_id_klien) THEN
      RAISE EXCEPTION 'Klien yang dipilih tidak ditemukan.';
    END IF;
  ELSE
    INSERT INTO public.klien (nama, email, asal_kota, sumber_klien)
    VALUES (
      NULLIF(BTRIM(payload #>> '{klien,nama}'), ''),
      LOWER(NULLIF(BTRIM(payload #>> '{klien,email}'), '')),
      NULLIF(BTRIM(payload #>> '{klien,asal_kota}'), ''),
      COALESCE(NULLIF(payload #>> '{klien,sumber_klien}', ''), 'Lainnya')
    )
    RETURNING id_klien INTO v_id_klien;
  END IF;

  INSERT INTO public.proyek (id_klien, nama, status, nilai_kontrak)
  VALUES (
    v_id_klien,
    NULLIF(BTRIM(payload #>> '{proyek,nama}'), ''),
    COALESCE(NULLIF(payload #>> '{proyek,status}', ''), 'Direncanakan'),
    NULLIF(payload #>> '{proyek,nilai_kontrak}', '')::NUMERIC(15,2)
  )
  RETURNING id_proyek INTO v_id_proyek;

  v_tugas := COALESCE(payload->'tugas', '[]'::JSONB);
  IF jsonb_typeof(v_tugas) <> 'array' THEN
    RAISE EXCEPTION 'Daftar tugas tidak valid.';
  END IF;
  INSERT INTO public.tugas (id_proyek, deskripsi, deadline, status_tugas, penanggung_jawab)
  SELECT v_id_proyek,
         NULLIF(BTRIM(item->>'deskripsi'), ''),
         NULLIF(item->>'deadline', '')::DATE,
         'Belum Dikerjakan',
         NULLIF(BTRIM(item->>'penanggung_jawab'), '')
  FROM jsonb_array_elements(v_tugas) AS tugas_awal(item);

  v_termin := payload->'termin_pertama';
  IF v_termin IS NOT NULL AND jsonb_typeof(v_termin) <> 'null' THEN
    INSERT INTO public.invoice (id_proyek, tgl_terbit, jatuh_tempo, jumlah)
    VALUES (
      v_id_proyek,
      NULLIF(v_termin->>'tgl_terbit', '')::DATE,
      NULLIF(v_termin->>'jatuh_tempo', '')::DATE,
      NULLIF(v_termin->>'jumlah', '')::NUMERIC(15,2)
    );
  END IF;

  RETURN v_id_proyek;
END;
$$;

REVOKE ALL ON FUNCTION public.buat_proyek_lengkap(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buat_proyek_lengkap(JSONB) TO authenticated;

-- Segarkan daftar fungsi yang dibaca PostgREST untuk RPC Supabase.
NOTIFY pgrst, 'reload schema';

-- Verifikasi tanda tangan RPC yang akan dipanggil frontend:
SELECT n.nspname AS skema, p.proname AS nama_fungsi,
       pg_get_function_identity_arguments(p.oid) AS argumen,
       p.prorettype::regtype AS tipe_hasil
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'buat_proyek_lengkap';

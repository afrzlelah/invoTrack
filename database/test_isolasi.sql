-- Uji isolasi InvoTrack di Supabase SQL Editor.
-- Ganti USER_A_UUID dan USER_B_UUID dengan UUID berbeda dari auth.users.
-- Contoh: '11111111-1111-4111-8111-111111111111'
-- Seluruh perubahan data dibatalkan di akhir dengan ROLLBACK.
BEGIN;

-- Nilai invotrack.test_* memakai cakupan sesi agar tersedia saat role berubah.
SELECT set_config('invotrack.test_user_a', 'USER_A_UUID', false);
SELECT set_config('invotrack.test_user_b', 'USER_B_UUID', false);

SELECT set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', current_setting('invotrack.test_user_a'),
    'role', 'authenticated'
  )::TEXT,
  true
);
SET LOCAL ROLE authenticated;

-- Tes 1-7: isolasi pemilik dan email unik per akun.
DO $$
DECLARE
  v_user_a UUID := current_setting('invotrack.test_user_a')::UUID;
  v_user_b UUID := current_setting('invotrack.test_user_b')::UUID;
  v_klien_a VARCHAR(10);
  v_klien_b VARCHAR(10);
  v_jumlah INTEGER;
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user_a, 'role', 'authenticated')::TEXT,
    true
  );

  -- EXPECTED: berhasil; akun A dapat membuat klien.
  INSERT INTO public.klien (nama, email, asal_kota, sumber_klien)
  VALUES ('Uji Akun A', 'uji@contoh.com', NULL, 'Lainnya')
  RETURNING id_klien INTO v_klien_a;

  PERFORM set_config('invotrack.test_klien_a', v_klien_a, false);
  RAISE NOTICE 'EXPECTED: akun A berhasil membuat klien %', v_klien_a;

  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user_b, 'role', 'authenticated')::TEXT,
    true
  );

  -- EXPECTED: 0; akun B tidak melihat data akun A.
  SELECT COUNT(*) INTO v_jumlah
  FROM public.klien
  WHERE email = 'uji@contoh.com';

  IF v_jumlah <> 0 THEN
    RAISE EXCEPTION 'GAGAL: akun B melihat data akun A';
  END IF;
  RAISE NOTICE 'EXPECTED: akun B menghitung 0 klien milik akun A';

  -- EXPECTED: error "Klien tidak ditemukan atau bukan milik akun Anda".
  BEGIN
    INSERT INTO public.proyek (id_klien, nama, status, nilai_kontrak)
    VALUES (v_klien_a, 'Proyek lintas akun', 'Direncanakan', 1000000);

    RAISE EXCEPTION 'GAGAL: insert proyek lintas akun berhasil';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM = 'Klien tidak ditemukan atau bukan milik akun Anda' THEN
        RAISE NOTICE 'EXPECTED: proyek lintas akun ditolak';
      ELSE
        RAISE;
      END IF;
  END;

  -- EXPECTED: UPDATE 0 baris.
  UPDATE public.klien
  SET nama = 'Tidak boleh terlihat'
  WHERE id_klien = v_klien_a;

  GET DIAGNOSTICS v_jumlah = ROW_COUNT;
  IF v_jumlah <> 0 THEN
    RAISE EXCEPTION 'GAGAL: akun B mengubah klien akun A';
  END IF;
  RAISE NOTICE 'EXPECTED: UPDATE klien akun A memengaruhi 0 baris';

  -- EXPECTED: DELETE 0 baris.
  DELETE FROM public.klien
  WHERE id_klien = v_klien_a;

  GET DIAGNOSTICS v_jumlah = ROW_COUNT;
  IF v_jumlah <> 0 THEN
    RAISE EXCEPTION 'GAGAL: akun B menghapus klien akun A';
  END IF;
  RAISE NOTICE 'EXPECTED: DELETE klien akun A memengaruhi 0 baris';

  -- EXPECTED: RLS menolak akun B menetapkan pemilik akun A.
  BEGIN
    INSERT INTO public.klien (id_pemilik, nama, email, sumber_klien)
    VALUES (v_user_a, 'Pemalsuan Pemilik', 'pemalsuan@contoh.com', 'Lainnya');

    RAISE EXCEPTION 'GAGAL: akun B berhasil menetapkan pemilik akun A';
  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE 'EXPECTED: RLS menolak id_pemilik milik akun A';
  END;

  -- EXPECTED: berhasil; email yang sama boleh digunakan akun berbeda.
  INSERT INTO public.klien (nama, email, sumber_klien)
  VALUES ('Uji Akun B', 'uji@contoh.com', 'Lainnya')
  RETURNING id_klien INTO v_klien_b;

  PERFORM set_config('invotrack.test_klien_b', v_klien_b, false);
  RAISE NOTICE 'EXPECTED: akun B dapat memakai email yang sama';

  -- EXPECTED: duplikasi email dalam akun B ditolak.
  BEGIN
    INSERT INTO public.klien (nama, email, sumber_klien)
    VALUES ('Duplikat Akun B', 'uji@contoh.com', 'Lainnya');

    RAISE EXCEPTION 'GAGAL: email duplikat dalam akun B berhasil';
  EXCEPTION
    WHEN unique_violation THEN
      RAISE NOTICE 'EXPECTED: email duplikat dalam akun yang sama ditolak';
  END;
END;
$$;

-- Tes 8: role anon tidak boleh membaca tabel.
RESET ROLE;
SELECT set_config(
  'request.jwt.claims',
  json_build_object('role', 'anon')::TEXT,
  true
);
SET LOCAL ROLE anon;

DO $$
DECLARE
  v_jumlah BIGINT;
BEGIN
  BEGIN
    SELECT COUNT(*) INTO v_jumlah FROM public.klien;
    RAISE EXCEPTION 'GAGAL: role anon berhasil membaca klien';
  EXCEPTION
    WHEN insufficient_privilege THEN
      RAISE NOTICE 'EXPECTED: role anon mendapat permission denied';
  END;
END;
$$;

-- Tes 9-11: batas invoice/pembayaran dan seed data.
RESET ROLE;
SELECT set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', current_setting('invotrack.test_user_a'),
    'role', 'authenticated'
  )::TEXT,
  true
);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_user_a UUID := current_setting('invotrack.test_user_a')::UUID;
  v_user_b UUID := current_setting('invotrack.test_user_b')::UUID;
  v_klien_a VARCHAR(10);
  v_proyek_a VARCHAR(10);
  v_invoice_a VARCHAR(10);
  v_status VARCHAR(20);
BEGIN
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user_a, 'role', 'authenticated')::TEXT,
    true
  );

  v_klien_a := current_setting('invotrack.test_klien_a');

  -- EXPECTED: pemilik data tidak dapat diubah.
  BEGIN
    UPDATE public.klien
    SET id_pemilik = v_user_b
    WHERE id_klien = v_klien_a;

    RAISE EXCEPTION 'GAGAL: pemilik klien dapat diubah';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM = 'Pemilik data tidak dapat diubah' THEN
        RAISE NOTICE 'EXPECTED: id_pemilik tidak dapat diubah';
      ELSE
        RAISE;
      END IF;
  END;

  INSERT INTO public.proyek (id_klien, nama, status, nilai_kontrak)
  VALUES (v_klien_a, 'Proyek batas invoice', 'Berjalan', 1000000)
  RETURNING id_proyek INTO v_proyek_a;

  PERFORM set_config('invotrack.test_proyek_a', v_proyek_a, false);

  -- EXPECTED: invoice pertama berhasil.
  INSERT INTO public.invoice (id_proyek, tgl_terbit, jatuh_tempo, jumlah)
  VALUES (v_proyek_a, CURRENT_DATE, CURRENT_DATE + 14, 600000)
  RETURNING id_invoice INTO v_invoice_a;

  PERFORM set_config('invotrack.test_invoice_a', v_invoice_a, false);

  -- EXPECTED: invoice kedua ditolak karena totalnya melebihi kontrak.
  BEGIN
    INSERT INTO public.invoice (id_proyek, tgl_terbit, jatuh_tempo, jumlah)
    VALUES (v_proyek_a, CURRENT_DATE, CURRENT_DATE + 14, 600000);

    RAISE EXCEPTION 'GAGAL: total invoice di atas nilai kontrak berhasil';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM = 'Total invoice melebihi nilai kontrak proyek' THEN
        RAISE NOTICE 'EXPECTED: total invoice di atas kontrak ditolak';
      ELSE
        RAISE;
      END IF;
  END;

  -- EXPECTED: pembayaran Rp700.000 ditolak karena invoice bernilai Rp600.000.
  BEGIN
    INSERT INTO public.pembayaran (id_invoice, tgl_bayar, jumlah, metode)
    VALUES (v_invoice_a, CURRENT_DATE, 700000, 'Transfer Bank');

    RAISE EXCEPTION 'GAGAL: pembayaran di atas nilai invoice berhasil';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM = 'Total pembayaran melebihi nilai invoice' THEN
        RAISE NOTICE 'EXPECTED: pembayaran di atas nilai invoice ditolak';
      ELSE
        RAISE;
      END IF;
  END;

  -- EXPECTED: pembayaran penuh otomatis membuat status invoice menjadi Lunas.
  INSERT INTO public.pembayaran (id_invoice, tgl_bayar, jumlah, metode)
  VALUES (v_invoice_a, CURRENT_DATE, 600000, 'Transfer Bank');

  SELECT status_bayar INTO v_status
  FROM public.invoice
  WHERE id_invoice = v_invoice_a;

  IF v_status <> 'Lunas' THEN
    RAISE EXCEPTION 'GAGAL: status invoice bukan Lunas';
  END IF;
  RAISE NOTICE 'EXPECTED: pembayaran penuh mengubah status invoice menjadi Lunas';

  -- EXPECTED: seed ditolak karena akun A sudah memiliki klien.
  BEGIN
    PERFORM public.muat_data_contoh();

    RAISE EXCEPTION 'GAGAL: seed berhasil pada akun yang sudah memiliki data';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM = 'Data contoh hanya dapat dimuat pada akun yang masih kosong' THEN
        RAISE NOTICE 'EXPECTED: seed ditolak karena akun sudah memiliki klien';
      ELSE
        RAISE;
      END IF;
  END;
END;
$$;

RESET ROLE;
ROLLBACK;
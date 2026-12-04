-- 0002_pengaturan_awal.sql
-- Nilai awal tabel settings. Tidak memuat nama orang: daftar penandatangan dan jabatan sengaja kosong
-- dan diisi saat migrasi data (Tahap 7) atau lewat halaman admin.

INSERT INTO settings (key, value, description) VALUES
  ('schema.version', '1', 'Versi skema database.'),
  ('app.name', 'SISTEM VERIFIKASI DOKUMEN DIGITAL MTs YATABU', 'Nama sistem pada antarmuka.'),
  ('institution.name', 'MTs Yatabu', 'Nama lembaga pada halaman verifikasi.'),
  ('timezone', 'Asia/Jakarta', 'Zona waktu tampilan.'),
  ('upload.max_original_bytes', '10485760', 'Batas ukuran PDF asli dalam byte (10 MB).'),
  ('upload.max_final_bytes', '15728640', 'Batas ukuran PDF final dalam byte (15 MB).'),
  ('qr.size_mm', '30', 'Ukuran sisi QR Code dalam milimeter.'),
  ('qr.margin_mm', '12', 'Jarak QR dari tepi halaman dalam milimeter.'),
  ('qr.default_position', 'KANAN_BAWAH', 'Posisi awal QR pada halaman.'),
  ('qr.error_correction', 'M', 'Level koreksi galat QR: L, M, Q, atau H.'),
  ('qr.logo_percent', '18', 'Lebar logo di tengah QR sebagai persen lebar QR.'),
  ('qr.label', 'YA', 'Tampilkan teks verifikasi dan ID di bawah QR (YA atau TIDAK).'),
  ('document.categories', 'Keputusan;Tugas;Undangan;Kerjasama;Keterangan;Edaran;Peringatan;Panggilan;Izin;Pengajuan;Mutasi;Lulus;Verifikasi UM;LPJ;Pernyataan;Permohonan;Pengantar;MoU;Pemberitahuan;Rekomendasi;Rapor;Certificate', 'Daftar kategori surat, dipisahkan titik koma.'),
  ('document.signatory_names_1', '', 'Pilihan Penandatangan 1, dipisahkan titik koma. Kosong = teks bebas.'),
  ('document.signatory_titles_1', '', 'Pilihan Jabatan Penandatangan 1, dipisahkan titik koma. Kosong = teks bebas.'),
  ('document.signatory_names_2', '', 'Pilihan Penandatangan 2, dipisahkan titik koma. Kosong = teks bebas.'),
  ('document.signatory_titles_2', '', 'Pilihan Jabatan Penandatangan 2, dipisahkan titik koma. Kosong = teks bebas.'),
  ('disclaimer.text', 'Sistem ini digunakan untuk verifikasi metadata dan integritas dokumen. Sistem ini bukan layanan sertifikasi tanda tangan elektronik PSrE. Verifikasi ini tidak dengan sendirinya membuktikan identitas penandatangan atau keabsahan hukum tanda tangan.', 'Keterangan pada halaman verifikasi publik.');

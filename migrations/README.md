# Migrasi database D1

Folder ini berisi berkas SQL yang dijalankan berurutan oleh Wrangler.

| Berkas | Isi |
|---|---|
| `0001_inti.sql` | Tabel `users`, `settings`, `audit_logs` dan indeksnya |
| `0002_pengaturan_awal.sql` | Nilai awal `settings` (tanpa nama orang) |
| `0003_pemicu_inti.sql` | Log audit tambah-saja, pengguna tidak dihapus |
| `0100_dokumen.sql` | Tabel `documents`, `document_versions`, indeks pencarian, indeks parsial |
| `0101_pemicu_dokumen.sql` | Aturan status, versi, dan berkas di tingkat database |
| `0200_peran_pengguna.sql` | Peran pengguna menjadi `SUPER_ADMIN`, `ADMIN`, `OPERATOR`, `VIEWER` (tabel `users` dibuat ulang), versi skema menjadi 2 |

## Aturan penamaan

Format: `NNNN_deskripsi_singkat.sql`. Nomor tidak boleh dipakai ulang dan berkas yang sudah dijalankan tidak boleh diubah. Perubahan baru dibuat sebagai berkas baru.

| Rentang nomor | Pemilik |
|---|---|
| 0001 sampai 0099 | Inti (pengguna, pengaturan, audit) |
| 0100 sampai 0199 | Modul TTE (dokumen) |
| 0200 sampai 0299 | Modul administrasi |
| 0300 sampai 0399 | Modul SDM |
| 0400 sampai 0499 | Modul akademik |

PDF tidak pernah disimpan di D1 (tidak ada kolom `BLOB`). `npm run periksa` memeriksa penomoran dan larangan `BLOB`.

## Menjalankan

Lokal: `npm run d1:migrasi:lokal`. Produksi: `npm run d1:migrasi:produksi`. Panduan lengkap: `docs/DATABASE_R2.md`.

# Migrasi database D1

Folder ini berisi berkas SQL yang dijalankan berurutan oleh Wrangler. Saat ini belum ada migrasi: skema database dibuat pada Tahap 5.

## Aturan penamaan

Format: `NNNN_deskripsi_singkat.sql`, contoh `0001_inti.sql`. Nomor tidak boleh dipakai ulang dan berkas yang sudah dijalankan tidak boleh diubah. Perubahan baru dibuat sebagai berkas baru.

| Rentang nomor | Pemilik |
|---|---|
| 0001 sampai 0099 | Inti (admin, konfigurasi, audit log) |
| 0100 sampai 0199 | Modul TTE |
| 0200 sampai 0299 | Modul administrasi |
| 0300 sampai 0399 | Modul SDM |
| 0400 sampai 0499 | Modul akademik |

## Menjalankan

Lokal: `npm run d1:migrasi:lokal`. Produksi: `npm run d1:migrasi:produksi`. Lihat `docs/DEPLOYMENT.md`.

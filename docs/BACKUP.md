# Backup dan pemulihan

Data sistem ada di tiga tempat. Masing-masing dicadangkan dengan cara berbeda.

| Bagian | Isi | Cara cadangan |
|---|---|---|
| D1 `yatabu-db` | Metadata dokumen, versi, pengguna, pengaturan, **audit log** | Time Travel (otomatis) dan ekspor SQL (berkala) |
| R2 `yatabu-dokumen` | Berkas PDF asli dan final | Salinan terpisah di luar Cloudflare, diverifikasi dengan hash |
| GitHub | Kode dan migrasi | Sudah tersimpan di repo (Private) |

**Aturan penting:** hasil backup berisi data surat madrasah. Simpan di tempat milik pemilik (disk terenkripsi atau penyimpanan pribadi), **jangan** di GitHub. Folder `cadangan/` serta berkas `*.pdf`, `*.csv`, dan `*.xlsx` sudah diabaikan `.gitignore`. Simpan hasil backup di folder `cadangan/` atau, lebih baik, di luar folder repo.

## 1. Database D1

### 1.1 Time Travel (otomatis)

D1 menyimpan riwayat perubahan sehingga database dapat dikembalikan ke menit tertentu. Menurut dokumentasi Cloudflare (dibaca 26-11-2026), retensinya 7 hari pada paket Free dan 30 hari pada paket Paid. Cocok untuk salah ubah atau salah hapus yang baru terjadi.

```
npx wrangler d1 time-travel info yatabu-db
npx wrangler d1 time-travel restore yatabu-db --timestamp=2026-11-26T08:00:00Z
```

Pemulihan menimpa database yang ada. Catat penanda (bookmark) yang ditampilkan agar pemulihan dapat dibatalkan.

### 1.2 Ekspor SQL (berkala, disimpan di luar Cloudflare)

```
mkdir cadangan
npx wrangler d1 export yatabu-db --remote --output=cadangan/yatabu-db-2026-11-26.sql
```

Berkas memuat skema (termasuk trigger) dan seluruh data. Selama proses, database dapat sementara tidak tersedia. Lakukan di luar jam kerja.

### 1.3 Metadata dokumen dan audit log secara khusus

Seluruhnya sudah ada di ekspor penuh. Untuk salinan yang mudah dibaca:

```
npx wrangler d1 execute yatabu-db --remote --json --command "SELECT d.document_id, d.document_number, d.title, d.status, v.version_number, v.status AS version_status, v.verification_code, v.final_sha256 FROM documents d JOIN document_versions v ON v.document_pk = d.id ORDER BY d.document_number, v.version_number" > cadangan/metadata-dokumen.json
npx wrangler d1 export yatabu-db --remote --table audit_logs --output=cadangan/audit-logs.sql
```

Jika opsi `--table` tidak tersedia pada versi Wrangler Anda, cukup andalkan ekspor penuh.

## 2. Dokumen PDF di R2

R2 tidak menyimpan riwayat versi berkas untuk Anda. Berkas yang terhapus atau tertimpa tidak dapat dikembalikan oleh Cloudflare, jadi salinan terpisah wajib ada.

### 2.1 Menyalin ke komputer dengan rclone

1. Dashboard, **R2**, **Manage API tokens**, buat token S3 dengan izin **Object Read only** khusus bucket `yatabu-dokumen`. Simpan Access Key dan Secret hanya di komputer Anda.
2. Pasang rclone, lalu `rclone config`: jenis `s3`, provider `Cloudflare`, endpoint `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`, nama remote `r2`.
3. Salin:

```
rclone copy r2:yatabu-dokumen cadangan/r2 --checksum --progress
```

### 2.2 Memverifikasi salinan terhadap hash di D1

Jalankan perintah pertama di **Command Prompt (cmd)**, bukan Windows PowerShell. Tanda `>` di PowerShell menyimpan berkas sebagai UTF-16, dan skrip verifikasi gagal membaca JSON dengan pesan `Unexpected token '\ufffd'`. Bila terlanjur memakai PowerShell, gunakan `| Out-File -Encoding ascii cadangan/penunjuk-berkas.json` sebagai pengganti `>`.

```
npx wrangler d1 execute yatabu-db --remote --json --command "SELECT original_object_key, original_sha256, final_object_key, final_sha256 FROM document_versions" > cadangan/penunjuk-berkas.json
node scripts/verifikasi-cadangan.mjs --json cadangan/penunjuk-berkas.json --folder cadangan/r2
```

Hasil yang diharapkan: `Diperiksa: N. Cocok: N. Hilang: 0. Berbeda: 0.` Berkas `[HILANG]` atau `[BERBEDA]` harus diselidiki sebelum cadangan dianggap valid.

## 3. Jadwal yang disarankan

| Kapan | Apa |
|---|---|
| Setiap minggu | Ekspor SQL penuh dan salinan R2, lalu verifikasi hash |
| Setelah penerbitan surat dalam jumlah banyak | Ekspor SQL dan salinan R2 |
| Sebelum migrasi skema atau pembersihan audit | Ekspor SQL penuh |
| Setiap bulan | Latihan pemulihan (bagian 5) |

Simpan minimal tiga generasi terakhir, dan satu salinan di tempat berbeda dari komputer utama.

## 4. Pemulihan

| Kejadian | Tindakan |
|---|---|
| Salah ubah atau hapus data D1 yang baru terjadi | Time Travel ke menit sebelum kejadian |
| D1 rusak atau terhapus | Buat database baru, impor ekspor SQL terakhir, perbarui `database_id` di `wrangler.jsonc`, deploy |
| Berkas R2 hilang atau berubah | Unggah ulang dari salinan ke **kunci objek yang sama** (`rclone copy cadangan/r2 r2:yatabu-dokumen`), lalu verifikasi dengan `periksaObjek` atau skrip di atas |
| Akun Cloudflare tidak dapat diakses | Pulihkan akun lebih dulu. Cadangan lokal dan kode di GitHub tetap utuh |

Impor ekspor SQL ke database baru:

```
npx wrangler d1 create yatabu-db-pulih
npx wrangler d1 execute yatabu-db-pulih --remote --file=cadangan/yatabu-db-2026-11-26.sql
```

Catatan: kunci objek di D1 harus sama dengan kunci di R2. Jangan mengganti nama objek saat menyalin.

## 5. Latihan pemulihan (bulanan)

1. Buat database uji: `npx wrangler d1 create yatabu-db-uji`.
2. Impor ekspor terbaru: `npx wrangler d1 execute yatabu-db-uji --remote --file=cadangan/<berkas>.sql`.
3. Bandingkan jumlah baris:
   `npx wrangler d1 execute yatabu-db-uji --remote --command "SELECT (SELECT COUNT(*) FROM documents) AS dokumen, (SELECT COUNT(*) FROM document_versions) AS versi, (SELECT COUNT(*) FROM audit_logs) AS audit"`
   dengan database asli.
4. Hapus database uji dari dashboard (**D1**, pilih database, **Delete**).
5. Catat tanggal dan hasilnya.

## 6. Daftar periksa backup

- [ ] Ekspor SQL terbaru ada dan dapat dibuka.
- [ ] Salinan R2 terbaru ada dan `verifikasi-cadangan` melaporkan semuanya cocok.
- [ ] Cadangan tersimpan di luar GitHub dan di luar Cloudflare.
- [ ] Latihan pemulihan bulan ini sudah dilakukan.
- [ ] Token S3 R2 untuk backup hanya berizin baca dan tidak disimpan di repo.

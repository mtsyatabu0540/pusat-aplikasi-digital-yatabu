# Database D1 dan penyimpanan R2

Dokumen ini menjelaskan rancangan data, cara membuat dan memverifikasi D1 dan R2 di dashboard Cloudflare, dan cara mengujinya. Catatan: **database dan bucket baru dianggap ada setelah Anda membuatnya dan `/api/health` melaporkannya.** Kode tidak pernah mengasumsikannya.

## 1. Model data

| Tabel | Fungsi |
|---|---|
| `users` | Petugas dan admin. Tidak pernah dihapus, hanya dinonaktifkan (`is_active = 0`). |
| `settings` | Pengaturan aplikasi (kategori surat, parameter QR, batas ukuran PDF, disclaimer). |
| `audit_logs` | Catatan tambah-saja atas semua tindakan. Tidak dapat diubah atau dihapus (dijaga trigger). |
| `documents` | Satu surat: nomor surat, metadata terkini, status. |
| `document_versions` | Riwayat versi surat. Tiap versi punya PDF sendiri, QR sendiri, dan status sendiri. |

Relasi (semua dengan foreign key): `documents.created_by`, `document_versions.created_by`, `activated_by`, `revoked_by`, `settings.updated_by`, dan `audit_logs.actor_user_id` merujuk `users.id`. `document_versions.document_pk` merujuk `documents.id`. `documents.current_version_id` merujuk versi ACTIVE yang berlaku. `document_versions.superseded_by_version_id` merujuk versi pengganti.

### Identitas

- Kunci utama setiap baris: UUID v4 acak (tidak berurutan, tidak dapat ditebak).
- `documents.document_id` (contoh `DOK-7KQ2M9XH4B`): ID dokumen untuk admin. Unik.
- `document_versions.verification_code` (contoh `YTB-ABCD-EF23-GH45`): kode verifikasi pada QR. Unik. **Kode ada pada versi, bukan dokumen**, karena tiap revisi menghasilkan PDF dan QR baru, dan QR lama harus tetap dapat diperiksa (sebagai versi yang digantikan).
- Huruf ID memakai alfabet tanpa `I`, `O`, `0`, `1`, dan format dijaga CHECK di database.
- QR lama dari sistem Apps Script: kode `YTB-...` yang sama dimuat sebagai `verification_code` (Tahap 7).

### Status

| | Nilai |
|---|---|
| Versi | `DRAFT`, `ACTIVE`, `REVOKED`, `SUPERSEDED` |
| Dokumen | `DRAFT`, `ACTIVE`, `REVOKED` (`SUPERSEDED` hanya berlaku untuk versi) |

Transisi yang diizinkan (selain itu ditolak oleh database):

```
Versi:    DRAFT --> ACTIVE --> REVOKED
                       \-----> SUPERSEDED
Dokumen:  DRAFT --> ACTIVE --> REVOKED
```

### Pencatatan versi

- Revisi surat = versi baru (`version_number` naik satu) dengan alasan perubahan wajib. Nomor surat tetap sama, sehingga revisi berantai tidak lagi ditolak (temuan R-12 pada sistem lama).
- Paling banyak satu versi `ACTIVE` dan satu versi `DRAFT` per dokumen (indeks unik parsial).
- Saat versi baru terbit, versi `ACTIVE` sebelumnya otomatis menjadi `SUPERSEDED`, dokumen diperbarui, dan audit dicatat dalam **satu transaksi** (`D1 batch`).
- Setelah `ACTIVE`, isi versi (metadata, penunjuk berkas, hash) tidak dapat diubah. Versi `REVOKED` dan `SUPERSEDED` sudah final.
- Hanya dokumen dan versi `DRAFT` yang dapat dihapus. Pembatalan draf versi 1 membebaskan nomor suratnya.

### Indeks pencarian

`document_number_key` (unik), `status` + tanggal, `category` + tanggal, `created_at`, `title` dan `signatory_1_name` (tanpa membedakan huruf), `verification_code` (unik), serta kunci asing. Pencarian memakai nomor, perihal, penandatangan, ID dokumen, atau kode verifikasi.

### Aturan di tingkat database

Aturan dijaga di database (CHECK, UNIQUE, FOREIGN KEY, indeks parsial, trigger), jadi tetap berlaku walau data diubah lewat konsol atau skrip: format ID dan kode, tanggal, ukuran dan hash berkas, pasangan penandatangan, versi `ACTIVE` wajib punya PDF asli dan final, pencabutan wajib beralasan, satu objek R2 tidak boleh dirujuk dua kali, log audit tambah-saja. Pesan trigger diawali `ATURAN:`.

**PDF tidak disimpan di D1.** Tidak ada kolom `BLOB`. D1 hanya menyimpan penunjuk (`*_object_key`), hash SHA-256, dan ukuran.

## 2. Rancangan R2

- Bucket `yatabu-dokumen` **privat**: tanpa akses publik (`r2.dev`) dan tanpa domain kustom. Berkas hanya keluar lewat Worker.
- Kunci objek: `dokumen/<64 karakter heksadesimal acak>` (256 bit). Tidak diturunkan dari ID dokumen, nomor surat, atau kode verifikasi. Berkas yang sama diunggah dua kali mendapat kunci berbeda.
- Kunci objek hanya ada di baris database. Tidak pernah ada di DTO, respons API, header, atau log audit.
- Validasi sebelum menyentuh bucket: jenis (`ASLI` atau `FINAL`), tipe konten `application/pdf`, tidak kosong, batas ukuran (bawaan 10 MB asli dan 15 MB final, dapat diturunkan lewat pengaturan, batas mutlak 50 MB), dan tanda `%PDF-` pada 1024 byte pertama.
- Integritas: SHA-256 dikirim dari klien (atau dihitung Worker bila tidak ada) dan diberikan ke R2 saat menyimpan, sehingga R2 menolak berkas yang tidak cocok. Checksum yang sama dipakai untuk memeriksa berkas tanpa membacanya (gagal tertutup bila checksum tidak ada).
- Urutan aman saat menyimpan: validasi, simpan ke R2, catat di D1. Jika pencatatan gagal, objek baru dihapus lagi. Jika objek lama diganti, objek lama dihapus setelah pencatatan berhasil.
- Objek yatim (ada di R2 tetapi tidak dirujuk database, misalnya karena Worker berhenti di tengah proses) dapat dicari dengan `cariObjekYatim`. Fungsi ini hanya melaporkan, tidak menghapus.

## 3. Konfigurasi Wrangler

Binding sudah ada di `wrangler.jsonc`:

```jsonc
"d1_databases": [{ "binding": "DB", "database_name": "yatabu-db", "database_id": "<ID database Anda>", "migrations_dir": "migrations" }],
"r2_buckets": [{ "binding": "BUCKET", "bucket_name": "yatabu-dokumen" }]
```

`database_id` bukan rahasia, tetapi harus ID database yang benar.

## 4. Panduan dashboard Cloudflare

Nama menu dapat berubah. Cari fitur yang sama bila berbeda.

### 4.1 Memastikan D1 sudah ada

1. Dashboard, **Storage & databases**, **D1 SQL Database**.
2. Database `yatabu-db` harus terdaftar. Jika belum, **Create database**, beri nama `yatabu-db`, lalu salin **Database ID** ke `wrangler.jsonc`.
3. Buka database, tab **Tables**. Selama migrasi belum dijalankan, tabel masih kosong. Ini normal.

### 4.2 Menjalankan migrasi

Pilih **satu** cara dan jangan dicampur.

**Cara A (disarankan, dari komputer):**

```
npx wrangler login
npm run d1:migrasi:produksi
```

Wrangler menampilkan daftar migrasi yang akan dijalankan. Setujui. Wrangler mencatat migrasi yang sudah berjalan, sehingga aman diulang.

**Cara B (tanpa komputer, lewat konsol D1):** buka tab **Console**, lalu tempel isi berkas dari folder `migrations/` **berurutan** dan jalankan satu per satu: `0001_inti.sql`, `0002_pengaturan_awal.sql`, `0003_pemicu_inti.sql`, `0100_dokumen.sql`, `0101_pemicu_dokumen.sql`, `0200_peran_pengguna.sql`. Periksa tab **Tables** setelah tiap berkas. Catatan: saya belum menguji apakah konsol dashboard menerima pernyataan trigger (`CREATE TRIGGER ... BEGIN ... END`). Jika berkas `0003`, `0101`, atau `0200` ditolak di konsol, gunakan Cara A (`0200` memakai `PRAGMA defer_foreign_keys`, yang juga belum saya uji di konsol). Migrasi lewat konsol tidak tercatat oleh Wrangler, sehingga `npm run d1:migrasi:produksi` sesudahnya akan mencoba menjalankan ulang semuanya dan gagal.

### 4.3 Membuat dan mengamankan bucket R2

1. **R2 object storage**, **Create bucket**, nama `yatabu-dokumen`. Lokasi: pilih Asia-Pasifik bila ditawarkan (tidak dapat diubah kemudian).
2. Buka bucket, **Settings**.
3. **Public access**: pastikan alamat publik `r2.dev` dalam keadaan **Disabled**.
4. **Custom Domains**: kosong.
5. **CORS policy**: kosong (akses hanya lewat Worker).
6. Jangan membuat token S3 kecuali untuk backup (lihat `BACKUP.md`), dan simpan token hanya di komputer Anda.

### 4.4 Memeriksa binding Worker

Dashboard, **Workers & Pages**, Worker `digital`, **Settings**, **Bindings**. Harus ada `DB` (D1 `yatabu-db`) dan `BUCKET` (R2 `yatabu-dokumen`). Binding berasal dari `wrangler.jsonc`, jadi muncul setelah deploy berhasil.

### 4.5 Memastikan semuanya benar

Buka `https://digital.mtsyatabu.workers.dev/api/health`. Hasil yang diharapkan:

```
"binding":{"DB":{"status":"terhubung"},"BUCKET":{"status":"terhubung"}},"skema":{"status":"siap","versi":"2"}
```

| Yang terlihat | Artinya |
|---|---|
| `belum_dikonfigurasi` | Binding tidak ada di `wrangler.jsonc` atau belum ter-deploy |
| `galat` (HTTP 503) | Binding ada tetapi tidak merespons: periksa ID database atau nama bucket |
| `skema` = `belum_dimigrasi` | Migrasi belum dijalankan (langkah 4.2) |

## 5. Pengujian

### 5.1 Otomatis (tanpa menyentuh Cloudflare)

| Perintah | Isi |
|---|---|
| `npm test` | Router, validasi, CORS, health, seluruh lapisan data pada SQLite sungguhan, R2 palsu, dan skenario terpadu. Uji yang memakai database butuh Node.js 22.13 atau lebih baru (`node:sqlite`) dan dilewati pada versi lebih lama. |
| `npm run uji:lokal` | Skenario terpadu pada simulasi D1 dan R2 milik Wrangler (penyimpanan lokal `.wrangler/uji`). Butuh `npm install`. |

Cakupan: menambah data, membaca, mengubah, menyimpan dokumen, mengambil dokumen, revisi dan versi, pencabutan, pembatalan draf, pencarian, audit, dan data tidak valid (format, ukuran, tipe, hash, nomor ganda, tanggal, status ilegal, aturan database).

### 5.2 Uji pada D1 dan R2 asli (manual, dari komputer)

Uji ini menyentuh data nyata. Kerjakan setelah migrasi. Semuanya bisa dibatalkan.

D1:

```
npx wrangler d1 execute yatabu-db --remote --command "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
npx wrangler d1 execute yatabu-db --remote --command "SELECT key, value FROM settings WHERE key = 'qr.size_mm'"
npx wrangler d1 execute yatabu-db --remote --command "UPDATE settings SET value = '31' WHERE key = 'qr.size_mm'"
npx wrangler d1 execute yatabu-db --remote --command "UPDATE settings SET value = '30' WHERE key = 'qr.size_mm'"
npx wrangler d1 execute yatabu-db --remote --command "INSERT INTO users (id, email, email_key, display_name, role) VALUES ('x', 'salah', 'salah', 'Uji', 'RAJA')"
```

Hasil: tabel lima (ditambah `d1_migrations`), nilai terbaca, ubah dan pulihkan berhasil, dan perintah terakhir **harus ditolak** (CHECK). Bila perintah terakhir berhasil, ada yang salah dengan skema.

R2 (ganti `uji.pdf` dengan berkas PDF apa saja):

```
npx wrangler r2 object put yatabu-dokumen/uji/uji.pdf --file uji.pdf --content-type application/pdf --remote
npx wrangler r2 object get yatabu-dokumen/uji/uji.pdf --file hasil.pdf --remote
npx wrangler r2 object delete yatabu-dokumen/uji/uji.pdf --remote
```

Hasil: berkas tersimpan, terambil utuh (bandingkan hash `uji.pdf` dan `hasil.pdf`), lalu terhapus. Awalan `uji/` berada di luar `dokumen/`, jadi tidak tercampur dengan berkas surat. Untuk memastikan bucket tidak publik, periksa langkah 4.3 (tidak ada alamat publik yang dapat dicoba).

### 5.3 Yang belum diuji

Uji otomatis memakai SQLite dan R2 palsu. Perilaku D1 dan R2 asli (latensi, batas, pesan galat persis, opsi `sha256` pada `put`) mengikuti dokumentasi Cloudflare dan baru terbukti setelah 5.2. Alur unggah lewat HTTP (rute admin) dibuat di Tahap 4 dan 6.

## 6. Pemeliharaan

- Cari objek yatim secara berkala (lihat `cariObjekYatim` di `src/storage.js`). Tinjau hasilnya sebelum menghapus.
- Log audit tidak dapat dihapus. Untuk pembersihan terencana, hapus trigger `audit_logs_tanpa_hapus` lebih dulu, **setelah backup**, lalu pasang kembali lewat migrasi baru.
- Perubahan skema dibuat sebagai migrasi baru (`0102_...sql`, dst.). Berkas yang sudah dijalankan tidak diubah.

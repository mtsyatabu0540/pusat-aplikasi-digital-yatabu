# Pusat Aplikasi Digital MTs Yatabu

Sistem digital terpadu untuk MTs Yatabu yang dibangun di atas Cloudflare. Tahap pertama adalah memindahkan Sistem Verifikasi Dokumen Digital (QR Code) dari Google Apps Script tanpa kehilangan fitur, data, dan QR yang sudah terbit.

> Sistem verifikasi ini memakai QR Code dan SHA-256 untuk memeriksa metadata dan integritas dokumen. Sistem ini **bukan** tanda tangan elektronik tersertifikasi (PSrE).

## Status

Fondasi proyek (Tahap 3). Kerangka berjalan, tetapi fitur belum diisi:

| Bagian | Status |
|---|---|
| Routing, penanganan galat, validasi request, respons JSON standar, CORS | Selesai |
| `/api/health` dengan pemeriksaan binding D1 (`DB`) dan R2 (`BUCKET`) | Selesai |
| Halaman beranda, login, dashboard dasar, dan verifikasi publik | Selesai (tampilan). Isinya menyusul bertahap |
| Autentikasi dan otorisasi admin (Cloudflare Access + Google, empat peran, backend memeriksa token dan izin) | Kode dan uji otomatis selesai (Tahap 6). Login sungguhan baru terbukti setelah Anda menjalankan panduan uji: `docs/AUTENTIKASI.md` |
| Dashboard pengguna (`/dashboard/pengguna`) | Selesai (Tahap 6) |
| API admin surat, pengguna, pengaturan, dan audit (metadata, tanpa unggah PDF) | Selesai (Tahap 6). Unggah PDF dan stempel QR menyusul |
| Database D1 (5 tabel, indeks, aturan di database) dan penyimpanan R2 (kode, migrasi, uji) | Selesai (Tahap 5). Migrasi dijalankan pemilik: `docs/DATABASE_R2.md` |
| Verifikasi publik | Belum (Tahap 9). Sementara tidak pernah menjawab VALID |

Sistem Apps Script lama tetap berjalan, dan QR yang sudah terbit tetap mengarah ke sana sampai migrasi disetujui.

## Alamat produksi

`https://digital.mtsyatabu.workers.dev` (Worker `digital`, subdomain akun `mtsyatabu`).

## Teknologi

Cloudflare Workers, D1 (metadata), R2 (PDF), Access (login petugas), Wrangler, serta HTML, CSS, dan JavaScript modules. Bahasa antarmuka: Indonesia.

## Struktur

```
pusat-aplikasi-digital-yatabu/
├── public/              Halaman statis (index, login, dashboard, verification) dan assets/
├── src/                 Kode Worker (index, auth, documents, verification, utils)
├── modules/             Modul tambahan: tte, administrasi, sdm, akademik
├── migrations/          Migrasi skema D1
├── tests/               Uji backend, data, dan penyimpanan
├── docs/                Dokumentasi
├── scripts/             Alat bantu pengembangan
├── wrangler.jsonc       Konfigurasi Cloudflare
├── package.json
└── .gitignore
```

## Dokumentasi

- `docs/ARSITEKTUR.md`: alur permintaan, binding, kontrak API, CORS, validasi, cara menambah modul.
- `docs/DATABASE_R2.md`: model data, rancangan R2, panduan dashboard, dan pengujian.
- `docs/BACKUP.md`: backup dan pemulihan D1 dan R2.
- `docs/INSTALASI_LOKAL.md`: menjalankan di komputer sendiri (opsional).
- `docs/DEPLOYMENT.md`: membuat D1 dan R2, menghubungkan GitHub, dan uji hasil deploy.

## Perintah

| Perintah | Fungsi |
|---|---|
| `npm install` | Memasang dependensi (hanya Wrangler) |
| `npm test` | Menjalankan seluruh uji (uji database butuh Node.js 22.13 atau lebih baru) |
| `npm run uji:lokal` | Skenario terpadu D1 dan R2 pada simulasi Wrangler |
| `npm run periksa` | Memeriksa berkas wajib, sintaks, konfigurasi, pola rahasia, dan aturan frontend |
| `npm run dev` | Menjalankan lokal di `http://localhost:8787` |
| `npm run deploy` | Men-deploy ke Cloudflare |

## Keamanan

- Jangan menyimpan password, token, atau rahasia lain di repo ini. Gunakan dashboard Cloudflare atau `.dev.vars` lokal (sudah di `.gitignore`).
- PDF surat, ekspor spreadsheet, dan data madrasah tidak boleh masuk ke GitHub.
- Repo ini harus tetap **Private**.

## Rencana tahap

1 Fondasi GitHub dan Cloudflare, 2 Audit Apps Script lama, 3 Struktur aplikasi, 4 Backend Workers, 5 Database D1 dan R2, 6 Login dan keamanan, 7 Migrasi TTE QR Code, 8 PDF dan QR Code, 9 Verifikasi publik, 10 Pengujian dan deployment, 11 Portal utama, 12 Modul administrasi, SDM, dan akademik.

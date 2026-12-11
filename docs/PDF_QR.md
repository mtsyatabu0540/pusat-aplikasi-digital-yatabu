# PDF dan QR Code: Metode A dan Metode B

Sistem ini adalah mekanisme verifikasi dokumen (QR Code dan SHA-256), bukan tanda tangan elektronik tersertifikasi.

## 1. Dua metode

**Metode A: QR di dalam PDF** (`/dashboard/dokumen-baru`)
1. Admin mengisi data surat, lalu memilih PDF.
2. Admin memilih letak QR: pada halaman PDF (pilih halaman, posisi preset atau seret manual, ukuran 20 sampai 50 mm, label ID opsional) atau halaman verifikasi tambahan di akhir PDF.
3. Langkah "Pratinjau dan periksa" menampilkan hasil sesungguhnya (halaman PDF dengan QR) memakai ID contoh `YTB-0000-0000-0000` yang tidak pernah bisa menjadi ID asli. Penempelan QR memakai kode yang sama persis dengan penerbitan.
4. Saat Terbitkan: draf dibuat (server mengeluarkan ID acak) -> QR ditempel -> PDF final diperiksa dan QR diuji baca -> SHA-256 dihitung dari byte PDF final -> unggah PDF asli dan PDF final ke R2 -> aktifkan -> pemeriksaan akhir.

**Metode B: QR terpisah**
1. Admin memilih PDF, lalu memilih Metode B. PDF tidak diubah (PDF final = PDF asli).
2. Pratinjau menampilkan gambar QR.
3. Setelah terbit, halaman hasil menyediakan: QR PNG (12 piksel per titik), QR SVG (vektor), PDF asli, dan lembar informasi verifikasi (PDF satu halaman berisi data surat, ID, alamat verifikasi, hash, dan QR). Lembar informasi hanya bantuan operator: tidak disimpan di sistem.

## 2. Persyaratan dan penerapannya

| # | Persyaratan | Penerapan |
|---|---|---|
| 1 | QR mengarah ke URL resmi | QR berisi `PUBLIC_BASE_URL` + `/verification?id=<ID>`. Sebelum QR dibuat, formulir memeriksa isinya cocok dengan pola ini; bila tidak, penerbitan dihentikan dan draf dibatalkan. |
| 2 | ID acak sulit ditebak | ID dibuat server dari `crypto.getRandomValues`: 12 karakter dari 32 pilihan (sekitar 60 bit). Endpoint verifikasi dibatasi 120 permintaan per menit per alamat. |
| 3 | QR dapat dipindai kamera ponsel | Hitam di atas putih, zona tenang 4 titik, QR vektor pada PDF. Koreksi galat mengikuti pengaturan (`qr.error_correction`), dan otomatis H bila logo dipasang. Ukuran 20 sampai 50 mm. Satu titik QR dihitung dalam mm: di bawah 0,4 mm diblokir, 0,4 sampai 0,6 mm diberi peringatan. Dengan logo (QR 49 titik) artinya: di bawah sekitar 23 mm diblokir, di bawah sekitar 34 mm diberi peringatan. QR diuji baca dari hasil render PDF (pratinjau dan PDF final) sebelum diunggah. Uji dengan ponsel sungguhan tetap perlu (bagian 5). |
| 4 | QR tanpa informasi sensitif | QR hanya memuat alamat dan ID acak. Nomor surat, perihal, nama tidak pernah masuk ke QR. Label di bawah QR hanya ID. |
| 5, 6 | Posisi dan ukuran dapat diatur | Preset, seret kotak (atau tombol panah), halaman, ukuran 20 sampai 50 mm. |
| 7 | Pratinjau sebelum finalisasi | Langkah 3 menampilkan hasil sebenarnya sebelum draf dibuat di server. |
| 8 | PDF final tidak berubah setelah hash disimpan | Unggah hanya diterima untuk draf. Pemicu database `versi_tanpa_ubah_setelah_terbit` (migrasi 0101) menolak perubahan data versi yang sudah terbit. Hash dihitung dari byte final, diverifikasi R2 saat ditulis, dan dibandingkan lagi saat terbit. |
| 9 | Revisi membuat versi baru | `dokumen.revisi` membuat versi berikutnya sebagai draf; saat terbit, versi lama menjadi Digantikan dan di halaman publik tampil DICABUT dengan pesan "digantikan". |
| 10 | Semua aktivitas tercatat di audit log | Lihat bagian 4. |

### Logo di tengah QR

Logo MTs Yatabu (`public/assets/logo-qr.png`) ditempel di tengah QR pada PDF, SVG, PNG, pratinjau, dan lembar informasi. Aturannya:
- Lebar logo mengikuti pengaturan `qr.logo_percent` (nilai awal 18, dibatasi 10 sampai 25 persen lebar QR).
- QR otomatis memakai koreksi galat H (tertinggi), sehingga QR tampak lebih rapat (49 titik, bukan 37 sampai 45). Karena itu ukuran awal di formulir 35 mm bila logo aktif.
- Kotak logo selaras dengan kisi titik QR (jumlah titik ganjil, tepat di tengah) dan titik di bawah logo tidak digambar, sehingga tidak ada titik yang terpotong separuh. Pada QR 49 titik, kotak logo 9 x 9 titik, sekitar 3,4 persen luas QR.
- Pola pencari tiga sudut dan zona tenang tidak tersentuh.
- Operator dapat menghilangkan centang "Tempel logo" pada langkah PDF dan QR. Bila berkas logo gagal dimuat, pilihan logo dinonaktifkan dan QR dibuat tanpa logo.
- Logo hanya dihitung sebagai bagian dari gambar; isi QR tetap hanya alamat verifikasi.

## 3. Pemeriksaan

| Pemeriksaan | Kapan | Di mana |
|---|---|---|
| PDF valid | Saat PDF dipilih | Header `%PDF-`, ukuran, dan dapat dibuka pdf.js (PDF berkata sandi ditolak) |
| PDF tidak rusak | Pratinjau dan sebelum unggah | PDF hasil dibuka ulang di pdf.js; jumlah halaman harus sesuai (asli, atau asli + 1) |
| QR dapat dibaca | Pratinjau dan sebelum unggah | Halaman QR dirender lalu dibaca jsQR; isi harus sama persis dengan alamat verifikasi |
| Hash sesuai | Sebelum unggah, saat unggah, saat terbit, dan sesudah terbit | Hash dihitung dari PDF final; R2 menolak bila berbeda; jawaban server dibandingkan lagi; server memeriksa ulang checksum R2 dan ukuran saat terbit; halaman verifikasi publik harus melaporkan hash yang sama |
| File final tersimpan | Sesudah terbit | `dokumen.periksa` membaca metadata objek di R2 |
| Status dokumen konsisten | Sesudah terbit dan kapan saja lewat "Periksa konsistensi" | Urutan versi, kode tidak kembar, maksimal satu versi aktif, status dokumen cocok dengan status versi, jawaban publik VALID |

Bila pemeriksaan gagal SEBELUM dokumen terbit, draf dibatalkan otomatis (nomor surat bebas kembali). Bila gagal SESUDAH terbit, dokumen tidak dibatalkan otomatis; layar hasil menampilkan peringatan merah dan meminta operator memeriksa atau mencabut dokumen. Bila jaringan terputus saat menerbitkan, status tidak pasti dan draf TIDAK dibatalkan; operator diminta memeriksa Daftar Dokumen.

## 4. Audit log

Aksi yang tercatat (tabel `audit_logs`, dapat dilihat peran dengan izin audit di detail dokumen, bagian "Riwayat aktivitas"):

`DOCUMENT_CREATED`, `REVISION_CREATED`, `DRAFT_UPDATED`, `FILE_ATTACHED` (unggah PDF asli atau final, memuat ukuran dan hash), `VERSION_ACTIVATED`, `DRAFT_CANCELLED`, `DOCUMENT_REVOKED`, serta dua yang baru: `FILE_DOWNLOADED` (setiap unduhan PDF oleh admin; bila pencatatan gagal, berkas tidak diberikan) dan `INTEGRITY_CHECKED` (hasil Periksa konsistensi; WARNING bila ada yang gagal).

Tidak dicatat: pembuatan pratinjau (hanya di browser, tidak menyentuh server), pengunduhan QR atau lembar informasi (dibuat di browser dari data yang sudah ada), dan permintaan verifikasi publik (anonim dan sangat sering; dilindungi pembatas laju).

## 5. Petunjuk pengujian (setelah deploy)

Siapkan: satu PDF contoh kecil (1 halaman), satu PDF contoh berhalaman banyak dan berorientasi lanskap, satu PDF berkata sandi, satu berkas bukan PDF, dan ponsel dengan kamera biasa. Gunakan dokumen uji dengan nomor jelas (misalnya `UJI/001`) agar mudah dicabut.

1. **Metode A, posisi preset.** Dokumen baru -> isi data -> PDF contoh -> Metode A -> "Tempel pada halaman PDF", kanan bawah, 30 mm -> Lanjut. Periksa pratinjau: QR ada di kanan bawah dan semua pemeriksaan "Lolos". Terbitkan. Semua langkah progres bercentang dan layar hasil bertuliskan "Dokumen berhasil diterbitkan" dengan semua pemeriksaan Lolos.
2. **Pindai dengan ponsel** QR berlogo pada PDF final (di layar komputer dan hasil cetak). Harus membuka halaman verifikasi dengan status VALID. Ulangi dengan hasil cetak berukuran 25 mm, 35 mm, dan 50 mm, serta dengan lebih dari satu ponsel (Android dan iPhone, kamera bawaan). Bila ada yang gagal pada ukuran tertentu, catat ukuran dan ponselnya; solusi sementara: perbesar QR atau hilangkan centang logo.
3. **Hash.** Unduh PDF final dari halaman hasil. Hitung hash (Windows PowerShell: `Get-FileHash .\berkas.pdf -Algorithm SHA256`; Mac/Linux: `shasum -a 256 berkas.pdf`). Harus sama dengan "SHA-256 PDF final" di layar hasil dan di halaman verifikasi publik.
4. **Posisi manual.** Ulangi dengan "Atur manual": seret kotak ke tengah halaman; pratinjau dan PDF final harus menempatkan QR di sana. Uji juga PDF lanskap dan PDF berhalaman banyak (pilih halaman 2).
5. **Halaman tambahan.** Pilih "Buat halaman verifikasi tambahan"; PDF final harus bertambah satu halaman berisi QR dan alamat.
6. **Metode B.** Pilih Metode B. Setelah terbit: unduh QR PNG dan pindai; unduh PDF asli dan pastikan hashnya sama dengan hash di layar hasil; unduh lembar informasi dan pastikan data serta QR-nya benar.
7. **Pemeriksaan gagal.** (0) Hilangkan centang logo dan terbitkan satu dokumen uji: SVG yang diunduh tidak boleh memuat gambar dan QR tetap terbaca. (a) PDF berkata sandi: harus ditolak saat dipilih. (b) Berkas bukan PDF: ditolak. (c) QR berlogo 20 mm: pemeriksaan "ukuran layak cetak" berstatus Gagal dan Terbitkan tidak aktif; QR berlogo 25 mm: berstatus Perhatian dan penerbitan masih boleh. (d) Letakkan QR di atas tabel atau gambar padat: bila tidak terbaca, pratinjau menandai Gagal dan tombol Terbitkan tidak aktif.
8. **Revisi.** Di Daftar Dokumen buka dokumen uji -> Buat revisi -> isi alasan -> terbitkan. Versi 1 harus Digantikan, versi 2 Aktif. Halaman verifikasi ID lama harus menampilkan DICABUT (digantikan); ID baru VALID.
9. **Pencabutan.** Cabut dokumen uji: halaman verifikasi harus DICABUT; tombol revisi dan cabut hilang.
10. **Periksa konsistensi.** Pada detail dokumen klik "Periksa konsistensi": semua Lolos. Cek "Riwayat aktivitas" (butuh izin audit): harus ada `DOCUMENT_CREATED`, `FILE_ATTACHED` (dua kali), `VERSION_ACTIVATED`, `FILE_DOWNLOADED` (setelah Anda mengunduh dari detail), dan `INTEGRITY_CHECKED`.
11. **Kekebalan versi terbit** (opsional, hanya pada dokumen uji). Jalankan: `npx wrangler d1 execute yatabu-db --remote --command "UPDATE document_versions SET final_sha256 = final_sha256 WHERE status = 'ACTIVE'"`. Perintah ini tidak mengubah nilai apa pun bila berhasil; yang diharapkan adalah galat dari pemicu database. Jika perintah berhasil tanpa galat, kabari saya (pemicu tidak bekerja seperti yang diperkirakan).
12. **Pembatalan otomatis.** Matikan jaringan sebentar tepat sebelum klik Terbitkan, atau pakai PDF mendekati batas ukuran, dan pastikan draf tidak tertinggal di Daftar Dokumen (status Draf) setelah galat.

## 6. Yang belum diuji dan keterbatasan

- QR berlogo dibaca dengan OpenCV pada 21 PDF (ukuran 20 sampai 50 mm, halaman diputar, crop, halaman tambahan, lembar informasi), termasuk pada resolusi rendah (setara sekitar 144 dpi), tetapi bukan dengan kamera ponsel dan bukan dengan jsQR asli. Uji ponsel pada hasil cetak tetap wajib.

- Pengujian di lingkungan pengembangan memakai penyisipan QR pdf-lib asli, pembacaan QR dengan OpenCV, dan Chromium dengan server tiruan. `qrcode-generator`, jsQR, dan pdf.js asli, Worker terhadap D1 dan R2 sungguhan, CSP, dan Cloudflare Access belum diuji.
- Kemampuan memindai ditentukan juga oleh kualitas cetak dan kamera. Uji cetak pada printer yang dipakai madrasah.
- Pemeriksaan "QR dapat dibaca" memakai jsQR; ponsel memakai pembaca lain. Uji manual langkah 2 tetap wajib.
- PDF yang sangat besar atau berisi ratusan halaman bisa lambat atau memakan memori di browser.
- Lembar informasi hanya memuat huruf Latin dasar (WinAnsi); karakter lain diganti tanda tanya pada lembar itu saja, tidak pada data yang tersimpan.
- Isi berkas di R2 tidak dibaca ulang tiap permintaan verifikasi; yang dibandingkan adalah checksum SHA-256 yang disimpan R2. Tugas pemeriksaan berkala belum dibuat; sementara itu gunakan "Periksa konsistensi".

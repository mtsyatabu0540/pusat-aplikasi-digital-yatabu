# Modul TTE (verifikasi dokumen dengan QR Code)

Status: belum dikerjakan. Dijadwalkan pada Tahap 7 sampai 10.

API surat dan verifikasi inti berada di `src/documents.js` dan `src/verification.js`. Folder ini disiapkan untuk bagian khusus TTE yang berdiri sendiri, misalnya impor data dari sistem lama dan tugas pemeliharaan.

Catatan: sistem ini memakai QR Code dan SHA-256 untuk memeriksa metadata dan integritas dokumen. Sistem ini bukan tanda tangan elektronik tersertifikasi (PSrE).

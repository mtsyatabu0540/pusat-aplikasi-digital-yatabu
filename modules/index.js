// Daftar modul aplikasi. Menambah modul = tambah satu baris impor dan satu entri di daftarModul.
// File src/index.js dan src/routes.js tidak perlu diubah.
//
// Kontrak modul:
//   {
//     nama: 'tte',
//     rute: [
//       { metode: 'GET',  pola: '/api/tte/contoh',     tangani: async (konteks) => Response },
//       { metode: 'POST', pola: '/api/tte/surat/:id',  tangani: ... },   // :id tersedia di konteks.param.id
//       { metode: 'GET',  pola: '/api/tte/laporan/*',  tangani: ... }    // "/*" = semua di bawahnya
//     ]
//   }
// konteks berisi: { request, env, ctx, ref, url, param }.
// Semua rute modul wajib diawali /api/<nama>/ dan wajib memanggil wajibLogin (src/auth.js)
// kecuali memang sengaja publik. Rute yang bertabrakan membuat Worker gagal dimuat.

export const daftarModul = [];

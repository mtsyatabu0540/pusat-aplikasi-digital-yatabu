// Daftar modul aplikasi. Menambah modul = tambah satu baris impor dan satu entri di daftarModul.
// File src/index.js tidak perlu diubah.
//
// Kontrak modul:
//   {
//     nama: 'tte',
//     rute: [
//       { metode: 'GET', pola: '/api/tte/contoh', tangani: async (request, env, ctx, ref) => Response },
//       { metode: 'POST', pola: '/api/tte/laporan/*', tangani: ... }   // "/*" = semua di bawahnya
//     ]
//   }
// Semua rute modul wajib diawali /api/<nama>/ dan wajib memanggil wajibLogin (src/auth.js)
// kecuali memang sengaja publik.

export const daftarModul = [];

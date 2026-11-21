// Autentikasi dan otorisasi admin.
// Diisi di Tahap 6: validasi token JWT Cloudflare Access, daftar akun di D1, dan peran ADMIN / PETUGAS.
// Sampai saat itu fungsi ini SELALU menolak (gagal tertutup), jadi tidak ada rute admin yang terbuka.

import { belumTersedia } from './errors.js';

/**
 * Wajib dipanggil di awal setiap rute admin. Mengembalikan { email, nama, peran } bila lolos,
 * dan melempar galat bila ditolak. Bentuk hasil sama dengan evaluasiAkses_ di sistem lama.
 */
export async function wajibLogin(konteks) {
  throw belumTersedia('AUTENTIKASI_BELUM_TERSEDIA', 'Autentikasi admin belum dibuat (Tahap 6). Akses admin ditutup.');
}

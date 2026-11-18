// Autentikasi dan otorisasi admin.
// Diisi di Tahap 6: validasi token JWT Cloudflare Access, daftar akun di D1, dan peran ADMIN / PETUGAS.
// Sampai saat itu fungsi ini SELALU menolak (gagal tertutup), jadi tidak ada rute admin yang terbuka.

import { galat } from './utils.js';

/**
 * Hasil: { ok: true, pengguna: { email, nama, peran } } atau { ok: false, respons }.
 * Bentuk ini sama dengan evaluasiAkses_ di sistem lama.
 */
export async function wajibLogin(request, env, ref) {
  return {
    ok: false,
    respons: galat(
      501,
      'AUTENTIKASI_BELUM_TERSEDIA',
      'Autentikasi admin belum dibuat (Tahap 6). Akses admin ditutup.',
      ref
    )
  };
}

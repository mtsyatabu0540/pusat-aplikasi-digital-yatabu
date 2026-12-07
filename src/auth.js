// Autentikasi dan otorisasi admin (Tahap 6).
//
// Alur setiap permintaan admin:
//   1. Alamat yang terlalu sering gagal ditahan sementara (429).
//   2. Pemeriksaan asal permintaan untuk metode yang mengubah data (perlindungan CSRF).
//   3. Token Cloudflare Access dibaca dari header dan diverifikasi (tanda tangan, issuer, audience, masa berlaku).
//   4. Email dari token harus ada di tabel users dan berstatus aktif. Email yang lolos Google dan Access tetapi
//      tidak terdaftar di sini tetap ditolak (daftar email di Access hanyalah lapisan pertama).
//   5. Laju permintaan per pengguna dibatasi, dan login baru dicatat di log audit.
//   6. Izin peran diperiksa di backend untuk setiap aksi (wajibIzin). Menyembunyikan tombol di frontend tidak dihitung.
// Semua langkah gagal tertutup: tanpa token sah dan akun aktif, tidak ada data yang dikembalikan.

import { GalatAplikasi } from './errors.js';
import { NAMA_HEADER_AKSES, bacaKonfigurasi, verifikasiTokenAkses } from './akses.js';
import { daftarOriginDiizinkan } from './cors.js';
import { catatHit, lihatHit, batasi, galatTerlaluBanyak } from './pembatas.js';
import { cariPenggunaByEmail, catatLoginBila } from './data/users.js';
import { catatAudit } from './data/audit.js';
import { izinUntuk, punyaIzin } from './peran.js';

const JENDELA_MS = 60 * 1000;
const BATAS_GAGAL_PER_ALAMAT = 20;
const BATAS_PERMINTAAN_PER_PENGGUNA = 120;
const JEDA_CATAT_PENOLAKAN_MS = 10 * 60 * 1000;
const METODE_AMAN = new Set(['GET', 'HEAD', 'OPTIONS']);

function alamatKlien(request) {
  return request.headers.get('cf-connecting-ip') || 'tidak-diketahui';
}

/**
 * Perlindungan CSRF: permintaan yang mengubah data harus berasal dari halaman kita sendiri (atau origin yang
 * didaftarkan di CORS_ORIGINS). Dilengkapi dengan aturan lain: badan wajib application/json (bacaJson) dan
 * CORS tanpa kredensial, sehingga formulir lintas situs tidak dapat mengirim permintaan yang sah.
 */
export function periksaAsalPermintaan(request, url, env) {
  if (METODE_AMAN.has(request.method.toUpperCase())) { return; }
  const origin = request.headers.get('origin');
  const situs = request.headers.get('sec-fetch-site');
  const tolak = () => new GalatAplikasi(403, 'ORIGIN_DITOLAK', 'Asal permintaan tidak diizinkan.');
  if (origin) {
    if (origin === url.origin || daftarOriginDiizinkan(env).includes(origin)) { return; }
    throw tolak();
  }
  if (situs && situs !== 'same-origin' && situs !== 'none') { throw tolak(); }
}

async function catatTanpaMenghalangi(env, data, ref) {
  try {
    await catatAudit(env, { ...data, ref });
  } catch (e) {
    console.error(`[${ref}] Gagal menulis log audit: ${e && e.message}`);
  }
}

/**
 * Wajib dipanggil di awal setiap rute admin. Mengembalikan { id, email, nama, peran, aktif, loginTerakhir, izin }
 * bila lolos, dan melempar galat bila ditolak. Bila `opsi.izin` diberikan, izin itu diperiksa sekalian.
 */
export async function wajibLogin(konteks, opsi = {}) {
  const { request, env, ref, url } = konteks;
  const alamat = alamatKlien(request);

  const gagal = lihatHit(`gagal:${alamat}`);
  if (gagal && gagal.n >= BATAS_GAGAL_PER_ALAMAT) { throw galatTerlaluBanyak(gagal.habis); }

  periksaAsalPermintaan(request, url, env);

  const token = request.headers.get(NAMA_HEADER_AKSES);
  if (!token) {
    catatHit(`gagal:${alamat}`, JENDELA_MS);
    throw new GalatAplikasi(401, 'AUTENTIKASI_DIPERLUKAN', 'Anda belum masuk. Masuk dengan akun petugas terlebih dahulu.');
  }

  const konf = bacaKonfigurasi(env);
  let klaim;
  try {
    klaim = await verifikasiTokenAkses(token, konf);
  } catch (e) {
    if (e instanceof GalatAplikasi && e.status === 401) {
      catatHit(`gagal:${alamat}`, JENDELA_MS);
      console.warn(`[${ref}] Token Access ditolak: ${e.alasan || 'tidak diketahui'}`);
    }
    throw e;
  }

  const pengguna = await cariPenggunaByEmail(env, klaim.email);
  if (!pengguna || !pengguna.aktif) {
    if (catatHit(`tolak:${klaim.email}`, JEDA_CATAT_PENOLAKAN_MS).n === 1) {
      await catatTanpaMenghalangi(env, {
        pelaku: { id: null, label: klaim.email }, aksi: 'LOGIN_DENIED', tipe: 'USER', hasil: 'DENIED',
        detail: pengguna ? 'akun nonaktif' : 'email tidak terdaftar'
      }, ref);
    }
    throw new GalatAplikasi(403, 'AKUN_TIDAK_TERDAFTAR', 'Akun Anda tidak terdaftar atau tidak aktif. Hubungi Super Admin.');
  }

  batasi(`pengguna:${pengguna.id}`, BATAS_PERMINTAAN_PER_PENGGUNA, JENDELA_MS);

  try {
    await catatLoginBila(env, pengguna, klaim.iat, ref);
  } catch (e) {
    // Gagal mencatat login tidak membuka akses baru dan tidak menutup akses sah. Kegagalan dicatat di log Worker.
    console.error(`[${ref}] Gagal mencatat login: ${e && e.message}`);
  }

  const hasil = {
    id: pengguna.id, email: pengguna.email, nama: pengguna.nama, peran: pengguna.peran,
    aktif: pengguna.aktif, loginTerakhir: pengguna.loginTerakhir, izin: izinUntuk(pengguna.peran)
  };
  if (opsi.izin) { await wajibIzin(hasil, opsi.izin, konteks, opsi.aksi); }
  return hasil;
}

/**
 * Memastikan pengguna memiliki izin. Bila tidak, penolakan dicatat di log audit (paling sering sekali per
 * 10 menit untuk pengguna, izin, dan aksi yang sama) lalu dilempar galat 403.
 */
export async function wajibIzin(pengguna, izin, konteks = {}, aksi = '') {
  if (punyaIzin(pengguna.peran, izin)) { return pengguna; }
  const { env, ref } = konteks;
  if (env && catatHit(`izin:${pengguna.id}:${izin}:${aksi}`, JEDA_CATAT_PENOLAKAN_MS).n === 1) {
    await catatTanpaMenghalangi(env, {
      pelaku: { id: pengguna.id, label: pengguna.email }, aksi: 'ACCESS_DENIED', tipe: 'USER', idEntitas: pengguna.id, hasil: 'DENIED',
      detail: `aksi=${aksi || '-'} izin=${izin} peran=${pengguna.peran}`
    }, ref || null);
  }
  throw new GalatAplikasi(403, 'AKSES_DITOLAK', 'Peran Anda tidak diizinkan melakukan tindakan ini.');
}

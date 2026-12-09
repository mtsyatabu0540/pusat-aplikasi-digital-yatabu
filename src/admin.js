// API admin: POST /api/admin dengan badan { action, payload }.
//
// Urutan wajib untuk setiap permintaan (tidak boleh diubah urutannya):
//   1. wajibLogin: token Access sah, akun terdaftar dan aktif, asal permintaan, laju. Dilakukan SEBELUM badan dibaca.
//   2. Badan dibaca dan bentuk { action, payload } divalidasi.
//   3. Aksi dicari di daftar AKSI. Aksi yang tidak ada ditolak, jadi tidak ada aksi tersembunyi.
//   4. wajibIzin: peran pengguna harus memiliki izin aksi tersebut (diperiksa di backend, bukan di antarmuka).
//   5. Aksi dijalankan lewat lapisan data, yang mencatat audit pada transaksi yang sama dengan perubahannya.
// Daftar AKSI adalah satu-satunya pintu masuk admin. Menambah aksi = menambah satu entri dengan izin yang jelas.

import { GalatAplikasi } from './errors.js';
import { sukses } from './utils.js';
import { bacaJson, validasi } from './validation.js';
import { wajibLogin, wajibIzin } from './auth.js';
import { pelakuDari } from './data/db.js';
import { POLA_ID_DOKUMEN } from './data/ids.js';
import * as Dokumen from './data/documents.js';
import { batalkanDrafDokumen } from './data/berkas.js';
import { konfigurasiPenerbitan, terbitkanDokumen } from './penerbitan.js';
import { buatPengguna, daftarPengguna, ubahPengguna } from './data/users.js';
import { bacaSemuaSetelan, ubahSetelan } from './data/settings.js';
import { catatAudit, daftarAudit } from './data/audit.js';

const URL_KELUAR = '/cdn-cgi/access/logout';
const POLA_ID_PENGGUNA = /^[0-9a-f-]{36}$/;

const SKEMA_PERMINTAAN = {
  action: { tipe: 'string', wajib: true, min: 1, maks: 60, pola: /^[A-Za-z][A-Za-z0-9.]*$/, label: 'Aksi' },
  payload: { tipe: 'objek', label: 'Payload' }
};
const SKEMA_ID_DOKUMEN = { documentId: { tipe: 'string', wajib: true, pola: POLA_ID_DOKUMEN, label: 'ID dokumen' } };
const SKEMA_ID_PENGGUNA = { id: { tipe: 'string', wajib: true, pola: POLA_ID_PENGGUNA, label: 'ID pengguna' } };
const SKEMA_UBAH_SETELAN = {
  kunci: { tipe: 'string', wajib: true, maks: 80, pola: /^[a-z][a-z0-9_.]*$/, label: 'Kunci' },
  nilai: { tipe: 'string', maks: 4000, label: 'Nilai' }
};
const SKEMA_AUDIT = {
  tipe: { tipe: 'enum', nilai: ['USER', 'SETTING', 'DOCUMENT', 'DOCUMENT_VERSION', 'FILE', 'SYSTEM'], label: 'Tipe' },
  idEntitas: { tipe: 'string', maks: 64, label: 'ID entitas' },
  aksi: { tipe: 'string', maks: 60, pola: /^[A-Z_]+$/, label: 'Aksi' },
  halaman: { tipe: 'integer', min: 1, maks: 100000, bawaan: 1, label: 'Halaman' },
  ukuran: { tipe: 'integer', min: 1, maks: 100, bawaan: 25, label: 'Ukuran halaman' }
};

/** Memisahkan documentId dari sisa payload. Sisa payload divalidasi oleh lapisan data (field tak dikenal ditolak). */
function pisahIdDokumen(payload) {
  const { documentId, ...sisa } = payload || {};
  validasi(SKEMA_ID_DOKUMEN, { documentId });
  return [documentId, sisa];
}

function pisahIdPengguna(payload) {
  const { id, ...sisa } = payload || {};
  validasi(SKEMA_ID_PENGGUNA, { id });
  return [id, sisa];
}

export function dtoSesi(p) {
  return { email: p.email, nama: p.nama, peran: p.peran, izin: p.izin, loginTerakhir: p.loginTerakhir };
}

/**
 * Daftar aksi admin. Setiap entri: { izin, jalankan({ env, payload, pengguna, pelaku, ref }) }.
 * Hasil jalankan dikirim sebagai data sukses. Kunci objek R2 tidak pernah ada pada hasil.
 */
export const AKSI = {
  'sesi.saya': { izin: 'sesi.lihat', jalankan: async ({ pengguna }) => dtoSesi(pengguna) },
  'sesi.keluar': {
    izin: 'sesi.lihat',
    jalankan: async ({ env, pengguna, pelaku, ref }) => {
      try {
        await catatAudit(env, { pelaku, aksi: 'LOGOUT', tipe: 'USER', idEntitas: pengguna.id, ref });
      } catch (e) {
        console.error(`[${ref}] Gagal mencatat logout: ${e && e.message}`);
      }
      return { urlKeluar: URL_KELUAR };
    }
  },

  'dokumen.cari': { izin: 'dokumen.lihat', jalankan: ({ env, payload }) => Dokumen.cariDokumen(env, payload) },
  'dokumen.detail': {
    izin: 'dokumen.lihat',
    jalankan: ({ env, payload }) => Dokumen.ambilDokumenDetail(env, validasi(SKEMA_ID_DOKUMEN, payload).documentId)
  },
  'dokumen.konfigurasi': { izin: 'dokumen.lihat', jalankan: ({ env }) => konfigurasiPenerbitan(env) },
  'dokumen.buat': { izin: 'dokumen.buat', jalankan: ({ env, payload, pelaku, ref }) => Dokumen.buatDraf(env, payload, pelaku, ref) },
  'dokumen.ubah': {
    izin: 'dokumen.ubah',
    jalankan: ({ env, payload, pelaku, ref }) => {
      const [id, sisa] = pisahIdDokumen(payload);
      return Dokumen.perbaruiMetadataDraf(env, id, sisa, pelaku, ref);
    }
  },
  'dokumen.terbitkan': {
    izin: 'dokumen.terbitkan',
    jalankan: ({ env, payload, pelaku, ref }) => terbitkanDokumen(env, validasi(SKEMA_ID_DOKUMEN, payload).documentId, pelaku, ref)
  },
  'dokumen.revisi': {
    izin: 'dokumen.revisi',
    jalankan: ({ env, payload, pelaku, ref }) => {
      const [id, sisa] = pisahIdDokumen(payload);
      return Dokumen.buatRevisi(env, id, sisa, pelaku, ref);
    }
  },
  'dokumen.cabut': {
    izin: 'dokumen.cabut',
    jalankan: ({ env, payload, pelaku, ref }) => {
      const [id, sisa] = pisahIdDokumen(payload);
      return Dokumen.cabutDokumen(env, id, sisa, pelaku, ref);
    }
  },
  'dokumen.batalkanDraf': {
    izin: 'dokumen.batalkan',
    jalankan: async ({ env, payload, pelaku, ref }) => {
      const hasil = await batalkanDrafDokumen(env, { documentId: validasi(SKEMA_ID_DOKUMEN, payload).documentId, pelaku, ref });
      return { dibatalkan: hasil.dibatalkan, dokumenDihapus: hasil.dokumenDihapus };
    }
  },

  'pengguna.daftar': { izin: 'pengguna.lihat', jalankan: async ({ env }) => ({ pengguna: await daftarPengguna(env) }) },
  'pengguna.buat': { izin: 'pengguna.kelola', jalankan: ({ env, payload, pelaku, ref }) => buatPengguna(env, payload, pelaku, ref) },
  'pengguna.ubah': {
    izin: 'pengguna.kelola',
    jalankan: ({ env, payload, pelaku, ref }) => {
      const [id, sisa] = pisahIdPengguna(payload);
      return ubahPengguna(env, id, sisa, pelaku, ref);
    }
  },

  'pengaturan.daftar': { izin: 'pengaturan.lihat', jalankan: async ({ env }) => ({ pengaturan: await bacaSemuaSetelan(env) }) },
  'pengaturan.ubah': {
    izin: 'pengaturan.ubah',
    jalankan: ({ env, payload, pelaku, ref }) => {
      const p = validasi(SKEMA_UBAH_SETELAN, payload);
      return ubahSetelan(env, p.kunci, p.nilai ?? '', pelaku, ref);
    }
  },

  'audit.daftar': { izin: 'audit.lihat', jalankan: ({ env, payload }) => daftarAudit(env, validasi(SKEMA_AUDIT, payload)) }
};

export async function tanganiApiAdmin(konteks) {
  const pengguna = await wajibLogin(konteks);
  const permintaan = validasi(SKEMA_PERMINTAAN, await bacaJson(konteks.request));
  const aksi = Object.prototype.hasOwnProperty.call(AKSI, permintaan.action) ? AKSI[permintaan.action] : null;
  if (!aksi) { throw new GalatAplikasi(404, 'AKSI_TIDAK_DIKENAL', `Aksi "${permintaan.action}" tidak dikenal.`); }
  await wajibIzin(pengguna, aksi.izin, konteks, permintaan.action);
  const data = await aksi.jalankan({
    env: konteks.env, payload: permintaan.payload || {}, pengguna, pelaku: pelakuDari(pengguna), ref: konteks.ref
  });
  return sukses(data);
}

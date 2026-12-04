// Pembantu akses D1: pengecekan binding, pemetaan galat database menjadi galat aplikasi yang aman,
// dan pemeriksaan kesiapan skema.

import { GalatAplikasi } from '../errors.js';

export const TABEL_WAJIB = ['users', 'documents', 'document_versions', 'audit_logs', 'settings'];

/** Binding DB tidak pernah dianggap ada. Bila belum dikonfigurasi, hasilnya galat 503 yang jelas. */
export function ambilDb(env) {
  if (!env || !env.DB) {
    throw new GalatAplikasi(503, 'DB_BELUM_DIKONFIGURASI', 'Database D1 belum dikonfigurasi.');
  }
  return env.DB;
}

/** Pelaku tindakan. id harus ID pengguna asli bila tindakan menulis kolom created_by. */
export const PELAKU_SISTEM = Object.freeze({ id: null, label: '(sistem)' });
export const PELAKU_PUBLIK = Object.freeze({ id: null, label: '(pengunjung publik)' });

export function pelakuDari(pengguna) {
  return { id: pengguna.id, label: pengguna.email };
}

export function wajibPelakuNyata(pelaku) {
  if (!pelaku || !pelaku.id) {
    throw new GalatAplikasi(403, 'PELAKU_TIDAK_VALID', 'Tindakan ini memerlukan pengguna terdaftar.');
  }
  return pelaku;
}

const UNIK = {
  'users.email': ['EMAIL_SUDAH_ADA', 'Email sudah terdaftar.'],
  'users.email_key': ['EMAIL_SUDAH_ADA', 'Email sudah terdaftar.'],
  'documents.document_number_key': ['NOMOR_SURAT_SUDAH_ADA', 'Nomor surat sudah terdaftar.'],
  'documents.document_id': ['ID_BENTROK', 'ID dokumen bentrok. Coba lagi.'],
  'document_versions.verification_code': ['KODE_BENTROK', 'Kode verifikasi bentrok. Coba lagi.'],
  'document_versions.original_object_key': ['KUNCI_BERKAS_BENTROK', 'Kunci berkas bentrok. Coba lagi.'],
  'document_versions.final_object_key': ['KUNCI_BERKAS_BENTROK', 'Kunci berkas bentrok. Coba lagi.'],
  'document_versions.document_pk, document_versions.version_number': ['VERSI_BENTROK', 'Nomor versi bentrok. Coba lagi.'],
  'document_versions.document_pk': ['STATUS_VERSI_BENTROK', 'Dokumen ini sudah memiliki versi dengan status yang sama (satu DRAFT dan satu ACTIVE).']
};

const CHECK_NAMA = {
  ck_dok_penandatangan2_berpasangan: 'Penandatangan 2 dan jabatannya harus diisi berpasangan.',
  ck_versi_penandatangan2_berpasangan: 'Penandatangan 2 dan jabatannya harus diisi berpasangan.',
  ck_versi_alasan_revisi: 'Alasan perubahan wajib diisi untuk versi kedua dan seterusnya.',
  ck_versi_kunci_beda: 'Kunci PDF asli dan PDF final tidak boleh sama.',
  ck_versi_asli_lengkap: 'Data PDF asli harus lengkap (kunci, hash, ukuran).',
  ck_versi_final_lengkap: 'Data PDF final harus lengkap (kunci, hash, ukuran).',
  ck_versi_aktif_berkas: 'Versi yang terbit wajib memiliki PDF asli dan PDF final.',
  ck_versi_aktif_waktu: 'Versi yang terbit wajib memiliki waktu dan pelaksana penerbitan.',
  ck_versi_digantikan_lengkap: 'Penggantian versi wajib memuat waktu dan versi pengganti.',
  ck_versi_dicabut_lengkap: 'Pencabutan wajib memuat waktu, pelaksana, dan alasan (10 sampai 500 karakter).'
};

/**
 * Mengubah galat D1/SQLite menjadi GalatAplikasi yang aman. Galat yang tidak dikenal dikembalikan apa adanya,
 * sehingga penangan galat pusat mencatatnya dan hanya memberi kode rujukan kepada pengguna.
 */
export function petakanGalatDb(e) {
  if (e instanceof GalatAplikasi) { return e; }
  const pesan = String((e && e.message) || e);

  const aturan = /ATURAN:\s*([^:\n]+?)\s*(?::\s*SQLITE_\w+.*)?$/m.exec(pesan);
  if (aturan) { return new GalatAplikasi(409, 'ATURAN_DILANGGAR', aturan[1]); }

  const unik = /UNIQUE constraint failed:\s*([^\n]+?)\s*(?::\s*SQLITE_\w+.*)?$/m.exec(pesan);
  if (unik) {
    const kolom = unik[1].replace(/\s+/g, ' ').trim();
    const [kode, teks] = UNIK[kolom] || ['DATA_SUDAH_ADA', 'Data yang sama sudah ada.'];
    return new GalatAplikasi(409, kode, teks);
  }

  const cek = /CHECK constraint failed:\s*([A-Za-z0-9_]+)/.exec(pesan);
  if (cek) {
    return new GalatAplikasi(422, 'DATA_TIDAK_VALID', CHECK_NAMA[cek[1]] || 'Data melanggar aturan database.');
  }
  if (/NOT NULL constraint failed/i.test(pesan)) {
    return new GalatAplikasi(422, 'DATA_TIDAK_LENGKAP', 'Ada data wajib yang belum diisi.');
  }
  if (/FOREIGN KEY constraint failed/i.test(pesan)) {
    return new GalatAplikasi(409, 'REFERENSI_TIDAK_VALID', 'Data merujuk ke data yang tidak ada atau masih dipakai.');
  }
  return e;
}

/** Menjalankan operasi dan memetakan galat database. */
export async function jalankan(operasi) {
  try {
    return await operasi();
  } catch (e) {
    throw petakanGalatDb(e);
  }
}

/** Menjalankan beberapa pernyataan sebagai satu transaksi (D1 batch: semua berhasil atau semua dibatalkan). */
export async function jalankanBatch(db, pernyataan) {
  return jalankan(() => db.batch(pernyataan));
}

/** Apakah seluruh tabel wajib sudah ada? Mengembalikan { status: 'siap' | 'belum_dimigrasi', versi? }. */
export async function periksaSkema(db) {
  const placeholder = TABEL_WAJIB.map(() => '?').join(', ');
  const hasil = await db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (${placeholder})`)
    .bind(...TABEL_WAJIB)
    .all();
  const ada = new Set((hasil.results || []).map((b) => b.name));
  if (TABEL_WAJIB.some((t) => !ada.has(t))) { return { status: 'belum_dimigrasi' }; }
  const versi = await db.prepare("SELECT value FROM settings WHERE key = 'schema.version'").first();
  return { status: 'siap', versi: versi ? versi.value : null };
}

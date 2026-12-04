// Layanan berkas dokumen: menggabungkan D1 (penunjuk dan metadata) dan R2 (isi PDF).
// Urutan aman: validasi, simpan ke R2, catat di D1. Bila pencatatan gagal, objek baru dihapus lagi.

import { galatInput, GalatAplikasi } from '../errors.js';
import { bacaSetelan } from './settings.js';
import { ambilDokumenDetail, ambilDrafMentah, ambilVersiMentah, batalkanDraf, lampirkanBerkas } from './documents.js';
import { BATAS_BAWAAN, BATAS_MUTLAK_BYTE, ambilObjek, hapusObjek, simpanObjek } from '../storage.js';

async function batasUkuran(env, jenis) {
  const kunci = jenis === 'ASLI' ? 'upload.max_original_bytes' : 'upload.max_final_bytes';
  const n = Number(await bacaSetelan(env, kunci, ''));
  const nilai = Number.isInteger(n) && n > 0 ? n : BATAS_BAWAAN[jenis];
  return Math.min(nilai, BATAS_MUTLAK_BYTE);
}

/** Menyimpan PDF asli atau final pada versi DRAFT. Mengembalikan detail dokumen (tanpa kunci objek). */
export async function simpanBerkasDokumen(env, { documentId, jenis, data, tipeKonten, sha256, pelaku, ref }) {
  if (jenis !== 'ASLI' && jenis !== 'FINAL') {
    throw galatInput('Jenis berkas tidak valid.', [{ field: 'jenis', pesan: 'Gunakan ASLI atau FINAL.' }]);
  }
  await ambilDrafMentah(env, documentId);
  const meta = await simpanObjek(env, { jenis, data, tipeKonten, sha256, batasByte: await batasUkuran(env, jenis) });
  let kunciLama = null;
  try {
    ({ kunciLama } = await lampirkanBerkas(env, documentId, jenis, meta, pelaku, ref));
  } catch (e) {
    await hapusObjek(env, meta.kunci).catch(() => {});
    throw e;
  }
  if (kunciLama) { await hapusObjek(env, kunciLama).catch(() => {}); }
  return ambilDokumenDetail(env, documentId);
}

/** Mengambil PDF (untuk admin). Tanpa nomor versi: versi terbit terbaru. Mengembalikan Response. */
export async function ambilBerkasDokumen(env, { documentId, versi, jenis = 'FINAL', lampiran = false }) {
  if (jenis !== 'ASLI' && jenis !== 'FINAL') {
    throw galatInput('Jenis berkas tidak valid.', [{ field: 'jenis', pesan: 'Gunakan ASLI atau FINAL.' }]);
  }
  const { dokumen: d, versi: v } = await ambilVersiMentah(env, documentId, versi);
  const kunci = jenis === 'ASLI' ? v.original_object_key : v.final_object_key;
  if (!kunci) { throw new GalatAplikasi(404, 'BERKAS_TIDAK_DITEMUKAN', 'Berkas belum tersedia.'); }
  return ambilObjek(env, kunci, { namaBerkas: `${d.document_number}-v${v.version_number}-${jenis.toLowerCase()}`, lampiran });
}

/** Membatalkan draf: data dihapus dari D1, lalu objeknya dihapus dari R2. */
export async function batalkanDrafDokumen(env, { documentId, pelaku, ref }) {
  const hasil = await batalkanDraf(env, documentId, pelaku, ref);
  for (const kunci of hasil.kunciDihapus) { await hapusObjek(env, kunci).catch(() => {}); }
  return { dibatalkan: true, dokumenDihapus: hasil.dokumenDihapus };
}

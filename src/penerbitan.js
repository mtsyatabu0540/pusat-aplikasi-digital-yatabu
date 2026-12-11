// Penerbitan dokumen (Tahap 7): unggah dan unduh PDF lewat HTTP biner, konfigurasi untuk formulir, dan penerbitan
// yang memeriksa dulu berkas di R2. PDF final (dengan QR di dalamnya, bila dipilih) dibuat di BROWSER, lalu hash
// SHA-256 dihitung dari byte PDF final itu dan dikirim bersama berkasnya; R2 menolak berkas yang hash-nya tidak cocok.
// Worker tidak membuat PDF: paket Free Workers hanya punya jatah CPU sekitar 10 ms per permintaan.

import { GalatAplikasi, galatInput } from './errors.js';
import { sukses, sekarangIso } from './utils.js';
import { bacaQuery } from './validation.js';
import { wajibLogin } from './auth.js';
import { ambilDb, pelakuDari } from './data/db.js';
import { POLA_ID_DOKUMEN } from './data/ids.js';
import { ambilDrafMentah, aktifkanVersi } from './data/documents.js';
import { simpanBerkasDokumen, ambilBerkasDokumen } from './data/berkas.js';
import { bacaSemuaSetelan, bacaSetelan, daftarPilihan } from './data/settings.js';
import { bacaObjekR2 } from './data/integritas.js';
import { nilaiKonsistensi } from './data/konsistensi.js';
import { catatAudit } from './data/audit.js';
import { BATAS_BAWAAN, BATAS_MUTLAK_BYTE } from './storage.js';

const POLA_SHA256 = /^[0-9a-f]{64}$/;
const JENIS_BERKAS = ['ASLI', 'FINAL'];

function batasDari(nilaiTeks, jenis) {
  const n = Number(nilaiTeks);
  const nilai = Number.isInteger(n) && n > 0 ? n : BATAS_BAWAAN[jenis];
  return Math.min(nilai, BATAS_MUTLAK_BYTE);
}
const KUNCI_BATAS = { ASLI: 'upload.max_original_bytes', FINAL: 'upload.max_final_bytes' };

/** Membaca badan biner dengan batas ukuran (memutus aliran begitu melewati batas). */
async function bacaBiner(request, maksByte) {
  const deklarasi = Number(request.headers.get('content-length'));
  const terlaluBesar = () => new GalatAplikasi(413, 'BERKAS_TERLALU_BESAR', `Ukuran berkas melebihi batas ${Math.round(maksByte / 1048576 * 10) / 10} MB.`);
  if (Number.isFinite(deklarasi) && deklarasi > maksByte) { throw terlaluBesar(); }
  if (!request.body) { throw new GalatAplikasi(422, 'BERKAS_KOSONG', 'Berkas kosong.'); }
  const pembaca = request.body.getReader();
  const potongan = [];
  let total = 0;
  for (;;) {
    const { done, value } = await pembaca.read();
    if (done) { break; }
    total += value.byteLength;
    if (total > maksByte) { await pembaca.cancel(); throw terlaluBesar(); }
    potongan.push(value);
  }
  const gabungan = new Uint8Array(total);
  let posisi = 0;
  for (const p of potongan) { gabungan.set(p, posisi); posisi += p.byteLength; }
  return gabungan;
}

function bacaParam(param) {
  const documentId = String(param.documentId || '');
  const jenis = String(param.jenis || '').toUpperCase();
  if (!POLA_ID_DOKUMEN.test(documentId)) { throw new GalatAplikasi(404, 'DOKUMEN_TIDAK_DITEMUKAN', 'Dokumen tidak ditemukan.'); }
  if (!JENIS_BERKAS.includes(jenis)) { throw new GalatAplikasi(404, 'JENIS_BERKAS_TIDAK_VALID', 'Jenis berkas harus ASLI atau FINAL.'); }
  return { documentId, jenis };
}

/** POST /api/admin/dokumen/:documentId/berkas/:jenis  (badan: byte PDF; header: content-type application/pdf, x-sha256). */
export async function tanganiUnggahBerkas(konteks) {
  const { request, env, ref, param } = konteks;
  const pengguna = await wajibLogin(konteks, { izin: 'dokumen.ubah', aksi: 'dokumen.unggahBerkas' });
  const { documentId, jenis } = bacaParam(param);
  await ambilDrafMentah(env, documentId); // 404 bila dokumen tidak ada, 409 bila tidak ada draf; sebelum badan dibaca

  const tipe = request.headers.get('content-type') || '';
  if (!tipe.toLowerCase().startsWith('application/pdf')) {
    throw new GalatAplikasi(415, 'JENIS_BERKAS_TIDAK_DIDUKUNG', 'Hanya berkas PDF (application/pdf) yang diterima.');
  }
  const sha256 = (request.headers.get('x-sha256') || '').trim().toLowerCase();
  if (!POLA_SHA256.test(sha256)) {
    throw galatInput('SHA-256 berkas wajib dikirim.', [{ field: 'x-sha256', pesan: 'Kirim 64 karakter heksadesimal yang dihitung dari byte PDF yang diunggah.' }]);
  }
  const maks = batasDari(await bacaSetelan(env, KUNCI_BATAS[jenis], ''), jenis);
  const data = await bacaBiner(request, maks);
  const detail = await simpanBerkasDokumen(env, { documentId, jenis, data, tipeKonten: tipe, sha256, pelaku: pelakuDari(pengguna), ref });
  return sukses(detail);
}

/** GET /api/admin/dokumen/:documentId/berkas/:jenis?versi=N&unduh=true. Setiap pengambilan PDF oleh admin tercatat di audit log. */
export async function tanganiUnduhBerkas(konteks) {
  const { env, url, param, ref } = konteks;
  const pengguna = await wajibLogin(konteks, { izin: 'dokumen.lihat', aksi: 'dokumen.unduhBerkas' });
  const { documentId, jenis } = bacaParam(param);
  const q = bacaQuery(url, {
    versi: { tipe: 'integer', min: 1, maks: 10000, label: 'Versi' },
    unduh: { tipe: 'boolean', bawaan: false, label: 'Unduh' }
  });
  const respons = await ambilBerkasDokumen(env, { documentId, versi: q.versi, jenis, lampiran: q.unduh });
  // Dicatat sesudah berkas dipastikan ada. Bila pencatatan gagal, berkas tidak diberikan (tidak ada akses tanpa jejak).
  await catatAudit(env, { pelaku: pelakuDari(pengguna), aksi: 'FILE_DOWNLOADED', tipe: 'FILE', idEntitas: documentId, detail: `jenis=${jenis} versi=${q.versi || 'terkini'} unduh=${q.unduh ? 'ya' : 'tidak'}`, ref });
  return respons;
}

/** Alamat dasar yang tertanam di QR. Dari variabel PUBLIC_BASE_URL (harus https, tanpa path); kosong bila belum diatur. */
export function urlDasarPublik(env) {
  try {
    const u = new URL(String((env && env.PUBLIC_BASE_URL) || ''));
    if (u.protocol === 'https:' && u.pathname === '/' && !u.search && !u.hash && !u.username && !u.password) { return u.origin; }
  } catch (e) { /* abaikan: dianggap belum diatur */ }
  return '';
}

/** Konfigurasi untuk formulir penerbitan (aksi dokumen.konfigurasi). */
export async function konfigurasiPenerbitan(env) {
  const s = await bacaSemuaSetelan(env);
  const angka = (kunci, bawaan) => { const n = Number(s[kunci]); return Number.isInteger(n) ? n : bawaan; };
  return {
    urlDasar: urlDasarPublik(env),
    jalurVerifikasi: '/verification?id=',
    batas: { asliByte: batasDari(s[KUNCI_BATAS.ASLI], 'ASLI'), finalByte: batasDari(s[KUNCI_BATAS.FINAL], 'FINAL') },
    qr: {
      ukuranMm: angka('qr.size_mm', 30),
      marginMm: angka('qr.margin_mm', 12),
      koreksi: ['L', 'M', 'Q', 'H'].includes(s['qr.error_correction']) ? s['qr.error_correction'] : 'Q',
      label: s['qr.label'] !== 'TIDAK',
      logoPersen: Math.min(25, Math.max(10, angka('qr.logo_percent', 18))),
      posisi: s['qr.default_position'] || 'KANAN_BAWAH'
    },
    pilihan: {
      kategori: daftarPilihan(s['document.categories']),
      namaPenandatangan1: daftarPilihan(s['document.signatory_names_1']),
      jabatanPenandatangan1: daftarPilihan(s['document.signatory_titles_1']),
      namaPenandatangan2: daftarPilihan(s['document.signatory_names_2']),
      jabatanPenandatangan2: daftarPilihan(s['document.signatory_titles_2'])
    }
  };
}

/**
 * Menerbitkan draf. Sebelum diaktifkan, kedua berkas diperiksa di R2: harus ada dan checksum SHA-256 yang disimpan R2
 * harus sama dengan hash yang tercatat di database (hash final dihitung dari PDF final yang sudah memuat QR).
 */
export async function terbitkanDokumen(env, documentId, pelaku, ref) {
  const { versi } = await ambilDrafMentah(env, documentId);
  const pasangan = [['asli', versi.original_object_key, versi.original_sha256, versi.original_size_bytes], ['final', versi.final_object_key, versi.final_sha256, versi.final_size_bytes]];
  for (const [nama, kunci, sha, ukuran] of pasangan) {
    if (!kunci || !sha) { throw new GalatAplikasi(409, 'BERKAS_BELUM_LENGKAP', 'PDF asli dan PDF final harus tersimpan sebelum diterbitkan.'); }
    const objek = await bacaObjekR2(env, kunci);
    if (!objek.ada || objek.sha256 !== String(sha).toLowerCase() || Number(objek.ukuran) !== Number(ukuran)) {
      throw new GalatAplikasi(409, 'BERKAS_TIDAK_SESUAI', `PDF ${nama} di penyimpanan tidak cocok dengan catatan hash atau ukuran. Unggah ulang sebelum menerbitkan.`);
    }
  }
  return aktifkanVersi(env, documentId, pelaku, ref);
}

/**
 * Memeriksa konsistensi satu dokumen: urutan versi, status dokumen terhadap status versi, keberadaan PDF di R2, kecocokan
 * hash dan ukuran, serta jawaban verifikasi publik untuk versi aktif. Hasilnya dicatat di audit log (INTEGRITY_CHECKED).
 */
export async function periksaDokumen(env, documentId, pelaku, ref) {
  const db = ambilDb(env);
  const dokumen = await db.prepare('SELECT * FROM documents WHERE document_id = ?').bind(documentId).first();
  if (!dokumen) { throw new GalatAplikasi(404, 'DOKUMEN_TIDAK_DITEMUKAN', 'Dokumen tidak ditemukan.'); }
  const versi = (await db.prepare('SELECT * FROM document_versions WHERE document_pk = ? ORDER BY version_number').bind(dokumen.id).all()).results;
  const objek = new Map();
  for (const v of versi) {
    for (const kunci of [v.original_object_key, v.final_object_key]) {
      if (kunci && !objek.has(kunci)) { objek.set(kunci, await bacaObjekR2(env, kunci)); }
    }
  }
  const hasil = nilaiKonsistensi(dokumen, versi, objek);
  const gagal = hasil.pemeriksaan.filter((x) => !x.ok).map((x) => x.kode);
  await catatAudit(env, {
    pelaku, aksi: 'INTEGRITY_CHECKED', tipe: 'DOCUMENT', idEntitas: documentId,
    hasil: hasil.ok ? 'SUCCESS' : 'WARNING', detail: hasil.ok ? `semua ${hasil.pemeriksaan.length} pemeriksaan lolos` : `gagal: ${gagal.join(', ')}`, ref
  });
  return { documentId, waktu: sekarangIso(), ok: hasil.ok, pemeriksaan: hasil.pemeriksaan };
}

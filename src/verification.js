// Verifikasi publik (Tahap 7): GET /api/public/verify?id=... dan GET /api/public/pdf?id=...
// Gagal tertutup: VALID hanya bila versi AKTIF, berkas PDF final ada di R2, dan checksum SHA-256 serta ukurannya
// sama dengan yang tercatat saat penerbitan (aturan ada di data/status-publik.js).
// Isi berkas tidak dibaca ulang pada setiap permintaan (hemat CPU). R2 sudah memverifikasi SHA-256 saat berkas ditulis,
// dan di sini checksum yang disimpan R2 dibandingkan dengan hash di database.
// Respons publik hanya memuat field whitelist: tanpa kunci objek R2, email petugas, atau alasan pencabutan.

import { jsonResponse, sekarangIso } from './utils.js';
import { bacaQuery } from './validation.js';
import { batasi } from './pembatas.js';
import { GalatAplikasi } from './errors.js';
import { cariByKodeVerifikasi } from './data/documents.js';
import { POLA_KODE_VERIFIKASI } from './data/ids.js';
import { bacaObjekR2 } from './data/integritas.js';
import { tentukanStatusPublik } from './data/status-publik.js';
import { ambilObjek } from './storage.js';

const SKEMA_VERIFIKASI = { id: { tipe: 'string', wajib: true, maks: 40, label: 'ID verifikasi' } };
const SKEMA_PDF = {
  id: { tipe: 'string', wajib: true, maks: 40, label: 'ID verifikasi' },
  unduh: { tipe: 'boolean', bawaan: false, label: 'Unduh' }
};
const JENDELA_MS = 60 * 1000;

function alamatKlien(request) {
  return request.headers.get('cf-connecting-ip') || 'tidak-diketahui';
}

/** Mencari versi menurut kode lalu memutuskan statusnya. Hanya versi AKTIF yang membaca metadata R2. */
async function periksaKode(env, kode) {
  if (!POLA_KODE_VERIFIKASI.test(kode)) { return { keputusan: tentukanStatusPublik(null, null), baris: null }; }
  const baris = await cariByKodeVerifikasi(env, kode);
  if (!baris) { return { keputusan: tentukanStatusPublik(null, null), baris: null }; }
  const { versi } = baris;
  const objek = versi.status === 'ACTIVE' && versi.final_object_key ? await bacaObjekR2(env, versi.final_object_key) : null;
  return { keputusan: tentukanStatusPublik(versi, objek), baris };
}

/** Whitelist field untuk halaman publik. documentId pada respons publik adalah kode verifikasi (ID yang ada di QR). */
function dtoPublik(kode, { versi, dokumen }) {
  const akhir = versi.revoked_at || versi.superseded_at || '';
  return {
    documentId: kode,
    nomorSurat: dokumen.document_number,
    perihal: versi.title,
    tanggalSurat: versi.document_date,
    namaPenandatangan: versi.signatory_1_name,
    jabatanPenandatangan: versi.signatory_1_title,
    namaPenandatangan2: versi.signatory_2_name || '',
    jabatanPenandatangan2: versi.signatory_2_title || '',
    tanggalPencatatan: versi.activated_at || '',
    versiDokumen: versi.version_number,
    tanggalPencabutan: akhir ? akhir.slice(0, 10) : ''
  };
}

function bentukJawaban(kode, keputusan, baris, ref) {
  const tampilkan = baris && ['VALID', 'DICABUT', 'INTEGRITAS_TIDAK_SESUAI'].includes(keputusan.status);
  return {
    status: keputusan.status,
    kode: keputusan.kode,
    pesan: keputusan.pesan,
    dokumen: tampilkan ? dtoPublik(kode, baris) : null,
    integritas: keputusan.integritas,
    tautanPdf: keputusan.tautanPdfBoleh ? `/api/public/pdf?id=${encodeURIComponent(kode)}` : '',
    peringatan: '',
    waktuPeriksa: sekarangIso(),
    ref
  };
}

export async function tanganiVerifikasiPublik(konteks) {
  const { env, url, request, ref } = konteks;
  const q = bacaQuery(url, SKEMA_VERIFIKASI);
  batasi(`verif:${alamatKlien(request)}`, 120, JENDELA_MS);
  const kode = q.id.toUpperCase();
  try {
    const { keputusan, baris } = await periksaKode(env, kode);
    return jsonResponse(bentukJawaban(kode, keputusan, baris, ref));
  } catch (e) {
    console.error(`[${ref}] Verifikasi publik gagal: ${e && e.message}`);
    const cadangan = {
      status: 'TIDAK_DAPAT_DIVERIFIKASI', kode: 'GALAT_SISTEM',
      pesan: 'Dokumen tidak dapat diverifikasi saat ini. Ini tidak berarti dokumen asli maupun palsu. Coba lagi nanti atau hubungi madrasah.',
      dokumen: null, integritas: { diperiksa: false, cocok: null, algoritma: 'SHA-256', hashTercatat: '', hashTerhitung: '' },
      tautanPdf: '', peringatan: '', waktuPeriksa: sekarangIso(), ref
    };
    return jsonResponse(cadangan, 503);
  }
}

/** PDF final untuk publik: hanya bila verifikasi menjawab VALID (versi aktif dan berkas utuh). */
export async function tanganiPdfPublik(konteks) {
  const { env, url, request } = konteks;
  const q = bacaQuery(url, SKEMA_PDF);
  batasi(`pdf:${alamatKlien(request)}`, 30, JENDELA_MS);
  const kode = q.id.toUpperCase();
  const { keputusan, baris } = await periksaKode(env, kode);
  if (keputusan.status !== 'VALID') {
    throw new GalatAplikasi(404, 'BERKAS_TIDAK_TERSEDIA', 'Berkas PDF tidak tersedia untuk ID ini.');
  }
  return ambilObjek(env, baris.versi.final_object_key, {
    namaBerkas: `${baris.dokumen.document_number}-v${baris.versi.version_number}`,
    lampiran: q.unduh
  });
}

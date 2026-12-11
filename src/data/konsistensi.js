// Pemeriksaan konsistensi dokumen. Fungsi murni: menerima baris database dan hasil pembacaan R2, tanpa akses jaringan.
// Dipakai oleh periksaDokumen (src/penerbitan.js) dan diuji di tests/konsistensi.test.js.

import { POLA_KODE_VERIFIKASI } from './ids.js';
import { tentukanStatusPublik } from './status-publik.js';

const POLA_SHA256 = /^[0-9a-f]{64}$/;

function ringkasBerkas(v, jenis) {
  return jenis === 'ASLI'
    ? { kunci: v.original_object_key, sha: v.original_sha256, ukuran: v.original_size_bytes }
    : { kunci: v.final_object_key, sha: v.final_sha256, ukuran: v.final_size_bytes };
}

/**
 * @param dokumen baris tabel documents
 * @param versi array baris document_versions milik dokumen itu
 * @param objek Map kunci R2 -> { ada, ukuran, sha256 }
 */
export function nilaiKonsistensi(dokumen, versi, objek) {
  const hasil = [];
  const tambah = (kode, label, ok, catatan = '') => hasil.push({ kode, label, ok: Boolean(ok), catatan });
  const urut = [...versi].sort((a, b) => a.version_number - b.version_number);
  const aktif = urut.filter((v) => v.status === 'ACTIVE');
  const draf = urut.filter((v) => v.status === 'DRAFT');
  const terkini = urut.find((v) => v.id === dokumen.current_version_id) || null;

  const nomorOk = urut.length > 0 && urut.every((v, i) => v.version_number === i + 1);
  tambah('NOMOR_VERSI', 'Nomor versi berurutan tanpa celah', nomorOk, nomorOk ? '' : `Nomor versi: ${urut.map((v) => v.version_number).join(', ') || 'tidak ada'}`);

  const kode = urut.map((v) => v.verification_code);
  const kodeOk = kode.every((k) => POLA_KODE_VERIFIKASI.test(String(k))) && new Set(kode).size === kode.length;
  tambah('KODE_VERIFIKASI', 'Kode verifikasi berformat sah dan tidak kembar', kodeOk, kodeOk ? '' : 'Ada kode yang tidak sah atau kembar.');

  tambah('SATU_AKTIF', 'Paling banyak satu versi aktif', aktif.length <= 1, aktif.length > 1 ? `${aktif.length} versi aktif.` : '');
  tambah('SATU_DRAF', 'Paling banyak satu versi draf', draf.length <= 1, draf.length > 1 ? `${draf.length} versi draf.` : '');

  let statusOk = false;
  let catatanStatus = '';
  if (dokumen.status === 'DRAFT') {
    statusOk = urut.length === 1 && urut[0].status === 'DRAFT' && !dokumen.current_version_id;
    catatanStatus = statusOk ? '' : 'Dokumen berstatus Draf, tetapi versinya tidak sesuai.';
  } else if (dokumen.status === 'ACTIVE') {
    statusOk = aktif.length === 1 && Boolean(terkini) && terkini.id === aktif[0].id;
    catatanStatus = statusOk ? '' : 'Dokumen Aktif harus punya tepat satu versi aktif dan menjadi versi terkini.';
  } else if (dokumen.status === 'REVOKED') {
    statusOk = aktif.length === 0 && draf.length === 0 && Boolean(terkini) && terkini.status === 'REVOKED';
    catatanStatus = statusOk ? '' : 'Dokumen Dicabut harus berversi terkini Dicabut tanpa versi aktif atau draf.';
  } else { catatanStatus = `Status dokumen tidak dikenal: ${dokumen.status}.`; }
  tambah('STATUS_KONSISTEN', 'Status dokumen sesuai dengan status versinya', statusOk, catatanStatus);

  const lengkapGagal = [];
  const berkasGagal = [];
  for (const v of urut) {
    for (const jenis of ['ASLI', 'FINAL']) {
      const b = ringkasBerkas(v, jenis);
      const nama = `versi ${v.version_number} ${jenis === 'ASLI' ? 'PDF asli' : 'PDF final'}`;
      const adaCatatan = Boolean(b.kunci) || Boolean(b.sha) || (b.ukuran !== null && b.ukuran !== undefined);
      if (v.status !== 'DRAFT' && !(b.kunci && POLA_SHA256.test(String(b.sha || '')) && b.ukuran > 0)) { lengkapGagal.push(`${nama}: catatan berkas tidak lengkap`); continue; }
      if (!adaCatatan) { continue; }
      const o = objek.get(b.kunci);
      if (!o || !o.ada) { berkasGagal.push(`${nama}: berkas tidak ada di penyimpanan`); continue; }
      if (!o.sha256) { berkasGagal.push(`${nama}: checksum tidak tersimpan`); continue; }
      if (o.sha256 !== String(b.sha).toLowerCase()) { berkasGagal.push(`${nama}: hash berbeda dari catatan`); continue; }
      if (Number(o.ukuran) !== Number(b.ukuran)) { berkasGagal.push(`${nama}: ukuran berbeda dari catatan`); }
    }
  }
  tambah('BERKAS_LENGKAP', 'Semua versi terbit memiliki catatan PDF asli dan PDF final', lengkapGagal.length === 0, lengkapGagal.join('; '));
  tambah('BERKAS_TERSIMPAN', 'PDF tersimpan di penyimpanan dan hash serta ukurannya cocok', berkasGagal.length === 0, berkasGagal.join('; '));

  if (aktif.length === 1) {
    const v = aktif[0];
    const publik = tentukanStatusPublik(v, objek.get(v.final_object_key) || null);
    tambah('VERIFIKASI_PUBLIK', 'Halaman verifikasi publik menjawab VALID untuk versi aktif', publik.status === 'VALID', publik.status === 'VALID' ? '' : `Jawaban publik: ${publik.status} (${publik.kode}).`);
  }

  return { ok: hasil.every((h) => h.ok), pemeriksaan: hasil };
}

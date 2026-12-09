// Keputusan status verifikasi publik. Fungsi murni (tanpa database dan tanpa R2) agar mudah diuji.
// Prinsip: gagal tertutup. VALID hanya bila versi AKTIF, berkas ada, checksum tersimpan ada, dan hash serta ukuran cocok.

const POLA_SHA256 = /^[0-9a-f]{64}$/;

export const PESAN_STATUS = Object.freeze({
  VALID: 'Dokumen terdaftar, berstatus aktif, dan berkas PDF final sama dengan yang tercatat saat penerbitan.',
  DICABUT: 'Dokumen ini telah dicabut oleh madrasah dan tidak berlaku lagi.',
  DIGANTIKAN: 'Dokumen ini telah digantikan oleh versi yang lebih baru dan tidak berlaku lagi. Hubungi madrasah untuk versi terbaru.',
  TIDAK_DITEMUKAN: 'ID verifikasi tidak terdaftar dalam sistem. Periksa kembali ID atau tautan, atau hubungi madrasah.',
  TIDAK_DAPAT_DIVERIFIKASI: 'Dokumen tidak dapat diverifikasi saat ini. Ini tidak berarti dokumen asli maupun palsu. Coba lagi nanti atau hubungi madrasah.',
  INTEGRITAS_TIDAK_SESUAI: 'Berkas PDF yang tersimpan berbeda dari yang tercatat saat penerbitan. Jangan percaya dokumen ini sebelum dikonfirmasi madrasah.'
});

const INTEGRITAS_KOSONG = Object.freeze({ diperiksa: false, cocok: null, algoritma: 'SHA-256', hashTercatat: '', hashTerhitung: '' });

function hasil(status, kode, integritas, pesan) {
  return { status, kode, pesan: pesan || PESAN_STATUS[status], integritas: integritas || { ...INTEGRITAS_KOSONG }, tautanPdfBoleh: status === 'VALID' };
}

/**
 * @param versi baris document_versions (atau null bila kode tidak ditemukan)
 * @param objek hasil bacaObjekR2 untuk berkas final (hanya dibaca bila versi ACTIVE), atau null
 */
export function tentukanStatusPublik(versi, objek) {
  if (!versi || versi.status === 'DRAFT') { return hasil('TIDAK_DITEMUKAN', 'TIDAK_DITEMUKAN'); }
  if (versi.status === 'REVOKED') { return hasil('DICABUT', 'DICABUT'); }
  if (versi.status === 'SUPERSEDED') { return hasil('DICABUT', 'DIGANTIKAN', null, PESAN_STATUS.DIGANTIKAN); }
  if (versi.status !== 'ACTIVE') { return hasil('TIDAK_DAPAT_DIVERIFIKASI', 'STATUS_TIDAK_DIKENAL'); }

  const tercatat = String(versi.final_sha256 || '').toLowerCase();
  if (!versi.final_object_key || !POLA_SHA256.test(tercatat)) { return hasil('TIDAK_DAPAT_DIVERIFIKASI', 'DATA_TIDAK_LENGKAP'); }
  if (!objek || !objek.ada) { return hasil('TIDAK_DAPAT_DIVERIFIKASI', 'BERKAS_TIDAK_ADA'); }
  if (!objek.sha256 || !POLA_SHA256.test(objek.sha256)) { return hasil('TIDAK_DAPAT_DIVERIFIKASI', 'CHECKSUM_TIDAK_ADA'); }

  const hashCocok = objek.sha256 === tercatat;
  const ukuranCocok = versi.final_size_bytes === null || versi.final_size_bytes === undefined || Number(versi.final_size_bytes) === objek.ukuran;
  const cocok = hashCocok && ukuranCocok;
  const integritas = { diperiksa: true, cocok, algoritma: 'SHA-256', hashTercatat: tercatat, hashTerhitung: objek.sha256 };
  return cocok ? hasil('VALID', 'VALID', integritas) : hasil('INTEGRITAS_TIDAK_SESUAI', 'INTEGRITAS_TIDAK_SESUAI', integritas);
}

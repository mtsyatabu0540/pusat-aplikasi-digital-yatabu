// Verifikasi publik: GET /api/public/verify?id=...
// Diisi di Tahap 9. Sampai saat itu tidak pernah menjawab VALID (gagal tertutup).

import { jsonResponse, sekarangIso } from './utils.js';
import { bacaQuery } from './validation.js';

const SKEMA_QUERY = { id: { tipe: 'string', wajib: true, maks: 40, label: 'ID verifikasi' } };

export async function tanganiVerifikasiPublik(konteks) {
  bacaQuery(konteks.url, SKEMA_QUERY);
  return jsonResponse(
    {
      status: 'TIDAK_DAPAT_DIVERIFIKASI',
      kode: 'BELUM_DIIMPLEMENTASIKAN',
      pesan: 'Verifikasi dokumen belum tersedia di sistem baru. Dokumen yang QR-nya sudah terbit tetap diverifikasi lewat tautan pada QR-nya.',
      dokumen: null,
      integritas: { diperiksa: false, cocok: null, algoritma: 'SHA-256', hashTercatat: '', hashTerhitung: '' },
      tautanPdf: '',
      peringatan: '',
      waktuPeriksa: sekarangIso(),
      ref: konteks.ref
    },
    501
  );
}

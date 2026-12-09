// Pendaftaran semua rute API di satu tempat: rute inti, lalu rute modul dari modules/index.js.

import { Router } from './router.js';
import { tanganiHealth } from './health.js';
import { tanganiVerifikasiPublik, tanganiPdfPublik } from './verification.js';
import { tanganiApiAdmin } from './admin.js';
import { tanganiUnggahBerkas, tanganiUnduhBerkas } from './penerbitan.js';
import { daftarModul } from '../modules/index.js';

export function bangunRouter(modul = daftarModul) {
  const router = new Router();

  router.get('/api/health', tanganiHealth);
  router.get('/api/public/verify', tanganiVerifikasiPublik);
  router.get('/api/public/pdf', tanganiPdfPublik);
  router.post('/api/admin', tanganiApiAdmin);
  // Jalur biner admin tetap di bawah /api/admin/* agar dilindungi Cloudflare Access.
  router.post('/api/admin/dokumen/:documentId/berkas/:jenis', tanganiUnggahBerkas);
  router.get('/api/admin/dokumen/:documentId/berkas/:jenis', tanganiUnduhBerkas);

  for (const m of modul) {
    for (const r of m.rute) {
      if (!r.pola.startsWith(`/api/${m.nama}/`)) {
        throw new Error(`Rute modul "${m.nama}" harus diawali /api/${m.nama}/ (ditemukan: ${r.pola}).`);
      }
      router.tambah(r.metode, r.pola, r.tangani);
    }
  }
  return router;
}

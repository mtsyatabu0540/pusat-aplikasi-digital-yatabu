// Titik masuk Worker. Hanya melakukan routing. Logika ada di modul masing-masing.

import { buatRef, galat, sukses, sekarangIso, metodeTidakDiizinkan } from './utils.js';
import { tanganiApiAdmin } from './documents.js';
import { tanganiVerifikasiPublik } from './verification.js';
import { daftarModul } from '../modules/index.js';

// Rute modul disiapkan sekali. Rute yang melanggar aturan awalan membuat Worker gagal saat dimuat.
const ruteModul = daftarModul.flatMap((modul) =>
  modul.rute.map((rute) => {
    if (!rute.pola.startsWith(`/api/${modul.nama}/`)) {
      throw new Error(`Rute modul "${modul.nama}" harus diawali /api/${modul.nama}/ (ditemukan: ${rute.pola}).`);
    }
    return { ...rute, metode: rute.metode.toUpperCase() };
  })
);

function cocokPola(pola, path) {
  return pola.endsWith('/*') ? path.startsWith(pola.slice(0, -1)) : pola === path;
}

export default {
  async fetch(request, env, ctx) {
    const ref = buatRef();
    try {
      const { pathname } = new URL(request.url);

      if (pathname === '/api/health') {
        if (request.method !== 'GET') { return metodeTidakDiizinkan(ref, 'GET'); }
        return sukses({
          status: 'ok',
          waktuServer: sekarangIso(),
          binding: { db: Boolean(env.DB), dokumen: Boolean(env.DOKUMEN), aset: Boolean(env.ASSETS) }
        });
      }

      if (pathname === '/api/public/verify') {
        if (request.method !== 'GET') { return metodeTidakDiizinkan(ref, 'GET'); }
        return await tanganiVerifikasiPublik(request, env, ref);
      }

      if (pathname === '/api/admin') {
        if (request.method !== 'POST') { return metodeTidakDiizinkan(ref, 'POST'); }
        return await tanganiApiAdmin(request, env, ref);
      }

      const rute = ruteModul.find((r) => r.metode === request.method && cocokPola(r.pola, pathname));
      if (rute) {
        return await rute.tangani(request, env, ctx, ref);
      }

      if (pathname.startsWith('/api/')) {
        return galat(404, 'RUTE_TIDAK_DITEMUKAN', 'Rute API tidak ditemukan.', ref);
      }
      return env.ASSETS.fetch(request);
    } catch (e) {
      console.error(`[${ref}] ${e && e.stack ? e.stack : e}`);
      return galat(500, 'GALAT_INTERNAL', 'Terjadi kesalahan internal. Sampaikan kode rujukan ini kepada pemilik sistem.', ref);
    }
  }
};

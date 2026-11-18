// API admin untuk surat dan dokumen.
// Diisi di Tahap 4. Kontrak yang akan dipakai: POST /api/admin dengan badan { action, payload }.

import { galat } from './utils.js';
import { wajibLogin } from './auth.js';

export async function tanganiApiAdmin(request, env, ref) {
  const akses = await wajibLogin(request, env, ref);
  if (!akses.ok) {
    return akses.respons;
  }
  return galat(501, 'BELUM_DIIMPLEMENTASIKAN', 'Aksi admin dikerjakan di Tahap 4.', ref);
}

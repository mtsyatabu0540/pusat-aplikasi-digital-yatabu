// API admin untuk surat dan dokumen: POST /api/admin dengan badan { action, payload }.
// Aksinya diisi di Tahap 4. Saat ini hanya kerangka: autentikasi, lalu validasi bentuk permintaan.

import { belumTersedia } from './errors.js';
import { wajibLogin } from './auth.js';
import { bacaJson, validasi } from './validation.js';

const SKEMA_PERMINTAAN = {
  action: { tipe: 'string', wajib: true, min: 1, maks: 60, pola: /^[A-Za-z][A-Za-z0-9]*$/, label: 'Aksi' },
  payload: { tipe: 'objek', label: 'Payload' }
};

export async function tanganiApiAdmin(konteks) {
  await wajibLogin(konteks);
  const permintaan = validasi(SKEMA_PERMINTAAN, await bacaJson(konteks.request));
  throw belumTersedia('BELUM_DIIMPLEMENTASIKAN', `Aksi "${permintaan.action}" dikerjakan di Tahap 4.`);
}

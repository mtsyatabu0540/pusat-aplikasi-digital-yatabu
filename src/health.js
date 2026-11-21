// GET /api/health. Melaporkan status Worker dan setiap binding.
// Binding tidak pernah dianggap tersedia: status "belum_dikonfigurasi" bila tidak ada di konfigurasi,
// "terhubung" bila lolos pemeriksaan ringan, "galat" bila gagal atau tidak merespons dalam 3 detik.
// Hasil pemeriksaan disimpan 30 detik agar endpoint publik ini tidak membebani D1 dan R2.

import { jsonResponse, sekarangIso } from './utils.js';

const BATAS_WAKTU_MS = 3000;
const MASA_SIMPAN_MS = 30000;
const NAMA_LAYANAN = 'Pusat Aplikasi Digital MTs Yatabu';

let simpanan = null;

/** Hanya untuk pengujian. */
export function kosongkanSimpanan() { simpanan = null; }

function denganBatasWaktu(janji, ms) {
  let pewaktu;
  const batas = new Promise((_, tolak) => { pewaktu = setTimeout(() => tolak(new Error('waktu habis')), ms); });
  return Promise.race([janji, batas]).finally(() => clearTimeout(pewaktu));
}

export async function periksaBinding(env, ref) {
  const hasil = {};
  async function cek(nama, ada, uji) {
    if (!ada) { hasil[nama] = { status: 'belum_dikonfigurasi' }; return; }
    try {
      await denganBatasWaktu(Promise.resolve().then(uji), BATAS_WAKTU_MS);
      hasil[nama] = { status: 'terhubung' };
    } catch (e) {
      console.error(`[${ref}] Pemeriksaan binding ${nama} gagal: ${e && e.message}`);
      hasil[nama] = { status: 'galat' };
    }
  }
  await Promise.all([
    cek('DB', Boolean(env.DB), () => env.DB.prepare('SELECT 1 AS ok').first()),
    cek('BUCKET', Boolean(env.BUCKET), () => env.BUCKET.list({ limit: 1 }))
  ]);
  return hasil;
}

export function ringkasStatus(binding) {
  const nilai = Object.values(binding).map((b) => b.status);
  if (nilai.includes('galat')) { return 'galat'; }
  if (nilai.includes('belum_dikonfigurasi')) { return 'sebagian'; }
  return 'ok';
}

export async function tanganiHealth(konteks) {
  const { env, ref } = konteks;
  const sekarang = Date.now();
  if (!simpanan || sekarang - simpanan.waktu > MASA_SIMPAN_MS) {
    simpanan = { waktu: sekarang, binding: await periksaBinding(env, ref) };
  }
  const status = ringkasStatus(simpanan.binding);
  const data = { layanan: NAMA_LAYANAN, status, waktuServer: sekarangIso(), binding: simpanan.binding };
  if (status === 'galat') {
    return jsonResponse(
      { ok: false, kode: 'BINDING_GALAT', pesan: 'Salah satu layanan (D1 atau R2) tidak merespons.', ref, data },
      503
    );
  }
  return jsonResponse({ ok: true, data });
}

// Pengaturan aplikasi (tabel settings). Hanya kunci yang sudah ada yang dapat diubah, dan nilainya divalidasi.

import { GalatAplikasi, galatInput } from '../errors.js';
import { sanitasiTeks } from '../validation.js';
import { sekarangIso } from '../utils.js';
import { ambilDb, jalankanBatch } from './db.js';
import { stmtAuditBilaBerubah } from './audit.js';

const POLA_KUNCI = /^[a-z][a-z0-9_.]{0,79}$/;
const POSISI_QR = ['KANAN_BAWAH', 'KIRI_BAWAH', 'TENGAH_BAWAH', 'KANAN_ATAS', 'KIRI_ATAS'];

const ATURAN = {
  'upload.max_original_bytes': { bulat: [1, 52428800] },
  'upload.max_final_bytes': { bulat: [1, 52428800] },
  'qr.size_mm': { bulat: [15, 60] },
  'qr.margin_mm': { bulat: [5, 40] },
  'qr.logo_percent': { bulat: [10, 24] },
  'qr.error_correction': { pilihan: ['L', 'M', 'Q', 'H'] },
  'qr.label': { pilihan: ['YA', 'TIDAK'] },
  'qr.default_position': { pilihan: POSISI_QR },
  'schema.version': { bulat: [1, 9999] }
};

export function validasiNilaiSetelan(kunci, nilai) {
  const teks = sanitasiTeks(nilai === null || nilai === undefined ? '' : String(nilai));
  const gagal = (pesan) => galatInput('Nilai pengaturan tidak valid.', [{ field: kunci, pesan }]);
  if (teks.length > 4000) { throw gagal('Nilai maksimal 4000 karakter.'); }
  if (/[<>]/.test(teks)) { throw gagal('Nilai tidak boleh memuat karakter < atau >.'); }
  const aturan = ATURAN[kunci];
  if (aturan && aturan.bulat) {
    const [min, maks] = aturan.bulat;
    if (!/^\d+$/.test(teks) || Number(teks) < min || Number(teks) > maks) { throw gagal(`Harus bilangan bulat ${min} sampai ${maks}.`); }
  }
  if (aturan && aturan.pilihan && !aturan.pilihan.includes(teks)) { throw gagal(`Harus salah satu dari: ${aturan.pilihan.join(', ')}.`); }
  return teks;
}

export async function bacaSemuaSetelan(env) {
  const r = await ambilDb(env).prepare('SELECT key, value FROM settings').all();
  return Object.fromEntries(r.results.map((b) => [b.key, b.value]));
}

export async function bacaSetelan(env, kunci, bawaan = null) {
  const b = await ambilDb(env).prepare('SELECT value FROM settings WHERE key = ?').bind(String(kunci)).first();
  return b ? b.value : bawaan;
}

export async function ubahSetelan(env, kunci, nilai, pelaku, ref) {
  const db = ambilDb(env);
  if (!POLA_KUNCI.test(String(kunci))) { throw galatInput('Kunci pengaturan tidak valid.', [{ field: 'kunci', pesan: 'Format kunci tidak dikenali.' }]); }
  const teks = validasiNilaiSetelan(kunci, nilai);
  const t = sekarangIso();
  const hasil = await jalankanBatch(db, [
    db.prepare('UPDATE settings SET value = ?, updated_by = ?, updated_at = ? WHERE key = ?').bind(teks, pelaku.id || null, t, kunci),
    stmtAuditBilaBerubah(db, { pelaku, aksi: 'SETTING_UPDATED', tipe: 'SETTING', idEntitas: kunci, detail: 'nilai diperbarui', ref, waktu: t })
  ]);
  if (hasil[0].meta.changes === 0) { throw new GalatAplikasi(404, 'SETELAN_TIDAK_DITEMUKAN', 'Kunci pengaturan tidak ada.'); }
  return { kunci, nilai: teks };
}

export function daftarPilihan(nilai) {
  const lihat = new Set();
  const hasil = [];
  for (const bagian of String(nilai || '').split(';')) {
    const t = sanitasiTeks(bagian);
    if (t && !lihat.has(t.toLowerCase())) { lihat.add(t.toLowerCase()); hasil.push(t); }
  }
  return hasil;
}

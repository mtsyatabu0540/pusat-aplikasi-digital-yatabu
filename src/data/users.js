// Data pengguna (petugas). Pengguna tidak pernah dihapus, hanya dinonaktifkan.

import { GalatAplikasi, galatInput } from '../errors.js';
import { validasi } from '../validation.js';
import { sekarangIso } from '../utils.js';
import { ambilDb, jalankanBatch, jalankan } from './db.js';
import { idBaris, kunciEmail, normalisasiEmail } from './ids.js';
import { stmtAudit, stmtAuditBilaBerubah } from './audit.js';

const POLA_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PERAN = ['ADMIN', 'PETUGAS'];

const SKEMA_BUAT = {
  email: { tipe: 'string', wajib: true, maks: 254, pola: POLA_EMAIL, label: 'Email' },
  nama: { tipe: 'string', wajib: true, min: 1, maks: 120, label: 'Nama' },
  peran: { tipe: 'enum', wajib: true, nilai: PERAN, label: 'Peran' },
  aktif: { tipe: 'boolean', bawaan: true, label: 'Status aktif' }
};
const SKEMA_UBAH = {
  nama: { tipe: 'string', min: 1, maks: 120, label: 'Nama' },
  peran: { tipe: 'enum', nilai: PERAN, label: 'Peran' },
  aktif: { tipe: 'boolean', label: 'Status aktif' }
};

export function dtoPengguna(b) {
  return {
    id: b.id, email: b.email, nama: b.display_name, peran: b.role, aktif: b.is_active === 1,
    dibuat: b.created_at, diperbarui: b.updated_at, loginTerakhir: b.last_login_at
  };
}

async function barisById(db, id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').bind(String(id)).first();
}

export async function ambilPengguna(env, id) {
  const b = await barisById(ambilDb(env), id);
  if (!b) { throw new GalatAplikasi(404, 'PENGGUNA_TIDAK_DITEMUKAN', 'Pengguna tidak ditemukan.'); }
  return dtoPengguna(b);
}

/** Mencari berdasarkan email (alamat Gmail dengan titik atau "+" dianggap sama). Mengembalikan null bila tidak ada. */
export async function cariPenggunaByEmail(env, email) {
  const b = await ambilDb(env).prepare('SELECT * FROM users WHERE email_key = ?').bind(kunciEmail(email)).first();
  return b ? dtoPengguna(b) : null;
}

export async function daftarPengguna(env) {
  const r = await ambilDb(env).prepare('SELECT * FROM users ORDER BY role, display_name COLLATE NOCASE').all();
  return r.results.map(dtoPengguna);
}

export async function buatPengguna(env, input, pelaku, ref) {
  const db = ambilDb(env);
  const data = validasi(SKEMA_BUAT, input);
  const email = normalisasiEmail(data.email);
  const id = idBaris();
  const t = sekarangIso();
  await jalankanBatch(db, [
    db.prepare('INSERT INTO users (id, email, email_key, display_name, role, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, email, kunciEmail(email), data.nama, data.peran, data.aktif ? 1 : 0, t, t),
    stmtAudit(db, { pelaku, aksi: 'USER_CREATED', tipe: 'USER', idEntitas: id, detail: `peran=${data.peran}`, ref, waktu: t })
  ]);
  return ambilPengguna(env, id);
}

export async function ubahPengguna(env, id, perubahan, pelaku, ref) {
  const db = ambilDb(env);
  const target = await barisById(db, id);
  if (!target) { throw new GalatAplikasi(404, 'PENGGUNA_TIDAK_DITEMUKAN', 'Pengguna tidak ditemukan.'); }
  const data = validasi(SKEMA_UBAH, perubahan);
  if (Object.keys(data).length === 0) { throw galatInput('Tidak ada perubahan yang dikirim.', [{ field: '*', pesan: 'Isi minimal satu field.' }]); }

  const nama = data.nama ?? target.display_name;
  const peran = data.peran ?? target.role;
  const aktif = data.aktif === undefined ? target.is_active : (data.aktif ? 1 : 0);

  const kehilanganAdmin = target.role === 'ADMIN' && target.is_active === 1 && (peran !== 'ADMIN' || aktif === 0);
  if (kehilanganAdmin) {
    const lain = await db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'ADMIN' AND is_active = 1 AND id != ?").bind(id).first();
    if (lain.n === 0) { throw new GalatAplikasi(409, 'ADMIN_TERAKHIR', 'Tidak dapat menonaktifkan atau menurunkan ADMIN aktif terakhir.'); }
  }

  const t = sekarangIso();
  const daftar = Object.keys(data).join(',');
  await jalankanBatch(db, [
    db.prepare('UPDATE users SET display_name = ?, role = ?, is_active = ?, updated_at = ? WHERE id = ?').bind(nama, peran, aktif, t, id),
    stmtAuditBilaBerubah(db, { pelaku, aksi: 'USER_UPDATED', tipe: 'USER', idEntitas: id, detail: `field=${daftar}`, ref, waktu: t })
  ]);
  return ambilPengguna(env, id);
}

export async function catatLogin(env, id) {
  const t = sekarangIso();
  await jalankan(() => ambilDb(env).prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(t, id).run());
}

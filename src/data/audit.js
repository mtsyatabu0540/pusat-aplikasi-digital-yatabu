// Log audit. Tabel audit_logs bersifat tambah-saja (dijaga pemicu di database).
// Pernyataan audit dimasukkan ke batch yang sama dengan perubahan datanya, sehingga tidak ada perubahan tanpa jejak.

import { ambilDb, jalankan } from './db.js';
import { idBaris } from './ids.js';
import { sekarangIso } from '../utils.js';

const KOLOM = 'id, created_at, actor_user_id, actor_label, action, entity_type, entity_id, result, detail, request_ref';

function nilaiAudit(d) {
  return [
    idBaris(),
    d.waktu || sekarangIso(),
    d.pelaku.id || null,
    d.pelaku.label,
    d.aksi,
    d.tipe,
    d.idEntitas || null,
    d.hasil || 'SUCCESS',
    d.detail ? String(d.detail).slice(0, 1000) : null,
    d.ref || null
  ];
}

/** Pernyataan audit tanpa syarat. */
export function stmtAudit(db, data) {
  return db.prepare(`INSERT INTO audit_logs (${KOLOM}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(...nilaiAudit(data));
}

/** Pernyataan audit yang hanya tercatat bila pernyataan sebelumnya di batch mengubah minimal satu baris. */
export function stmtAuditBilaBerubah(db, data) {
  return db
    .prepare(`INSERT INTO audit_logs (${KOLOM}) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() > 0`)
    .bind(...nilaiAudit(data));
}

export async function catatAudit(env, data) {
  const db = ambilDb(env);
  return jalankan(() => stmtAudit(db, data).run());
}

export function dtoAudit(b) {
  return {
    waktu: b.created_at, pelaku: b.actor_label, aksi: b.action, tipe: b.entity_type,
    idEntitas: b.entity_id, hasil: b.result, detail: b.detail, ref: b.request_ref
  };
}

export async function daftarAudit(env, { tipe, idEntitas, aksi, halaman = 1, ukuran = 25 } = {}) {
  const db = ambilDb(env);
  const syarat = [];
  const param = [];
  if (tipe) { syarat.push('entity_type = ?'); param.push(tipe); }
  if (idEntitas) { syarat.push('entity_id = ?'); param.push(idEntitas); }
  if (aksi) { syarat.push('action = ?'); param.push(aksi); }
  const where = syarat.length ? 'WHERE ' + syarat.join(' AND ') : '';
  const batas = Math.min(Math.max(1, ukuran), 100);
  const awal = (Math.max(1, halaman) - 1) * batas;
  const total = await db.prepare(`SELECT COUNT(*) AS n FROM audit_logs ${where}`).bind(...param).first();
  const baris = await db
    .prepare(`SELECT ${KOLOM} FROM audit_logs ${where} ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`)
    .bind(...param, batas, awal)
    .all();
  return { total: total.n, halaman, ukuran: batas, items: baris.results.map(dtoAudit) };
}

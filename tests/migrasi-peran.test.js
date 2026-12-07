// Uji migrasi 0200 (peran pengguna): tabel users dibuat ulang tanpa merusak data dan rujukan tabel lain.
// Meniru cara D1 menjalankan migrasi: satu transaksi per berkas dengan foreign key aktif.
// Butuh Node.js 22.13 atau lebih baru (node:sqlite). Pada versi lebih lama, uji ini dilewati.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

let buatD1Sqlite = null;
try { ({ buatD1Sqlite } = await import('./helpers/d1-sqlite.js')); } catch (e) { /* node:sqlite tidak tersedia */ }
const lewati = buatD1Sqlite ? false : 'butuh Node.js 22.13+ (node:sqlite)';

const SQL_0200 = readFileSync(fileURLToPath(new URL('../migrations/0200_peran_pengguna.sql', import.meta.url)), 'utf8');
const U1 = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';

function jalankanDalamTransaksi(db) {
  db.exec('BEGIN');
  try { db.exec(SQL_0200); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
}

function isiData(db) {
  const masuk = (sql, ...p) => db.prepare(sql).run(...p);
  masuk('INSERT INTO users (id, email, email_key, display_name, role, last_login_at) VALUES (?, ?, ?, ?, ?, ?)', U1, 'admin@contoh.id', 'admin@contoh.id', 'Admin Lama', 'ADMIN', '2026-12-01T08:00:00+07:00');
  masuk('INSERT INTO users (id, email, email_key, display_name, role, is_active) VALUES (?, ?, ?, ?, ?, 0)', U2, 'petugas@contoh.id', 'petugas@contoh.id', 'Petugas Lama', 'PETUGAS');
  masuk("UPDATE settings SET updated_by = ? WHERE key = 'qr.size_mm'", U1);
  masuk('INSERT INTO audit_logs (id, actor_user_id, actor_label, action, entity_type, result) VALUES (?, ?, ?, ?, ?, ?)', '44444444-4444-4444-4444-444444444444', U1, 'admin@contoh.id', 'X', 'USER', 'SUCCESS');
  masuk('INSERT INTO documents (id, document_id, document_number, document_number_key, title, document_date, signatory_1_name, signatory_1_title, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    'a'.repeat(36), 'DOK-ABCDEFGH23', '001/X', '001/X', 'Surat uji', '2026-12-05', 'N', 'J', U2);
  masuk('INSERT INTO document_versions (id, document_pk, version_number, verification_code, title, document_date, signatory_1_name, signatory_1_title, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    'b'.repeat(36), 'a'.repeat(36), 1, 'YTB-AB2C-D3EF-GH9J', 'Surat uji', '2026-12-05', 'N', 'J', U2);
}

test('migrasi 0200 pada database yang sudah berisi: data dipetakan, rujukan tetap sah, aturan baru berlaku', { skip: lewati }, () => {
  const DB = buatD1Sqlite({ sampai: '0101_pemicu_dokumen.sql' });
  const db = DB.mentah;
  isiData(db);
  jalankanDalamTransaksi(db);

  const peran = Object.fromEntries(db.prepare('SELECT email, role, is_active, display_name, last_login_at FROM users').all().map((b) => [b.email, b]));
  assert.equal(peran['admin@contoh.id'].role, 'ADMIN', 'ADMIN tetap ADMIN');
  assert.equal(peran['petugas@contoh.id'].role, 'OPERATOR', 'PETUGAS menjadi OPERATOR');
  assert.equal(peran['petugas@contoh.id'].is_active, 0, 'status aktif ikut terbawa');
  assert.equal(peran['admin@contoh.id'].last_login_at, '2026-12-01T08:00:00+07:00', 'login terakhir ikut terbawa');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users WHERE role = ?').get('SUPER_ADMIN').n, 0, 'tidak ada yang otomatis menjadi SUPER_ADMIN');

  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0, 'tidak ada rujukan yang yatim');
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
  assert.equal(db.prepare("SELECT value FROM settings WHERE key = 'schema.version'").get().value, '2');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM documents WHERE created_by = ?').get(U2).n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name = 'users_salinan'").get().n, 0, 'tabel sementara dibersihkan');

  const sisip = (peranBaru, n) => db.prepare('INSERT INTO users (id, email, email_key, display_name, role) VALUES (?, ?, ?, ?, ?)').run(String(n).repeat(36), `u${n}@contoh.id`, `u${n}@contoh.id`, 'Uji', peranBaru);
  for (const [n, p] of [[3, 'SUPER_ADMIN'], [4, 'ADMIN'], [5, 'OPERATOR'], [6, 'VIEWER']]) { sisip(p, n); }
  assert.throws(() => sisip('PETUGAS', 7), /CHECK/);
  assert.throws(() => sisip('RAJA', 8), /CHECK/);
  assert.throws(() => db.prepare("DELETE FROM users WHERE email = 'u6@contoh.id'").run(), /ATURAN: pengguna tidak boleh dihapus/);
  assert.throws(() => db.prepare("UPDATE users SET created_at = '2026-01-01T00:00:00+07:00' WHERE email = 'u6@contoh.id'").run(), /ATURAN: ID dan waktu pembuatan/);
  assert.throws(() => db.prepare('INSERT INTO audit_logs (id, actor_user_id, actor_label, action, entity_type, result) VALUES (?, ?, ?, ?, ?, ?)').run('5'.repeat(36), 'tidak-ada', 'x', 'X', 'USER', 'SUCCESS'), /FOREIGN KEY/);
  assert.throws(() => db.prepare("UPDATE audit_logs SET action = 'Y'").run(), /ATURAN: log audit bersifat tambah-saja/);
});

test('migrasi 0200 pada database kosong dan lewat seluruh rangkaian migrasi', { skip: lewati }, () => {
  const DB = buatD1Sqlite({ sampai: '0101_pemicu_dokumen.sql' });
  jalankanDalamTransaksi(DB.mentah);
  assert.equal(DB.mentah.prepare('SELECT COUNT(*) n FROM users').get().n, 0);
  const penuh = buatD1Sqlite();
  assert.equal(penuh.mentah.prepare("SELECT value FROM settings WHERE key = 'schema.version'").get().value, '2');
  assert.deepEqual(penuh.mentah.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'users' ORDER BY name").all().map((b) => b.name), ['users_identitas_tetap', 'users_tanpa_hapus']);
});

test('migrasi 0200 dapat diulang bila pernah terhenti di tengah jalan (sisa tabel sementara)', { skip: lewati }, () => {
  const DB = buatD1Sqlite({ sampai: '0101_pemicu_dokumen.sql' });
  DB.mentah.exec('CREATE TABLE users_salinan (x TEXT)');
  jalankanDalamTransaksi(DB.mentah);
  assert.equal(DB.mentah.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name = 'users_salinan'").get().n, 0);
});

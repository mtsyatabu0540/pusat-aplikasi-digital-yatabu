import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buatR2Palsu } from './helpers/r2-palsu.js';
import { jalankanSkenario } from './skenario.js';

let buatD1Sqlite = null;
try { ({ buatD1Sqlite } = await import('./helpers/d1-sqlite.js')); } catch (e) { /* node:sqlite tidak tersedia */ }

test('skenario terpadu D1 + R2 berjalan penuh (SQLite dan R2 palsu)', { skip: buatD1Sqlite ? false : 'butuh Node.js 22.13+ (node:sqlite)' }, async () => {
  const env = { DB: buatD1Sqlite(), BUCKET: buatR2Palsu() };
  const hasil = [];
  await jalankanSkenario(env, (nama, kondisi, info) => hasil.push({ nama, kondisi, info }));
  assert.ok(hasil.length >= 15, `hanya ${hasil.length} pemeriksaan dijalankan`);
  for (const h of hasil) { assert.ok(h.kondisi, `${h.nama} ${h.info || ''}`); }
});

test('skenario terpadu berhenti dengan jelas bila migrasi belum dijalankan', { skip: buatD1Sqlite ? false : 'butuh Node.js 22.13+ (node:sqlite)' }, async () => {
  const env = { DB: buatD1Sqlite({ migrasi: false }), BUCKET: buatR2Palsu() };
  const hasil = [];
  await jalankanSkenario(env, (nama, kondisi) => hasil.push({ nama, kondisi }));
  assert.equal(hasil.length, 1);
  assert.equal(hasil[0].kondisi, false);
});

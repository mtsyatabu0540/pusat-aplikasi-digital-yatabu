import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { bacaBaris, verifikasi } from '../scripts/verifikasi-cadangan.mjs';

const sha = (b) => createHash('sha256').update(b).digest('hex');
function siapkanFolder(berkas) {
  const folder = mkdtempSync(join(tmpdir(), 'cadangan-'));
  mkdirSync(join(folder, 'dokumen'), { recursive: true });
  for (const [kunci, isi] of Object.entries(berkas)) { writeFileSync(join(folder, kunci), isi); }
  return folder;
}
const K = (c) => 'dokumen/' + c.repeat(64);

test('cadangan: berkas yang sama dengan hash di D1 dinyatakan cocok', () => {
  const folder = siapkanFolder({ [K('a')]: 'isi final', [K('b')]: 'isi asli' });
  const baris = [{ final_object_key: K('a'), final_sha256: sha('isi final'), original_object_key: K('b'), original_sha256: sha('isi asli') }];
  assert.deepEqual(verifikasi(baris, folder), { diperiksa: 2, cocok: 2, hilang: [], berbeda: [], tidakSah: [] });
});

test('cadangan: berkas hilang, berubah, dan kunci tidak sah (path traversal) terdeteksi', () => {
  const folder = siapkanFolder({ [K('a')]: 'isi yang diubah' });
  const baris = [
    { final_object_key: K('a'), final_sha256: sha('isi asli'), original_object_key: K('c'), original_sha256: sha('x') },
    { final_object_key: '../../etc/passwd', final_sha256: sha('x'), original_object_key: null, original_sha256: null }
  ];
  const l = verifikasi(baris, folder);
  assert.equal(l.diperiksa, 3);
  assert.equal(l.cocok, 0);
  assert.equal(l.berbeda.length, 1);
  assert.equal(l.hilang.length, 1);
  assert.equal(l.tidakSah.length, 1);
});

test('cadangan: keluaran wrangler d1 execute --json dibaca, baik larik maupun objek tunggal', () => {
  const baris = [{ final_object_key: K('a') }];
  assert.deepEqual(bacaBaris(JSON.stringify([{ results: baris, success: true }, { results: baris }])).length, 2);
  assert.deepEqual(bacaBaris(JSON.stringify({ results: baris })), baris);
  assert.deepEqual(bacaBaris('[]'), []);
});

// Memverifikasi salinan cadangan PDF terhadap hash yang tercatat di D1.
//
// Langkah:
//   1. Ekspor penunjuk berkas dari D1:
//      npx wrangler d1 execute yatabu-db --remote --json --command "SELECT original_object_key, original_sha256, final_object_key, final_sha256 FROM document_versions" > hasil-d1.json
//   2. Salin bucket R2 ke folder lokal (lihat docs/BACKUP.md), sehingga ada berkas cadangan/r2/dokumen/<64 hex>.
//   3. Jalankan:
//      node scripts/verifikasi-cadangan.mjs --json hasil-d1.json --folder cadangan/r2
//
// Hasil: jumlah berkas yang cocok, hilang, atau berbeda. Kode keluar 0 hanya bila semuanya cocok.

import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const POLA_KUNCI = /^dokumen\/[0-9a-f]{64}$/;
const PASANGAN = [['final_object_key', 'final_sha256'], ['original_object_key', 'original_sha256']];

/** Mengambil baris hasil dari keluaran `wrangler d1 execute --json` (larik hasil atau satu objek hasil). */
export function bacaBaris(teksJson) {
  const data = JSON.parse(teksJson);
  return Array.isArray(data) ? data.flatMap((x) => x.results || []) : (data.results || []);
}

export function verifikasi(baris, folder, { bacaBerkas = (jalur) => readFileSync(jalur), ada = existsSync } = {}) {
  const laporan = { diperiksa: 0, cocok: 0, hilang: [], berbeda: [], tidakSah: [] };
  for (const b of baris) {
    for (const [kolomKunci, kolomHash] of PASANGAN) {
      const kunci = b[kolomKunci];
      if (!kunci) { continue; }
      laporan.diperiksa++;
      if (!POLA_KUNCI.test(kunci)) { laporan.tidakSah.push(String(kunci).slice(0, 20)); continue; }
      const jalur = join(folder, kunci);
      if (!ada(jalur)) { laporan.hilang.push(kunci.slice(0, 20) + '...'); continue; }
      const hash = createHash('sha256').update(bacaBerkas(jalur)).digest('hex');
      if (hash === String(b[kolomHash]).toLowerCase()) { laporan.cocok++; } else { laporan.berbeda.push(kunci.slice(0, 20) + '...'); }
    }
  }
  return laporan;
}

function argumen(nama) {
  const i = process.argv.indexOf(nama);
  return i !== -1 ? process.argv[i + 1] : undefined;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const berkasJson = argumen('--json');
  const folder = argumen('--folder');
  if (!berkasJson || !folder) {
    console.log('Pemakaian: node scripts/verifikasi-cadangan.mjs --json hasil-d1.json --folder cadangan/r2');
    process.exit(2);
  }
  const laporan = verifikasi(bacaBaris(readFileSync(berkasJson, 'utf8')), folder);
  console.log(`Diperiksa: ${laporan.diperiksa}. Cocok: ${laporan.cocok}. Hilang: ${laporan.hilang.length}. Berbeda: ${laporan.berbeda.length}. Kunci tidak sah: ${laporan.tidakSah.length}.`);
  laporan.hilang.forEach((k) => console.log('[HILANG]', k));
  laporan.berbeda.forEach((k) => console.log('[BERBEDA]', k));
  laporan.tidakSah.forEach((k) => console.log('[TIDAK SAH]', k));
  process.exit(laporan.cocok === laporan.diperiksa ? 0 : 1);
}

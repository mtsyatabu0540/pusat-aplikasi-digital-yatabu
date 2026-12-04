// Uji terpadu D1 + R2 memakai simulasi Cloudflare milik Wrangler (miniflare) lewat getPlatformProxy.
// Jalankan:  npm run uji:lokal
// Skrip npm itu lebih dulu menerapkan migrasi ke penyimpanan lokal khusus uji (.wrangler/uji), sehingga data
// pengembangan Anda di .wrangler/state tidak tersentuh. Skrip ini TIDAK menyentuh D1 dan R2 di Cloudflare.

import { getPlatformProxy } from 'wrangler';
import { jalankanSkenario } from '../tests/skenario.js';

const { env, dispose } = await getPlatformProxy({ configPath: 'wrangler.jsonc', persist: { path: '.wrangler/uji' } });
let lulus = 0;
let gagal = 0;
try {
  if (!env.DB || !env.BUCKET) {
    console.log('[GALAT] Binding DB atau BUCKET tidak terbaca dari wrangler.jsonc.');
    process.exitCode = 1;
  } else {
    await jalankanSkenario(env, (nama, kondisi, info) => {
      if (kondisi) { lulus++; console.log('[LULUS]', nama); } else { gagal++; console.log('[GAGAL]', nama, info ? '-> ' + info : ''); }
    });
    console.log(`\nRINGKASAN: ${lulus} lulus, ${gagal} gagal.`);
    process.exitCode = gagal ? 1 : 0;
  }
} catch (e) {
  console.log('[GALAT]', e && e.message ? e.message : e);
  console.log('Jika pesannya menyebut tabel tidak ada, jalankan npm run uji:lokal (bukan node langsung) agar migrasi diterapkan lebih dulu.');
  process.exitCode = 1;
} finally {
  await dispose();
}

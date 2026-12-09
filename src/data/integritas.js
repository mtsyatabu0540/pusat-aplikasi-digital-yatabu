// Membaca metadata objek R2 untuk pemeriksaan integritas publik. Tidak membaca isi berkas, sehingga hemat CPU:
// checksum SHA-256 dihitung dan diverifikasi oleh R2 saat berkas ditulis.

function heks(buffer) {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Mengembalikan { ada, ukuran, sha256 } (sha256 heks huruf kecil, atau null bila R2 tidak menyimpannya). */
export async function bacaObjekR2(env, kunci) {
  if (!env || !env.BUCKET || typeof kunci !== 'string' || !kunci || kunci.length > 1024) { return { ada: false }; }
  const objek = await env.BUCKET.head(kunci);
  if (!objek) { return { ada: false }; }
  const cs = objek.checksums && objek.checksums.sha256 ? heks(objek.checksums.sha256) : null;
  return { ada: true, ukuran: objek.size, sha256: cs };
}

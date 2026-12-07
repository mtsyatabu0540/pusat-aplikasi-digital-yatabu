// Cloudflare Access palsu untuk uji: membuat pasangan kunci RSA, menandatangani token RS256, dan menggantikan
// fetch global agar alamat kunci publik (https://<tim>.cloudflareaccess.com/cdn-cgi/access/certs) dijawab dari memori.
// Tidak ada jaringan yang dipakai. Token di sini hanya sah untuk uji ini, bukan untuk Cloudflare sungguhan.

export const TIM_UJI = 'mts-ytb-digital.cloudflareaccess.com';
export const AUD_UJI = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';

const algoritma = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };

function keBase64Url(byte) {
  let biner = '';
  for (const b of byte) { biner += String.fromCharCode(b); }
  return btoa(biner).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const teksKeBase64Url = (teks) => keBase64Url(new TextEncoder().encode(teks));

export async function buatPasanganKunci(kid) {
  const pasangan = await crypto.subtle.generateKey(algoritma, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pasangan.publicKey);
  return { kid, privat: pasangan.privateKey, jwk: { kty: jwk.kty, n: jwk.n, e: jwk.e, kid, alg: 'RS256', use: 'sig' } };
}

/** Membuat token. `ubah` menimpa isi token; `opsi.header` menimpa header; `opsi.kunci` memilih kunci penanda tangan. */
export async function buatToken(kunci, ubah = {}, opsi = {}) {
  const sekarang = Math.floor(Date.now() / 1000);
  const isi = {
    aud: [AUD_UJI], email: 'petugas@contoh.id', exp: sekarang + 3600, iat: sekarang - 5, nbf: sekarang - 5,
    iss: `https://${TIM_UJI}`, type: 'app', sub: 'sub-uji', ...ubah
  };
  for (const k of Object.keys(isi)) { if (isi[k] === undefined) { delete isi[k]; } }
  const header = { alg: 'RS256', kid: kunci.kid, typ: 'JWT', ...(opsi.header || {}) };
  for (const k of Object.keys(header)) { if (header[k] === undefined) { delete header[k]; } }
  const kepala = teksKeBase64Url(JSON.stringify(header));
  const badan = teksKeBase64Url(JSON.stringify(isi));
  const tanda = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kunci.privat, new TextEncoder().encode(`${kepala}.${badan}`));
  return `${kepala}.${badan}.${keBase64Url(new Uint8Array(tanda))}`;
}

/** Token dengan algoritma "none" atau HS256 (serangan pembingungan algoritma). */
export function buatTokenAlgoritmaLain(alg, kid = 'kid-uji-1') {
  const sekarang = Math.floor(Date.now() / 1000);
  const isi = { aud: [AUD_UJI], email: 'petugas@contoh.id', exp: sekarang + 3600, iat: sekarang - 5, iss: `https://${TIM_UJI}` };
  return `${teksKeBase64Url(JSON.stringify({ alg, kid, typ: 'JWT' }))}.${teksKeBase64Url(JSON.stringify(isi))}.${alg === 'none' ? 'c2lnbg' : 'YWJj'}`;
}

/**
 * Mengganti fetch global. `kunciSekarang()` mengembalikan daftar kunci publik yang dijawab untuk alamat certs.
 * Alamat lain ditolak agar uji gagal bila kode memanggil jaringan tanpa sengaja.
 */
export function pasangFetchAccess(kunciSekarang, { gagal = false } = {}) {
  const asli = globalThis.fetch;
  const catatan = { jumlah: 0, alamat: [], gagal };
  globalThis.fetch = async (input) => {
    const alamat = typeof input === 'string' ? input : input.url;
    catatan.alamat.push(alamat);
    if (alamat !== `https://${TIM_UJI}/cdn-cgi/access/certs`) { throw new Error(`fetch tak terduga ke ${alamat}`); }
    catatan.jumlah++;
    if (catatan.gagal) { return new Response('galat', { status: 500 }); }
    return new Response(JSON.stringify({ keys: kunciSekarang().map((k) => k.jwk) }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { catatan, pulihkan: () => { globalThis.fetch = asli; } };
}

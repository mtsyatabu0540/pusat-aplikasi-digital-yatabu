// R2 palsu di memori. Meniru bagian R2 yang dipakai kode: put (dengan pemeriksaan sha256), get, head, delete, list.
// Pada R2 asli, checksum SHA-256 hanya tersimpan bila diberikan saat put. Peniruan ini mengikuti aturan itu.

const heks = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
const dariHeks = (h) => Uint8Array.from(h.match(/../g).map((x) => parseInt(x, 16))).buffer;

async function hashSha256(bita) {
  return heks(await crypto.subtle.digest('SHA-256', bita));
}

export function buatR2Palsu() {
  const isi = new Map();

  function meta(o) {
    return { key: o.key, size: o.size, uploaded: o.uploaded, httpMetadata: o.httpMetadata, customMetadata: o.customMetadata, checksums: o.checksums };
  }

  return {
    isi,
    async put(kunci, nilai, opsi = {}) {
      const bita = typeof nilai === 'string' ? new TextEncoder().encode(nilai) : new Uint8Array(nilai.buffer ? nilai : new Uint8Array(nilai));
      const salinan = new Uint8Array(bita);
      const checksums = {};
      if (opsi.sha256) {
        const diminta = typeof opsi.sha256 === 'string' ? opsi.sha256.toLowerCase() : heks(opsi.sha256);
        if ((await hashSha256(salinan)) !== diminta) {
          throw new Error('put: The SHA-256 checksum you specified did not match what we received. (10037)');
        }
        checksums.sha256 = dariHeks(diminta);
      }
      const o = { key: kunci, size: salinan.byteLength, uploaded: opsi.diunggahPada || new Date(), httpMetadata: opsi.httpMetadata || {}, customMetadata: opsi.customMetadata || {}, checksums, bita: salinan };
      isi.set(kunci, o);
      return meta(o);
    },
    async get(kunci) {
      const o = isi.get(kunci);
      if (!o) { return null; }
      return { ...meta(o), body: new Response(o.bita).body, arrayBuffer: async () => o.bita.slice().buffer };
    },
    async head(kunci) {
      const o = isi.get(kunci);
      return o ? meta(o) : null;
    },
    async delete(kunci) {
      for (const k of Array.isArray(kunci) ? kunci : [kunci]) { isi.delete(k); }
    },
    async list({ prefix = '', limit = 1000, cursor } = {}) {
      const semua = [...isi.keys()].filter((k) => k.startsWith(prefix)).sort();
      const mulai = cursor ? Number(cursor) : 0;
      const bagian = semua.slice(mulai, mulai + limit);
      const berikut = mulai + limit;
      return { objects: bagian.map((k) => meta(isi.get(k))), truncated: berikut < semua.length, cursor: berikut < semua.length ? String(berikut) : undefined };
    }
  };
}

export function buatPdfUji(isi = 'uji', panjang = 2000) {
  let teks = `%PDF-1.4\n% ${isi}\n`;
  while (teks.length < panjang) { teks += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789\n'; }
  teks += '%%EOF\n';
  return new TextEncoder().encode(teks);
}
export async function sha256Hex(bita) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bita)), (b) => b.toString(16).padStart(2, '0')).join('');
}

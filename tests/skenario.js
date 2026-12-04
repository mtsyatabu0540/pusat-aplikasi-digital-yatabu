// Skenario uji terpadu D1 + R2: menambah, membaca, mengubah, menyimpan dokumen, mengambil dokumen, dan data tidak valid.
// Dipakai dua tempat dengan "env" berbeda:
//   1. tests/skenario.test.js : SQLite (D1 palsu) dan R2 palsu di memori.
//   2. scripts/uji-lokal.mjs  : D1 dan R2 simulasi Wrangler (getPlatformProxy), lebih dekat ke Cloudflare.
// Skenario memakai awalan unik per eksekusi sehingga aman dijalankan berulang pada database yang sama.

import { buatPdfUji, sha256Hex } from './helpers/pdf-uji.js';
import { periksaSkema, PELAKU_SISTEM, pelakuDari } from '../src/data/db.js';
import { buatPengguna } from '../src/data/users.js';
import * as D from '../src/data/documents.js';
import * as B from '../src/data/berkas.js';
import { daftarAudit } from '../src/data/audit.js';
import { periksaObjek } from '../src/storage.js';

async function galat(janji) {
  try { await janji; } catch (e) { return e; }
  return null;
}

export async function jalankanSkenario(env, cek) {
  const awalan = Date.now().toString(36).toUpperCase();
  const nomor = (n) => `UJI-${awalan}/${n}`;
  const surat = (ubah = {}) => ({
    nomorSurat: nomor(1), perihal: 'Surat uji terpadu D1 dan R2', kategori: 'Keputusan', tanggalSurat: '20-11-2026',
    namaPenandatangan: 'Kepala Uji', jabatanPenandatangan: 'Kepala Madrasah', ...ubah
  });

  // 0. Skema harus sudah dimigrasi
  const skema = await periksaSkema(env.DB);
  cek('skema database siap (migrasi sudah dijalankan)', skema.status === 'siap', JSON.stringify(skema));
  if (skema.status !== 'siap') { return; }

  // 1. Menambah data
  const admin = pelakuDari(await buatPengguna(env, { email: `uji-${awalan.toLowerCase()}@contoh.id`, nama: 'Penguji', peran: 'ADMIN' }, PELAKU_SISTEM, 'SKENARIO'));
  const draf = await D.buatDraf(env, surat(), admin, 'SKENARIO');
  const id = draf.dokumen.documentId;
  cek('menambah: dokumen DRAFT dengan versi 1 dan kode verifikasi', draf.dokumen.status === 'DRAFT' && draf.versi.length === 1 && /^YTB-/.test(draf.versi[0].kodeVerifikasi));

  // 2. Membaca data
  const dibaca = await D.ambilDokumenDetail(env, id);
  const cari = await D.cariDokumen(env, { q: nomor(1) });
  cek('membaca: detail dan pencarian menemukan dokumen', dibaca.dokumen.nomorSurat === nomor(1) && cari.total === 1);

  // 3. Mengubah data
  const diubah = await D.perbaruiMetadataDraf(env, id, surat({ perihal: 'Perihal sudah diubah' }), admin, 'SKENARIO');
  cek('mengubah: perihal draf berubah', diubah.dokumen.perihal === 'Perihal sudah diubah');

  // 4. Menyimpan dokumen (PDF ke R2, penunjuk ke D1)
  const asli = buatPdfUji('asli skenario', 3000);
  const final = buatPdfUji('final skenario', 5000);
  await B.simpanBerkasDokumen(env, { documentId: id, jenis: 'ASLI', data: asli, tipeKonten: 'application/pdf', sha256: await sha256Hex(asli), pelaku: admin, ref: 'SKENARIO' });
  await B.simpanBerkasDokumen(env, { documentId: id, jenis: 'FINAL', data: final, tipeKonten: 'application/pdf', pelaku: admin, ref: 'SKENARIO' });
  const terbit = await D.aktifkanVersi(env, id, admin, 'SKENARIO');
  cek('menyimpan: dokumen terbit (ACTIVE) dan DTO tidak memuat kunci objek', terbit.dokumen.status === 'ACTIVE' && !JSON.stringify(terbit).includes('dokumen/'));

  // 5. Mengambil dokumen
  const respons = await B.ambilBerkasDokumen(env, { documentId: id });
  const byte = new Uint8Array(await respons.arrayBuffer());
  cek('mengambil: PDF final kembali persis sama dan bertipe PDF', respons.headers.get('content-type') === 'application/pdf' && byte.length === final.length && byte.every((b, i) => b === final[i]));
  const mentah = await D.cariByKodeVerifikasi(env, terbit.versi[0].kodeVerifikasi);
  const periksa = await periksaObjek(env, mentah.versi.final_object_key, terbit.versi[0].sha256Final);
  cek('mengambil: checksum SHA-256 di R2 sama dengan hash di D1', periksa.ada && periksa.cocok === true);

  // 6. Revisi dan versi
  await D.buatRevisi(env, id, { perihal: 'Perihal versi dua', alasanRevisi: 'Koreksi pada skenario uji' }, admin, 'SKENARIO');
  await B.simpanBerkasDokumen(env, { documentId: id, jenis: 'ASLI', data: buatPdfUji('asli v2', 3100), tipeKonten: 'application/pdf', pelaku: admin });
  await B.simpanBerkasDokumen(env, { documentId: id, jenis: 'FINAL', data: buatPdfUji('final v2', 5100), tipeKonten: 'application/pdf', pelaku: admin });
  const v2 = await D.aktifkanVersi(env, id, admin, 'SKENARIO');
  cek('revisi: versi 2 ACTIVE, versi 1 SUPERSEDED, nomor surat tetap', v2.versi.map((v) => v.status).join() === 'ACTIVE,SUPERSEDED' && v2.dokumen.nomorSurat === nomor(1));

  // 7. Data tidak valid
  const salah = [
    ['tanggal tidak ada di kalender', () => D.buatDraf(env, surat({ nomorSurat: nomor(2), tanggalSurat: '31-02-2026' }), admin), 422],
    ['nomor surat ganda', () => D.buatDraf(env, surat(), admin), 409],
    ['perihal terlalu pendek', () => D.buatDraf(env, surat({ nomorSurat: nomor(3), perihal: 'ab' }), admin), 422],
    ['berkas bukan PDF', async () => { const d = (await D.buatDraf(env, surat({ nomorSurat: nomor(4) }), admin)).dokumen; return B.simpanBerkasDokumen(env, { documentId: d.documentId, jenis: 'FINAL', data: new TextEncoder().encode('bukan pdf'), tipeKonten: 'application/pdf', pelaku: admin }); }, 422],
    ['hash tidak cocok', async () => B.simpanBerkasDokumen(env, { documentId: (await D.cariDokumen(env, { q: nomor(4) })).items[0].documentId, jenis: 'FINAL', data: buatPdfUji('x'), tipeKonten: 'application/pdf', sha256: 'a'.repeat(64), pelaku: admin }), 422],
    ['dokumen tidak ditemukan', () => D.ambilDokumenDetail(env, 'DOK-ABCDEFGH23'), 404],
    ['mencabut dengan alasan terlalu pendek', () => D.cabutDokumen(env, id, { alasan: 'pendek' }, admin), 422]
  ];
  for (const [nama, fn, status] of salah) {
    const e = await galat(fn());
    cek(`data tidak valid: ${nama} ditolak (${status})`, Boolean(e) && e.status === status, e ? `status=${e.status} kode=${e.kode}` : 'tidak ada galat');
  }
  const draf4 = (await D.cariDokumen(env, { q: nomor(4) })).items[0];
  if (draf4) { await B.batalkanDrafDokumen(env, { documentId: draf4.documentId, pelaku: admin, ref: 'SKENARIO' }); }

  // 8. Pencabutan dan audit
  const cabut = await D.cabutDokumen(env, id, { alasan: 'Dicabut pada akhir skenario uji' }, admin, 'SKENARIO');
  cek('pencabutan: dokumen REVOKED', cabut.dokumen.status === 'REVOKED');
  const audit = await daftarAudit(env, { idEntitas: id, ukuran: 100 });
  const aksi = new Set(audit.items.map((a) => a.aksi));
  cek('audit: semua tindakan tercatat', ['DOCUMENT_CREATED', 'DRAFT_UPDATED', 'FILE_ATTACHED', 'VERSION_ACTIVATED', 'REVISION_CREATED', 'DOCUMENT_REVOKED'].every((a) => aksi.has(a)), [...aksi].join());
}

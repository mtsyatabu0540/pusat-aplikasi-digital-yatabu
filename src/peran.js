// Peran pengguna dan izin. Satu-satunya tempat yang menentukan siapa boleh melakukan apa.
//
// Peran bertingkat: setiap peran memiliki semua izin peran di bawahnya.
//   VIEWER      : hanya melihat.
//   OPERATOR    : VIEWER, ditambah membuat dan mengubah draf, menerbitkan, dan merevisi dokumen.
//   ADMIN       : OPERATOR, ditambah mencabut dokumen, melihat pengaturan dan audit, serta melihat daftar pengguna.
//   SUPER_ADMIN : ADMIN, ditambah mengelola pengguna (menambah, mengubah peran, mengaktifkan, menonaktifkan).
//
// Prinsip least privilege: setiap izin diberi peran MINIMAL yang membutuhkannya. Izin yang tidak terdaftar di sini
// selalu ditolak (gagal tertutup), dan peran yang tidak dikenal tidak memiliki izin apa pun.

export const PERAN = Object.freeze(['SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'VIEWER']);

const TINGKAT = Object.freeze({ VIEWER: 1, OPERATOR: 2, ADMIN: 3, SUPER_ADMIN: 4 });

/** Izin dan peran minimal yang memilikinya. */
export const IZIN = Object.freeze({
  'sesi.lihat': 'VIEWER',
  'dokumen.lihat': 'VIEWER',
  'dokumen.buat': 'OPERATOR',
  'dokumen.ubah': 'OPERATOR',
  'dokumen.terbitkan': 'OPERATOR',
  'dokumen.revisi': 'OPERATOR',
  'dokumen.batalkan': 'OPERATOR',
  'dokumen.cabut': 'ADMIN',
  'pengaturan.lihat': 'ADMIN',
  'pengaturan.ubah': 'ADMIN',
  'audit.lihat': 'ADMIN',
  'pengguna.lihat': 'ADMIN',
  'pengguna.kelola': 'SUPER_ADMIN'
});

export const LABEL_PERAN = Object.freeze({
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  OPERATOR: 'Operator',
  VIEWER: 'Viewer'
});

export function peranDikenal(peran) {
  return Object.prototype.hasOwnProperty.call(TINGKAT, peran);
}

/** Apakah peran ini memiliki izin ini? Izin atau peran yang tidak dikenal menghasilkan false. */
export function punyaIzin(peran, izin) {
  if (!peranDikenal(peran) || !Object.prototype.hasOwnProperty.call(IZIN, izin)) { return false; }
  return TINGKAT[peran] >= TINGKAT[IZIN[izin]];
}

/** Daftar izin milik sebuah peran (untuk ditampilkan di antarmuka dan uji). */
export function izinUntuk(peran) {
  return Object.keys(IZIN).filter((izin) => punyaIzin(peran, izin));
}

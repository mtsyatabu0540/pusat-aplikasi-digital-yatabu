-- 0200_peran_pengguna.sql
-- Tahap 6: peran pengguna menjadi SUPER_ADMIN, ADMIN, OPERATOR, VIEWER (sebelumnya ADMIN dan PETUGAS).
--
-- SQLite tidak dapat mengubah aturan CHECK pada tabel yang sudah ada, jadi tabel users dibuat ulang:
-- isi disalin ke tabel sementara, tabel lama dihapus, tabel baru dibuat dengan nama users, lalu isi dikembalikan.
-- Pemetaan peran lama: ADMIN tetap ADMIN, PETUGAS menjadi OPERATOR. Tidak ada pengguna yang otomatis menjadi
-- SUPER_ADMIN; SUPER_ADMIN pertama dibuat dengan perintah yang tertulis di docs/AUTENTIKASI.md.
--
-- Tabel lain (settings, audit_logs, documents, document_versions) merujuk ke users(id). Pemeriksaan foreign key
-- ditunda sampai akhir transaksi (defer_foreign_keys). Saat baris dikembalikan ke tabel users dengan id yang sama,
-- rujukan itu kembali sah, sehingga tidak ada pelanggaran yang tersisa pada akhir transaksi.
-- Menghapus tabel tidak menjalankan pemicu, tetapi pemicu milik tabel ikut hilang, jadi dibuat ulang di bawah.
--
-- Pola GLOB di bawah semuanya di bawah 50 byte (batas D1). Format waktu diperiksa seperti di 0001_inti.sql.

PRAGMA defer_foreign_keys = ON;

-- Bersihkan sisa tabel sementara bila migrasi ini pernah terhenti di tengah jalan.
DROP TABLE IF EXISTS users_salinan;

CREATE TABLE users_salinan AS
SELECT id, email, email_key, display_name,
       CASE role WHEN 'PETUGAS' THEN 'OPERATOR' ELSE role END AS role,
       is_active, created_at, updated_at, last_login_at
FROM users;

DROP TABLE users;

CREATE TABLE users (
  id            TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
  email         TEXT NOT NULL UNIQUE
                CHECK (email = lower(email) AND instr(email, '@') > 1 AND length(email) <= 254),
  email_key     TEXT NOT NULL UNIQUE
                CHECK (email_key = lower(email_key) AND length(email_key) <= 254),
  display_name  TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  role          TEXT NOT NULL CHECK (role IN ('SUPER_ADMIN', 'ADMIN', 'OPERATOR', 'VIEWER')),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', '+7 hours') || '+07:00')
                CHECK (length(created_at) = 25 AND created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' AND substr(created_at, 12, 8) GLOB '[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' AND substr(created_at, 20) = '+07:00'),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', '+7 hours') || '+07:00')
                CHECK (length(updated_at) = 25 AND updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' AND substr(updated_at, 12, 8) GLOB '[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' AND substr(updated_at, 20) = '+07:00'),
  last_login_at TEXT
                CHECK (last_login_at IS NULL OR (length(last_login_at) = 25 AND last_login_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' AND substr(last_login_at, 12, 8) GLOB '[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' AND substr(last_login_at, 20) = '+07:00'))
);

INSERT INTO users (id, email, email_key, display_name, role, is_active, created_at, updated_at, last_login_at)
SELECT id, email, email_key, display_name, role, is_active, created_at, updated_at, last_login_at
FROM users_salinan;

DROP TABLE users_salinan;

CREATE INDEX idx_users_role_active ON users (role, is_active);

-- Tanda versi skema naik ke 2, agar /api/health memperlihatkan bahwa migrasi ini sudah terterap.
UPDATE settings SET value = '2', updated_at = strftime('%Y-%m-%dT%H:%M:%S', 'now', '+7 hours') || '+07:00' WHERE key = 'schema.version';

CREATE TRIGGER users_tanpa_hapus
BEFORE DELETE ON users
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: pengguna tidak boleh dihapus, nonaktifkan saja');
END;

CREATE TRIGGER users_identitas_tetap
BEFORE UPDATE OF id, created_at ON users
WHEN NEW.id IS NOT OLD.id OR NEW.created_at IS NOT OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'ATURAN: ID dan waktu pembuatan pengguna tidak boleh diubah');
END;

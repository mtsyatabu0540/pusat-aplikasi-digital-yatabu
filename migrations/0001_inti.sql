-- 0001_inti.sql
-- Tabel inti: users, settings, audit_logs.
-- Semua waktu disimpan sebagai teks ISO 8601 zona Asia/Jakarta, contoh 2026-11-20T08:15:00+07:00.
-- Berkas PDF TIDAK disimpan di D1. Hanya metadata. PDF ada di R2.
--
-- CATATAN BATAS D1: pola LIKE dan GLOB maksimal 50 byte. Pola yang lebih panjang tidak gagal saat tabel dibuat,
-- tetapi gagal saat baris ditulis ("LIKE or GLOB pattern too complex"). Karena itu format waktu diperiksa dengan
-- beberapa pola pendek (tanggal, jam) ditambah panjang total dan akhiran +07:00, bukan satu pola panjang.

CREATE TABLE users (
  id            TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
  email         TEXT NOT NULL UNIQUE
                CHECK (email = lower(email) AND instr(email, '@') > 1 AND length(email) <= 254),
  email_key     TEXT NOT NULL UNIQUE
                CHECK (email_key = lower(email_key) AND length(email_key) <= 254),
  display_name  TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  role          TEXT NOT NULL CHECK (role IN ('ADMIN', 'PETUGAS')),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', '+7 hours') || '+07:00')
                CHECK (length(created_at) = 25 AND created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' AND substr(created_at, 12, 8) GLOB '[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' AND substr(created_at, 20) = '+07:00'),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', '+7 hours') || '+07:00')
                CHECK (length(updated_at) = 25 AND updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' AND substr(updated_at, 12, 8) GLOB '[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' AND substr(updated_at, 20) = '+07:00'),
  last_login_at TEXT
                CHECK (last_login_at IS NULL OR (length(last_login_at) = 25 AND last_login_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' AND substr(last_login_at, 12, 8) GLOB '[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' AND substr(last_login_at, 20) = '+07:00'))
);

CREATE INDEX idx_users_role_active ON users (role, is_active);

CREATE TABLE settings (
  key         TEXT NOT NULL PRIMARY KEY CHECK (length(key) BETWEEN 1 AND 80 AND key = lower(key)),
  value       TEXT NOT NULL CHECK (length(value) <= 4000),
  description TEXT CHECK (description IS NULL OR length(description) <= 300),
  updated_by  TEXT REFERENCES users (id),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', '+7 hours') || '+07:00')
              CHECK (length(updated_at) = 25 AND updated_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' AND substr(updated_at, 12, 8) GLOB '[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' AND substr(updated_at, 20) = '+07:00')
);

CREATE TABLE audit_logs (
  id            TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S', 'now', '+7 hours') || '+07:00')
                CHECK (length(created_at) = 25 AND created_at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' AND substr(created_at, 12, 8) GLOB '[0-9][0-9]:[0-9][0-9]:[0-9][0-9]' AND substr(created_at, 20) = '+07:00'),
  actor_user_id TEXT REFERENCES users (id),
  actor_label   TEXT NOT NULL CHECK (length(actor_label) BETWEEN 1 AND 254),
  action        TEXT NOT NULL CHECK (length(action) BETWEEN 1 AND 60),
  entity_type   TEXT NOT NULL CHECK (entity_type IN ('USER', 'SETTING', 'DOCUMENT', 'DOCUMENT_VERSION', 'FILE', 'SYSTEM')),
  entity_id     TEXT CHECK (entity_id IS NULL OR length(entity_id) <= 64),
  result        TEXT NOT NULL CHECK (result IN ('SUCCESS', 'FAILURE', 'DENIED', 'WARNING')),
  detail        TEXT CHECK (detail IS NULL OR length(detail) <= 1000),
  request_ref   TEXT CHECK (request_ref IS NULL OR length(request_ref) <= 16)
);

CREATE INDEX idx_audit_created ON audit_logs (created_at);
CREATE INDEX idx_audit_entity ON audit_logs (entity_type, entity_id, created_at);
CREATE INDEX idx_audit_actor ON audit_logs (actor_user_id, created_at);
CREATE INDEX idx_audit_action ON audit_logs (action, created_at);

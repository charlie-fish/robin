PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS users (
  owner_id TEXT PRIMARY KEY,
  login TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL, address TEXT NOT NULL, email1 TEXT NOT NULL, email2 TEXT NOT NULL,
  phone1 TEXT NOT NULL, phone2 TEXT NOT NULL, forum INTEGER NOT NULL CHECK(forum IN (0,1)),
  panel TEXT NOT NULL, comments TEXT NOT NULL,
  entered TEXT NOT NULL, last_used TEXT NOT NULL, expires TEXT,
  validity TEXT NOT NULL DEFAULT 'Active' CHECK(validity IN ('Active','Dormant','Barred'))
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
  expires INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS datasets (
  owner_id TEXT PRIMARY KEY REFERENCES users ON DELETE CASCADE,
  dataset_id TEXT NOT NULL, name TEXT NOT NULL, panel_version TEXT NOT NULL,
  created TEXT NOT NULL, edited TEXT NOT NULL, saved TEXT, panel_updated TEXT,
  filename TEXT NOT NULL, speed INTEGER NOT NULL CHECK(speed IN (28,128)),
  start_mode INTEGER NOT NULL CHECK(start_mode BETWEEN 0 AND 3),
  start_delay INTEGER NOT NULL CHECK(start_delay BETWEEN 1 AND 63),
  revision INTEGER NOT NULL,
  UNIQUE(owner_id,dataset_id)
) STRICT;

CREATE TABLE IF NOT EXISTS inputs (
  owner_id TEXT NOT NULL, dataset_id TEXT NOT NULL,
  number INTEGER NOT NULL CHECK(number BETWEEN 1 AND 50),
  level TEXT NOT NULL CHECK(level IN ('low','high')),
  title TEXT NOT NULL CHECK(length(title)<=30),
  comments TEXT NOT NULL, mode INTEGER NOT NULL CHECK(mode BETWEEN 0 AND 3),
  start_entry INTEGER NOT NULL CHECK(start_entry BETWEEN 1 AND 5),
  used_steps INTEGER NOT NULL CHECK(used_steps BETWEEN 0 AND 20),
  PRIMARY KEY(owner_id,dataset_id,number,level),
  FOREIGN KEY(owner_id,dataset_id) REFERENCES datasets(owner_id,dataset_id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS steps (
  owner_id TEXT NOT NULL, dataset_id TEXT NOT NULL, number INTEGER NOT NULL, level TEXT NOT NULL,
  step INTEGER NOT NULL CHECK(step BETWEEN 1 AND 20), command TEXT NOT NULL,
  operator1 TEXT, operator2 TEXT,
  PRIMARY KEY(owner_id,dataset_id,number,level,step),
  FOREIGN KEY(owner_id,dataset_id,number,level) REFERENCES inputs(owner_id,dataset_id,number,level) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS configuration (
  owner_id TEXT NOT NULL, dataset_id TEXT NOT NULL,
  item INTEGER NOT NULL CHECK(item BETWEEN 1 AND 8), value TEXT NOT NULL,
  PRIMARY KEY(owner_id,dataset_id,item),
  FOREIGN KEY(owner_id,dataset_id) REFERENCES datasets(owner_id,dataset_id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

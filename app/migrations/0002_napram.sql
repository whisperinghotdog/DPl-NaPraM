-- NaPraM Demo: Planung, Konten, Kommunikation, Tausch, Zeiterfassung, Import.
-- Nur fiktive Demodaten. Additiv (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS np_meta (schluessel TEXT PRIMARY KEY, wert TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS np_konten (
  id TEXT PRIMARY KEY,
  login TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  rollen TEXT NOT NULL,
  bereich TEXT NOT NULL DEFAULT 'alle',
  person_id TEXT,
  beschreibung TEXT NOT NULL DEFAULT '',
  pw_hash TEXT,
  pw_salt TEXT,
  aktiv INTEGER NOT NULL DEFAULT 1,
  erstellt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS np_sitzungen (
  id TEXT PRIMARY KEY,
  konto_id TEXT NOT NULL,
  ablauf TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS np_personen (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kuerzel TEXT NOT NULL,
  typ TEXT NOT NULL,
  bezeichnung TEXT NOT NULL,
  aktiv INTEGER NOT NULL DEFAULT 1,
  quali TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS np_standorte (id TEXT PRIMARY KEY, name TEXT NOT NULL, hinweis TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS np_saele (id TEXT PRIMARY KEY, standort_id TEXT NOT NULL, name TEXT NOT NULL, kuerzel TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS np_programme (
  id TEXT PRIMARY KEY,
  datum TEXT NOT NULL,
  standort_id TEXT NOT NULL,
  saal_id TEXT,
  art TEXT NOT NULL,
  op_start TEXT,
  op_ende TEXT,
  status TEXT NOT NULL,
  meldung TEXT NOT NULL DEFAULT '',
  absage_grund TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  quelle TEXT NOT NULL DEFAULT 'demo',
  import_lauf TEXT
);
CREATE INDEX IF NOT EXISTS np_programme_datum ON np_programme (datum);

CREATE TABLE IF NOT EXISTS np_bedarfe (
  id TEXT PRIMARY KEY,
  programm_id TEXT,
  datum TEXT NOT NULL,
  standort_id TEXT NOT NULL,
  saal_id TEXT,
  rolle TEXT NOT NULL,
  anzahl INTEGER NOT NULL,
  start TEXT NOT NULL,
  ende TEXT,
  quali TEXT NOT NULL DEFAULT '',
  beschreibung TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  quelle TEXT NOT NULL DEFAULT 'demo',
  import_lauf TEXT
);
CREATE INDEX IF NOT EXISTS np_bedarfe_datum ON np_bedarfe (datum);

CREATE TABLE IF NOT EXISTS np_einsaetze (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  bedarf_id TEXT,
  datum TEXT NOT NULL,
  standort_id TEXT NOT NULL,
  saal_id TEXT,
  taetigkeit TEXT NOT NULL,
  start TEXT NOT NULL,
  ende TEXT,
  ende_art TEXT NOT NULL,
  ende_datum TEXT,
  status TEXT NOT NULL DEFAULT 'geplant',
  pruefen_grund TEXT NOT NULL DEFAULT '',
  einarbeitung INTEGER NOT NULL DEFAULT 0,
  betreuer_id TEXT,
  abschnitte TEXT NOT NULL DEFAULT '[]',
  notiz TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  quelle TEXT NOT NULL DEFAULT 'demo',
  import_lauf TEXT,
  geaendert TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS np_einsaetze_datum ON np_einsaetze (datum);
CREATE INDEX IF NOT EXISTS np_einsaetze_person ON np_einsaetze (person_id);

CREATE TABLE IF NOT EXISTS np_verfuegbarkeit (
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, datum TEXT NOT NULL, start TEXT, ende TEXT,
  art TEXT NOT NULL, quelle TEXT NOT NULL, notiz TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS np_abwesenheiten (
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, von TEXT NOT NULL, bis TEXT NOT NULL,
  status TEXT NOT NULL, grund TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS np_wuensche (
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, typ TEXT NOT NULL, datum TEXT NOT NULL, standort_id TEXT,
  text TEXT NOT NULL DEFAULT '', status TEXT NOT NULL, antwort TEXT NOT NULL DEFAULT '', entschieden_von TEXT,
  erstellt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS np_anweisungen (
  id TEXT PRIMARY KEY, ziel_typ TEXT NOT NULL, ziel_id TEXT NOT NULL, text TEXT NOT NULL,
  version INTEGER NOT NULL, autor_name TEXT NOT NULL, geaendert TEXT NOT NULL, aktiv INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS np_lesebest (
  anweisung_id TEXT NOT NULL, version INTEGER NOT NULL, person_id TEXT NOT NULL, zeit TEXT NOT NULL,
  PRIMARY KEY (anweisung_id, version, person_id)
);
CREATE TABLE IF NOT EXISTS np_kommentare (
  id TEXT PRIMARY KEY, einsatz_id TEXT NOT NULL, autor_id TEXT NOT NULL, autor_name TEXT NOT NULL,
  autor_rolle TEXT NOT NULL, text TEXT NOT NULL, zeit TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS np_versionen (
  id TEXT PRIMARY KEY, nummer INTEGER NOT NULL UNIQUE, zeit TEXT NOT NULL, autor_name TEXT NOT NULL,
  notiz TEXT NOT NULL DEFAULT '', daten TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS np_antraege (
  id TEXT PRIMARY KEY, art TEXT NOT NULL, anbieter_id TEXT, einsatz_a TEXT, version_a INTEGER,
  interessent_id TEXT, einsatz_b TEXT, version_b INTEGER, bedarf_id TEXT, status TEXT NOT NULL,
  zust_anbieter INTEGER NOT NULL DEFAULT 0, zust_interessent INTEGER NOT NULL DEFAULT 0,
  entscheidung TEXT NOT NULL DEFAULT '', entschieden_von TEXT, erstellt TEXT NOT NULL, geaendert TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS np_stempel (
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, art TEXT NOT NULL, zeit TEXT NOT NULL, tag TEXT NOT NULL,
  anfrage_id TEXT NOT NULL UNIQUE
);
CREATE INDEX IF NOT EXISTS np_stempel_person ON np_stempel (person_id, zeit);

CREATE TABLE IF NOT EXISTS np_korrekturen (
  id TEXT PRIMARY KEY, art TEXT NOT NULL, person_id TEXT NOT NULL, datum TEXT NOT NULL, start TEXT, ende TEXT,
  pause_min INTEGER, grund TEXT NOT NULL DEFAULT '', status TEXT NOT NULL, entscheider_name TEXT,
  entscheidung TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 0, erstellt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS np_meldungen (
  id TEXT PRIMARY KEY, person_id TEXT NOT NULL, ereignis TEXT NOT NULL, text TEXT NOT NULL,
  gelesen INTEGER NOT NULL DEFAULT 0, zeit TEXT NOT NULL, UNIQUE (person_id, ereignis)
);

CREATE TABLE IF NOT EXISTS np_protokoll (
  id INTEGER PRIMARY KEY AUTOINCREMENT, zeit TEXT NOT NULL, konto_name TEXT, aktion TEXT NOT NULL,
  objekt TEXT NOT NULL, objekt_id TEXT, details TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS np_regeln (code TEXT PRIMARY KEY, modus TEXT NOT NULL, geaendert_von TEXT, geaendert TEXT);

CREATE TABLE IF NOT EXISTS np_vorlagen (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, taetigkeit TEXT NOT NULL, start TEXT NOT NULL, ende TEXT, ende_art TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS np_importe (
  id TEXT PRIMARY KEY, hash TEXT NOT NULL, dateiname TEXT NOT NULL, blatt TEXT NOT NULL, mapping_version TEXT NOT NULL,
  zeit TEXT NOT NULL, konto_name TEXT NOT NULL, status TEXT NOT NULL, bericht TEXT NOT NULL
);

-- Wächter für atomare Mehrfachänderungen: ein fehlgeschlagener Vorbedingungs-Eintrag (NULL) bricht den ganzen Speichervorgang ab.
CREATE TABLE IF NOT EXISTS np_waechter (x INTEGER NOT NULL);

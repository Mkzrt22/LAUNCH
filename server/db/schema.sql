-- ═══════════════════════════════════════════════════════════════════════
-- AideSoin — schéma de la base de données (SQLite)
-- Toutes les dates/heures sont stockées en ISO 8601 UTC (TEXT),
-- les dates "calendaires" (jour de soin, planning) en 'YYYY-MM-DD' locales.
-- ═══════════════════════════════════════════════════════════════════════

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_version (
  version INTEGER NOT NULL
);

-- Paramètres de l'établissement (clé / valeur JSON)
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Secteurs / unités de vie
CREATE TABLE IF NOT EXISTS sectors (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  floor      TEXT,
  color      TEXT NOT NULL DEFAULT '#2f7d6d',
  protected  INTEGER NOT NULL DEFAULT 0, -- unité protégée (Alzheimer)
  position   INTEGER NOT NULL DEFAULT 0,
  active     INTEGER NOT NULL DEFAULT 1
);

-- Utilisateurs (personnel)
CREATE TABLE IF NOT EXISTS users (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  username             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  first_name           TEXT NOT NULL,
  last_name            TEXT NOT NULL,
  role                 TEXT NOT NULL CHECK (role IN ('aide_soignant','infirmier','cadre','admin')),
  job_title            TEXT,
  sector_id            INTEGER REFERENCES sectors(id) ON DELETE SET NULL,
  phone                TEXT,
  email                TEXT,
  password_hash        TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 1,
  active               INTEGER NOT NULL DEFAULT 1,
  failed_attempts      INTEGER NOT NULL DEFAULT 0,
  locked_until         TEXT,
  preferences          TEXT NOT NULL DEFAULT '{}',
  created_at           TEXT NOT NULL,
  last_login_at        TEXT
);

-- Sessions (le jeton n'est jamais stocké en clair : on garde son empreinte SHA-256)
CREATE TABLE IF NOT EXISTS sessions (
  id           TEXT PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   TEXT NOT NULL,
  expires_at   TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  user_agent   TEXT,
  ip           TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- Résidents
CREATE TABLE IF NOT EXISTS residents (
  id                       INTEGER PRIMARY KEY AUTOINCREMENT,
  first_name               TEXT NOT NULL,
  last_name                TEXT NOT NULL,
  birth_name               TEXT,
  sex                      TEXT CHECK (sex IN ('F','M')),
  birth_date               TEXT,
  room                     TEXT,
  sector_id                INTEGER REFERENCES sectors(id) ON DELETE SET NULL,
  admission_date           TEXT,
  gir                      INTEGER CHECK (gir BETWEEN 1 AND 6),
  status                   TEXT NOT NULL DEFAULT 'present'
                             CHECK (status IN ('present','hospitalise','absent','sorti','decede')),
  -- Santé / risques
  allergies                TEXT,
  medical_notes            TEXT,       -- informations utiles aux soins (réservé IDE pour modification)
  diet                     TEXT,       -- régime : normal, diabétique, sans sel…
  texture                  TEXT NOT NULL DEFAULT 'normale',
  hydration_texture        TEXT NOT NULL DEFAULT 'normale',
  mobility                 TEXT NOT NULL DEFAULT 'autonome',
  transfer_aid             TEXT NOT NULL DEFAULT 'aucune',
  continence               TEXT NOT NULL DEFAULT 'continent',
  cognitive                TEXT NOT NULL DEFAULT 'normal',
  fall_risk                INTEGER NOT NULL DEFAULT 0,  -- 0 faible, 1 modéré, 2 élevé
  swallowing_risk          INTEGER NOT NULL DEFAULT 0,  -- risque de fausse route
  wandering_risk           INTEGER NOT NULL DEFAULT 0,  -- risque de fugue / déambulation
  pressure_risk            INTEGER NOT NULL DEFAULT 0,  -- risque d'escarre
  hydration_target_ml      INTEGER NOT NULL DEFAULT 1500,
  height_cm                REAL,       -- taille (IMC)
  height_source            TEXT,       -- toise, chumlea, declaree
  usual_weight_kg          REAL,       -- poids habituel avant la maladie / à l'entrée
  devices                  TEXT NOT NULL DEFAULT '[]',  -- JSON : lunettes, appareils auditifs, prothèses…
  -- Vie quotidienne
  habits                   TEXT,
  preferences              TEXT,
  wake_time                TEXT,
  bed_time                 TEXT,
  -- Contacts
  doctor_name              TEXT,
  doctor_phone             TEXT,
  trusted_person_name      TEXT,
  trusted_person_relation  TEXT,
  trusted_person_phone     TEXT,
  advance_directives       INTEGER NOT NULL DEFAULT 0,
  advance_directives_place TEXT,
  notes                    TEXT,
  created_at               TEXT NOT NULL,
  updated_at               TEXT NOT NULL,
  archived                 INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_residents_sector ON residents(sector_id);

-- Plan de soins : tâches récurrentes par résident
CREATE TABLE IF NOT EXISTS care_tasks (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
  category    TEXT NOT NULL,
  label       TEXT NOT NULL,
  details     TEXT,
  slot        TEXT NOT NULL CHECK (slot IN ('matin','midi','apres_midi','soir','nuit')),
  time        TEXT,                        -- 'HH:MM' facultatif
  days        TEXT NOT NULL DEFAULT '1111111', -- lundi → dimanche
  active      INTEGER NOT NULL DEFAULT 1,
  created_by  INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_care_tasks_resident ON care_tasks(resident_id);

-- Validation des soins (un enregistrement par tâche et par jour)
CREATE TABLE IF NOT EXISTS care_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id     INTEGER NOT NULL REFERENCES care_tasks(id) ON DELETE CASCADE,
  resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
  date        TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('fait','partiel','refuse','reporte','non_fait')),
  comment     TEXT,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  done_at     TEXT NOT NULL,
  client_uuid TEXT UNIQUE,
  UNIQUE (task_id, date)
);
CREATE INDEX IF NOT EXISTS idx_care_logs_date ON care_logs(date);
CREATE INDEX IF NOT EXISTS idx_care_logs_resident ON care_logs(resident_id, date);

-- Transmissions ciblées (DAR)
CREATE TABLE IF NOT EXISTS transmissions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  resident_id INTEGER REFERENCES residents(id) ON DELETE CASCADE, -- NULL = transmission générale
  user_id     INTEGER NOT NULL REFERENCES users(id),
  category    TEXT NOT NULL,
  target      TEXT NOT NULL,          -- la "cible"
  data        TEXT,                   -- D : données
  action      TEXT,                   -- A : actions
  result      TEXT,                   -- R : résultats
  priority    TEXT NOT NULL DEFAULT 'normale' CHECK (priority IN ('normale','importante','urgente')),
  shift       TEXT,
  created_at  TEXT NOT NULL,
  edited_at   TEXT,
  deleted_at  TEXT,
  deleted_by  INTEGER REFERENCES users(id),
  client_uuid TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_transmissions_resident ON transmissions(resident_id, created_at);
CREATE INDEX IF NOT EXISTS idx_transmissions_created ON transmissions(created_at);

CREATE TABLE IF NOT EXISTS transmission_reads (
  transmission_id INTEGER NOT NULL REFERENCES transmissions(id) ON DELETE CASCADE,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at         TEXT NOT NULL,
  PRIMARY KEY (transmission_id, user_id)
);

-- Observations / surveillances (constantes, repas, hydratation, élimination, sommeil…)
CREATE TABLE IF NOT EXISTS observations (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,
  value       REAL,
  value2      REAL,
  text_value  TEXT,
  measured_at TEXT NOT NULL,
  date        TEXT NOT NULL,          -- jour local de la mesure
  user_id     INTEGER NOT NULL REFERENCES users(id),
  comment     TEXT,
  created_at  TEXT NOT NULL,
  deleted_at  TEXT,
  deleted_by  INTEGER REFERENCES users(id),
  client_uuid TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_obs_resident_type ON observations(resident_id, type, measured_at);
CREATE INDEX IF NOT EXISTS idx_obs_date ON observations(date, type);

-- Alertes
CREATE TABLE IF NOT EXISTS alerts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  resident_id INTEGER REFERENCES residents(id) ON DELETE CASCADE,
  rule_key    TEXT,                   -- clé de déduplication des règles automatiques
  level       TEXT NOT NULL CHECK (level IN ('info','attention','critique')),
  title       TEXT NOT NULL,
  message     TEXT,
  source      TEXT NOT NULL DEFAULT 'regle', -- regle | observation | manuel
  source_id   INTEGER,
  created_by  INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','prise_en_compte','resolue')),
  ack_by      INTEGER REFERENCES users(id),
  ack_at      TEXT,
  resolved_by INTEGER REFERENCES users(id),
  resolved_at TEXT,
  note        TEXT
);
CREATE INDEX IF NOT EXISTS idx_alerts_status ON alerts(status, created_at);
CREATE INDEX IF NOT EXISTS idx_alerts_resident ON alerts(resident_id, status);

-- Événements indésirables (chutes, fausses routes, fugues…)
CREATE TABLE IF NOT EXISTS incidents (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  resident_id      INTEGER REFERENCES residents(id) ON DELETE CASCADE,
  type             TEXT NOT NULL,
  occurred_at      TEXT NOT NULL,
  location         TEXT,
  description      TEXT NOT NULL,
  circumstances    TEXT,
  consequences     TEXT,
  injuries         TEXT,
  witness          TEXT,
  actions_taken    TEXT,
  severity         TEXT NOT NULL DEFAULT 'mineure' CHECK (severity IN ('mineure','moderee','grave')),
  nurse_informed   INTEGER NOT NULL DEFAULT 0,
  doctor_informed  INTEGER NOT NULL DEFAULT 0,
  family_informed  INTEGER NOT NULL DEFAULT 0,
  status           TEXT NOT NULL DEFAULT 'declare' CHECK (status IN ('declare','en_analyse','clos')),
  analysis         TEXT,
  corrective_actions TEXT,
  analyzed_by      INTEGER REFERENCES users(id),
  user_id          INTEGER NOT NULL REFERENCES users(id),
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL,
  deleted_at       TEXT,
  client_uuid      TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_incidents_resident ON incidents(resident_id, occurred_at);

-- Plaies & escarres
CREATE TABLE IF NOT EXISTS wounds (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  resident_id INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,
  location    TEXT NOT NULL,
  stage       INTEGER,
  size        TEXT,
  description TEXT,
  status      TEXT NOT NULL DEFAULT 'ouverte' CHECK (status IN ('ouverte','cicatrisee')),
  opened_at   TEXT NOT NULL,
  closed_at   TEXT,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wounds_resident ON wounds(resident_id, status);

CREATE TABLE IF NOT EXISTS wound_notes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  wound_id   INTEGER NOT NULL REFERENCES wounds(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  stage      INTEGER,
  size       TEXT,
  note       TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Évaluations (échelles : Braden, Norton, Algoplus, MNA-SF…)
CREATE TABLE IF NOT EXISTS assessments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  resident_id    INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
  scale          TEXT NOT NULL,
  answers        TEXT NOT NULL,
  score          REAL NOT NULL,
  interpretation TEXT,
  level          TEXT,
  user_id        INTEGER NOT NULL REFERENCES users(id),
  created_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assessments_resident ON assessments(resident_id, scale, created_at);

-- Planning
CREATE TABLE IF NOT EXISTS schedule (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,
  shift_code TEXT NOT NULL,
  sector_id  INTEGER REFERENCES sectors(id) ON DELETE SET NULL,
  note       TEXT,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, date)
);
CREATE INDEX IF NOT EXISTS idx_schedule_date ON schedule(date);

CREATE TABLE IF NOT EXISTS swap_requests (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  requester_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requester_date  TEXT NOT NULL,
  target_user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_date     TEXT NOT NULL,
  reason          TEXT,
  status          TEXT NOT NULL DEFAULT 'en_attente'
                    CHECK (status IN ('en_attente','acceptee','validee','refusee','annulee')),
  responded_at    TEXT,
  decided_by      INTEGER REFERENCES users(id),
  decided_at      TEXT,
  decision_note   TEXT,
  created_at      TEXT NOT NULL
);

-- Annonces de l'encadrement
CREATE TABLE IF NOT EXISTS announcements (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  priority   TEXT NOT NULL DEFAULT 'normale' CHECK (priority IN ('normale','importante')),
  pinned     INTEGER NOT NULL DEFAULT 0,
  author_id  INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT
);

CREATE TABLE IF NOT EXISTS announcement_reads (
  announcement_id INTEGER NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at         TEXT NOT NULL,
  PRIMARY KEY (announcement_id, user_id)
);

-- Messagerie (canaux d'équipe + messages directs)
CREATE TABLE IF NOT EXISTS channels (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  description TEXT,
  kind        TEXT NOT NULL DEFAULT 'public' CHECK (kind IN ('public','direct')),
  sector_id   INTEGER REFERENCES sectors(id) ON DELETE SET NULL,
  direct_key  TEXT UNIQUE,  -- 'uidA:uidB' pour les messages directs
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS channel_members (
  channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (channel_id, user_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_messages_channel ON messages(channel_id, id);

CREATE TABLE IF NOT EXISTS channel_reads (
  channel_id   INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_id INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (channel_id, user_id)
);

-- Protocoles & fiches techniques
CREATE TABLE IF NOT EXISTS protocols (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  slug       TEXT NOT NULL UNIQUE,
  title      TEXT NOT NULL,
  category   TEXT NOT NULL,
  summary    TEXT,
  content    TEXT NOT NULL,
  version    INTEGER NOT NULL DEFAULT 1,
  published  INTEGER NOT NULL DEFAULT 1,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL
);

-- Attestation de lecture des protocoles (traçabilité qualité)
CREATE TABLE IF NOT EXISTS protocol_acks (
  protocol_id INTEGER NOT NULL REFERENCES protocols(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version     INTEGER NOT NULL,
  acked_at    TEXT NOT NULL,
  PRIMARY KEY (protocol_id, user_id, version)
);

-- Résultats des quiz de formation
CREATE TABLE IF NOT EXISTS quiz_results (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quiz_id    TEXT NOT NULL,
  score      INTEGER NOT NULL,
  total      INTEGER NOT NULL,
  answers    TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Journal d'audit (traçabilité des accès et des modifications)
CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action     TEXT NOT NULL,
  entity     TEXT,
  entity_id  TEXT,
  details    TEXT,
  ip         TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity, entity_id);

-- Notifications push : un abonnement par appareil (navigateur) et par utilisateur
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint        TEXT NOT NULL UNIQUE,
  p256dh          TEXT NOT NULL,
  auth            TEXT NOT NULL,
  device_label    TEXT,
  created_at      TEXT NOT NULL,
  last_success_at TEXT,
  last_error      TEXT,
  fail_count      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id);

-- Secrets techniques générés par l'application (jamais renvoyés par l'API des paramètres)
CREATE TABLE IF NOT EXISTS app_secrets (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Agenda des résidents : consultations, examens, hospitalisations programmées, sorties, visites
CREATE TABLE IF NOT EXISTS appointments (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  resident_id      INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
  kind             TEXT NOT NULL,
  title            TEXT NOT NULL,
  practitioner     TEXT,
  location         TEXT,
  date             TEXT NOT NULL,              -- 'YYYY-MM-DD' (heure locale)
  time             TEXT,                       -- 'HH:MM' ; NULL = toute la journée
  end_date         TEXT,                       -- séjour ou sortie de plusieurs jours
  end_time         TEXT,
  departure_time   TEXT,                       -- départ / prise en charge par le transport
  starts_at        TEXT NOT NULL,              -- ISO UTC (tri)
  transport        TEXT NOT NULL DEFAULT 'aucun',
  transport_booked INTEGER NOT NULL DEFAULT 0,
  escort           TEXT,                       -- accompagnant
  prep             TEXT NOT NULL DEFAULT '{}', -- JSON { élément de préparation: fait }
  notes            TEXT,
  status           TEXT NOT NULL DEFAULT 'prevu' CHECK (status IN ('prevu','fait','annule')),
  outcome          TEXT,                       -- retour, compte rendu
  cancel_reason    TEXT,
  remind_minutes   INTEGER,                    -- rappel N minutes avant le départ (NULL = aucun)
  remind_at        TEXT,                       -- ISO UTC calculé
  reminders        TEXT NOT NULL DEFAULT '{}', -- JSON : rappels déjà envoyés
  series_id        TEXT,
  created_by       INTEGER REFERENCES users(id),
  created_at       TEXT NOT NULL,
  updated_by       INTEGER REFERENCES users(id),
  updated_at       TEXT NOT NULL,
  done_by          INTEGER REFERENCES users(id),
  done_at          TEXT
);
CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(date);
CREATE INDEX IF NOT EXISTS idx_appointments_resident ON appointments(resident_id, date);
CREATE INDEX IF NOT EXISTS idx_appointments_remind ON appointments(status, remind_at);

-- Contentions physiques (recommandations ANAES/HAS 2000) : prescription médicale motivée,
-- réévaluée au moins toutes les 24 h, surveillance programmée et traçée.
CREATE TABLE IF NOT EXISTS restraints (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  resident_id       INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
  type              TEXT NOT NULL,
  details           TEXT,                    -- ex. « 2 barrières, côté fenêtre »
  period            TEXT NOT NULL DEFAULT 'nuit',
  period_details    TEXT,                    -- ex. « de 21 h au lever »
  reason            TEXT NOT NULL,           -- motif : risque justifiant la mesure
  alternatives      TEXT NOT NULL,           -- alternatives essayées
  prescriber        TEXT NOT NULL,           -- médecin prescripteur
  prescribed_at     TEXT NOT NULL,           -- ISO UTC
  validity_hours    INTEGER NOT NULL DEFAULT 24,
  valid_until       TEXT NOT NULL,           -- ISO UTC
  check_minutes     INTEGER NOT NULL DEFAULT 60,  -- contrôle au moins toutes les N minutes
  release_minutes   INTEGER,                 -- détacher / mobiliser au moins toutes les N minutes
  informed_resident INTEGER NOT NULL DEFAULT 0,
  informed_family   INTEGER NOT NULL DEFAULT 0,
  consent_notes     TEXT,
  annex_date        TEXT,                    -- annexe au contrat de séjour (réévaluation tous les 6 mois)
  status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','arretee')),
  applied           INTEGER NOT NULL DEFAULT 0,   -- en place en ce moment
  applied_since     TEXT,
  reminded_at       TEXT,                    -- dernier rappel « surveillance en retard »
  release_reminded_at TEXT,
  stop_reason       TEXT,
  stopped_at        TEXT,
  stopped_by        INTEGER REFERENCES users(id),
  created_by        INTEGER REFERENCES users(id),
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_restraints_resident ON restraints(resident_id, status);

CREATE TABLE IF NOT EXISTS restraint_checks (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  restraint_id INTEGER NOT NULL REFERENCES restraints(id) ON DELETE CASCADE,
  resident_id  INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES users(id),
  checked_at   TEXT NOT NULL,
  items        TEXT NOT NULL DEFAULT '{}',   -- JSON { point de surveillance: conforme / fait }
  anomaly      INTEGER NOT NULL DEFAULT 0,
  comment      TEXT,
  client_uuid  TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS idx_restraint_checks ON restraint_checks(restraint_id, checked_at);

-- Historique : prescription, reconduction, pose, retrait, modification, arrêt
CREATE TABLE IF NOT EXISTS restraint_events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  restraint_id INTEGER NOT NULL REFERENCES restraints(id) ON DELETE CASCADE,
  user_id      INTEGER REFERENCES users(id),
  action       TEXT NOT NULL,
  details      TEXT,
  created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_restraint_events ON restraint_events(restraint_id, created_at);

-- Agenda personnel (abonnement iCalendar) : seule l'empreinte du jeton secret est conservée
CREATE TABLE IF NOT EXISTS calendar_tokens (
  user_id      INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL UNIQUE,
  created_at   TEXT NOT NULL,
  last_used_at TEXT
);

-- Bilans nutritionnels (HAS 2021) : critères cliniques non calculables automatiquement et conclusion
-- Rappels « fin de poste » déjà envoyés (un par agent et par poste)
CREATE TABLE IF NOT EXISTS shift_reminders (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,              -- jour de début du poste
  shift_code TEXT NOT NULL,
  sent_at    TEXT NOT NULL,
  PRIMARY KEY (user_id, date, shift_code)
);

CREATE TABLE IF NOT EXISTS nutrition_assessments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  resident_id    INTEGER NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
  assessed_at    TEXT NOT NULL,           -- jour local du bilan
  grip_kg        REAL,                    -- force de préhension (dynamomètre)
  chair_stand_s  REAL,                    -- 5 levers de chaise, en secondes
  calf_cm        REAL,                    -- tour de mollet
  sarcopenia     INTEGER,                 -- sarcopénie confirmée : 1, 0 ou NULL (non évaluée)
  malabsorption  INTEGER,                 -- absorption réduite (malabsorption / maldigestion)
  pathology      INTEGER,                 -- situation pathologique : aiguë, chronique ou maligne évolutive
  pathology_note TEXT,
  albumin_g_l    REAL,                    -- albuminémie (immunonéphélémétrie ou immunoturbidimétrie)
  conclusion     TEXT NOT NULL CHECK (conclusion IN ('non_denutri','denutrition','denutrition_severe')),
  measures       TEXT NOT NULL DEFAULT '[]',  -- JSON : mesures mises en place
  doctor         TEXT,                    -- médecin ayant posé ou confirmé le diagnostic
  note           TEXT,
  created_by     INTEGER REFERENCES users(id),
  created_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_nutrition_assessments_resident ON nutrition_assessments(resident_id, assessed_at);

-- Relational schema for "Confirma Evento" application
-- Uses PostgreSQL dialect (adjust types for MySQL if needed)

-- USERS: organizers and participants
CREATE TABLE users (
  id TEXT PRIMARY KEY,               -- keep client-side ids; server can generate UUID
  role VARCHAR(16) NOT NULL CHECK (role IN ('organizer','participant')),
  institution TEXT,
  institution_photo_filename TEXT,
  full_name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  birth DATE,
  cpf CHAR(11),                      -- only digits for participants
  password_hash TEXT NOT NULL,       -- store hashed password (bcrypt)
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- EVENTS
CREATE TABLE events (
  id TEXT PRIMARY KEY,
  organizer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  date DATE NOT NULL,
  time TIME NOT NULL,
  format VARCHAR(16) NOT NULL CHECK (format IN ('presencial','online')),
  location TEXT,
  event_photo_filename TEXT,
  code VARCHAR(32) NOT NULL UNIQUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- PRESENCES / ATTENDANCES
CREATE TABLE presences (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  participant_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  cpf CHAR(11),
  birth DATE,
  institution TEXT,
  location TEXT,
  ip_address VARCHAR(45),
  file_filename TEXT,
  file_mime TEXT,
  file_url TEXT,                      -- optional: file stored on server / object storage
  timestamp TIMESTAMP WITH TIME ZONE DEFAULT now(),
  criteria_description TEXT
);

-- Optional: store uploaded files metadata separately
CREATE TABLE files (
  id TEXT PRIMARY KEY,
  original_filename TEXT,
  mime_type TEXT,
  size_bytes BIGINT,
  storage_url TEXT,                   -- URL on server or object storage
  uploaded_by TEXT REFERENCES users(id),
  uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Indexes for common queries
CREATE INDEX idx_events_organizer ON events(organizer_id);
CREATE INDEX idx_presences_event ON presences(event_id);
CREATE INDEX idx_users_username ON users(username);
CREATE INDEX idx_users_cpf ON users(cpf);

-- Example sequences (if you prefer server-side numeric ids)
-- CREATE SEQUENCE users_seq;
-- CREATE SEQUENCE events_seq;
-- CREATE SEQUENCE presences_seq;
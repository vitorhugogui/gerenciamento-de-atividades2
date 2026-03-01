/*
server.js - Example Node.js + Express API server using pg (PostgreSQL)

Usage:
1. Install dependencies:
   npm install express pg cors body-parser

2. Set environment variables (example):
   export PGHOST=localhost
   export PGUSER=youruser
   export PGPASSWORD=yourpassword
   export PGDATABASE=confirma_evento
   export PGPORT=5432
   export PORT=3000

3. Run the server:
   node server.js

This file implements:
- GET /api/data          -> returns combined data { users, events, presences }
- POST /api/data         -> replaces whole DB (protected in real apps)
- POST /api/users        -> inserts a user and returns created row
- POST /api/events       -> inserts an event and returns created row
- POST /api/presences    -> inserts a presence and returns created row

Security note: This example is minimal for demonstration. In production:
- Use parameterized queries (we do below)
- Add authentication/authorization
- Validate and sanitize inputs
- Store passwords hashed (bcrypt) -- this code stores whatever is provided
*/

const express = require("express");
const bodyParser = require("body-parser");
const cors = require("cors");
const { Pool } = require("pg");
const bcrypt = require("bcrypt");

const app = express();
app.use(cors());
app.use(bodyParser.json({ limit: "10mb" }));

// Configure via env vars
const pool = new Pool({
  host: process.env.PGHOST || "localhost",
  user: process.env.PGUSER || "postgres",
  password: process.env.PGPASSWORD || "postgres",
  database: process.env.PGDATABASE || "confirma_evento",
  port: process.env.PGPORT ? Number(process.env.PGPORT) : 5432,
});

// Test DB connection at startup and provide clearer logging if unreachable
(async () => {
  try {
    const client = await pool.connect();
    try {
      await client.query("SELECT 1");
      console.log("Postgres connection successful.");
    } finally {
      client.release();
    }
  } catch (err) {
    console.error("ERROR: Unable to connect to Postgres database. Please verify PGHOST/PGUSER/PGPASSWORD/PGDATABASE/PGPORT.");
    console.error(err);
    // Do not exit; server can still run in demo/offline fallback mode, but developer will see the error.
  }
})();

/*
Helper: run a query and return rows
*/
async function query(text, params) {
  const client = await pool.connect();
  try {
    const res = await client.query(text, params);
    return res;
  } finally {
    client.release();
  }
}

/*
GET /api/data
Return combined data for client bootstrap
*/
app.get("/api/data", async (req, res) => {
  try {
    const usersRes = await query("SELECT * FROM users ORDER BY created_at ASC");
    const eventsRes = await query("SELECT * FROM events ORDER BY date ASC, created_at ASC");
    const presencesRes = await query("SELECT * FROM presences ORDER BY timestamp ASC");

    return res.json({
      users: usersRes.rows,
      events: eventsRes.rows,
      presences: presencesRes.rows,
    });
  } catch (err) {
    console.error("GET /api/data error:", err);
    return res.status(500).json({ error: "Database error" });
  }
});

/*
POST /api/data
Replace entire dataset (useful for syncing from client) - BE CAREFUL in production
This example expects body = { users: [...], events: [...], presences: [...] }
It performs simple transaction: deletes existing and inserts provided rows.
*/
app.post("/api/data", async (req, res) => {
  // Accepts { users: [], events: [], presences: [] }
  // Instead of deleting everything and re-inserting (which can cause accidental
  // data loss when a client with an out-of-date local DB posts), perform safe
  // upserts: insert new rows or update existing rows by id.
  const { users = [], events = [], presences = [] } = req.body || {};
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Upsert users
    for (const u of users) {
      await client.query(
        `INSERT INTO users (id, role, institution, institution_photo_filename, full_name, username, email, birth, cpf, password_hash, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (id) DO UPDATE SET
           role = EXCLUDED.role,
           institution = EXCLUDED.institution,
           institution_photo_filename = EXCLUDED.institution_photo_filename,
           full_name = EXCLUDED.full_name,
           username = EXCLUDED.username,
           email = EXCLUDED.email,
           birth = EXCLUDED.birth,
           cpf = EXCLUDED.cpf,
           password_hash = COALESCE(EXCLUDED.password_hash, users.password_hash),
           created_at = LEAST(users.created_at, EXCLUDED.created_at)`,
        [
          u.id,
          u.role,
          u.institution || null,
          u.institutionPhotoName || u.institution_photo_filename || null,
          u.fullName || u.full_name || null,
          u.username,
          u.email,
          u.birth || null,
          u.cpf || null,
          u.password || u.password_hash || null,
          u.createdAt || u.created_at || new Date().toISOString(),
        ]
      );
    }

    // Upsert events
    for (const e of events) {
      await client.query(
        `INSERT INTO events (id, organizer_id, name, date, time, format, location, event_photo_filename, code, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (id) DO UPDATE SET
           organizer_id = EXCLUDED.organizer_id,
           name = EXCLUDED.name,
           date = EXCLUDED.date,
           time = EXCLUDED.time,
           format = EXCLUDED.format,
           location = EXCLUDED.location,
           event_photo_filename = EXCLUDED.event_photo_filename,
           code = EXCLUDED.code,
           created_at = LEAST(events.created_at, EXCLUDED.created_at)`,
        [
          e.id,
          e.organizerId || e.organizer_id,
          e.name,
          e.date,
          e.time,
          e.format,
          e.location,
          e.eventPhotoName || e.event_photo_filename || null,
          e.code,
          e.createdAt || e.created_at || new Date().toISOString(),
        ]
      );
    }

    // Upsert presences
    for (const p of presences) {
      await client.query(
        `INSERT INTO presences (id, event_id, participant_id, name, cpf, birth, institution, location, ip_address, file_filename, file_mime, file_url, timestamp, criteria_description)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         ON CONFLICT (id) DO UPDATE SET
           event_id = EXCLUDED.event_id,
           participant_id = COALESCE(EXCLUDED.participant_id, presences.participant_id),
           name = EXCLUDED.name,
           cpf = EXCLUDED.cpf,
           birth = EXCLUDED.birth,
           institution = EXCLUDED.institution,
           location = EXCLUDED.location,
           ip_address = COALESCE(EXCLUDED.ip_address, presences.ip_address),
           file_filename = COALESCE(EXCLUDED.file_filename, presences.file_filename),
           file_mime = COALESCE(EXCLUDED.file_mime, presences.file_mime),
           file_url = COALESCE(EXCLUDED.file_url, presences.file_url),
           timestamp = LEAST(presences.timestamp, EXCLUDED.timestamp),
           criteria_description = COALESCE(EXCLUDED.criteria_description, presences.criteria_description)`,
        [
          p.id,
          p.eventId || p.event_id,
          p.participantId || p.participant_id || null,
          p.name,
          p.cpf || null,
          p.birth || null,
          p.institution || null,
          p.location || null,
          p.ip || p.ip_address || null,
          p.fileName || p.file_filename || null,
          p.fileType || p.file_mime || null,
          p.fileData || p.file_url || null,
          p.timestamp || new Date().toISOString(),
          p.criteriaDescription || p.criteria_description || null,
        ]
      );
    }

    await client.query("COMMIT");
    return res.json({ ok: true });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("POST /api/data error (upsert):", err);
    return res.status(500).json({ error: "Failed to save data" });
  } finally {
    client.release();
  }
});

/*
POST /api/users
Create a single user and return inserted row
*/
app.post("/api/users", async (req, res) => {
  const u = req.body;
  if (!u || !u.id || !u.username) return res.status(400).json({ error: "Invalid user" });
  try {
    // hash provided password before storing
    const plainPwd = u.password || u.password_hash || "";
    const passwordHash = plainPwd ? await bcrypt.hash(plainPwd, 10) : null;

    const q = `INSERT INTO users (id, role, institution, institution_photo_filename, full_name, username, email, birth, cpf, password_hash, created_at)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id, role, institution, institution_photo_filename, full_name, username, email, birth, cpf, created_at`;
    const params = [
      u.id,
      u.role,
      u.institution || null,
      u.institutionPhotoName || u.institution_photo_filename || null,
      u.fullName || u.full_name || null,
      u.username,
      u.email,
      u.birth || null,
      u.cpf || null,
      passwordHash,
      u.createdAt || u.created_at || new Date().toISOString(),
    ];
    const result = await query(q, params);
    return res.json(result.rows[0]);
  } catch (err) {
    console.error("POST /api/users error:", err);
    return res.status(500).json({ error: "Failed to create user" });
  }
});

/*
POST /api/events
Create a single event and return inserted row
*/
app.post("/api/events", async (req, res) => {
  const e = req.body;
  if (!e || !e.id || !e.organizerId) return res.status(400).json({ error: "Invalid event" });
  try {
    const q = `INSERT INTO events (id, organizer_id, name, date, time, format, location, event_photo_filename, code, created_at)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`;
    const params = [
      e.id,
      e.organizerId,
      e.name,
      e.date,
      e.time,
      e.format,
      e.location || null,
      e.eventPhotoName || e.event_photo_filename || null,
      e.code,
      e.createdAt || e.created_at || new Date().toISOString(),
    ];
    const result = await query(q, params);
    return res.json(result.rows[0]);
  } catch (err) {
    console.error("POST /api/events error:", err);
    return res.status(500).json({ error: "Failed to create event" });
  }
});

/*
POST /api/presences
Create a presence and return inserted row
*/
app.post("/api/presences", async (req, res) => {
  const p = req.body;
  if (!p || !p.id || !p.eventId) return res.status(400).json({ error: "Invalid presence" });

  // Normalize CPF for comparison if provided
  const incomingCpf = p.cpf ? String(p.cpf).replace(/\D/g, "") : null;
  const incomingParticipantId = p.participantId || null;

  try {
    // Check for duplicate presence: same event AND (same participant_id OR same cpf)
    const dupQuery = `
      SELECT id FROM presences
      WHERE event_id = $1
      AND (
        ($2 IS NOT NULL AND participant_id = $2)
        OR ($3 IS NOT NULL AND cpf = $3)
      )
      LIMIT 1
    `;
    const dupRes = await query(dupQuery, [p.eventId, incomingParticipantId, incomingCpf]);
    if (dupRes.rows && dupRes.rows.length > 0) {
      return res.status(409).json({ error: "Duplicate presence: participant already registered for this event" });
    }

    const q = `INSERT INTO presences (id, event_id, participant_id, name, cpf, birth, institution, location, ip_address, file_filename, file_mime, file_url, timestamp, criteria_description)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`;
    const params = [
      p.id,
      p.eventId,
      incomingParticipantId,
      p.name,
      incomingCpf || null,
      p.birth || null,
      p.institution || null,
      p.location || null,
      p.ip || p.ip_address || null,
      p.fileName || p.file_filename || null,
      p.fileType || p.file_mime || null,
      p.fileData || p.file_url || null,
      p.timestamp || new Date().toISOString(),
      p.criteriaDescription || p.criteria_description || null,
    ];
    const result = await query(q, params);
    return res.json(result.rows[0]);
  } catch (err) {
    console.error("POST /api/presences error:", err);
    return res.status(500).json({ error: "Failed to create presence" });
  }
});

/*
Authentication endpoint:
- Accepts { username, password, role } and verifies credentials.
- Returns user row (without password_hash) on success.
*/
app.post("/api/auth", async (req, res) => {
  try {
    const { username, password, role } = req.body || {};
    if (!username || !password) return res.status(400).json({ error: "Missing credentials" });

    const q = "SELECT * FROM users WHERE username = $1" + (role ? " AND role = $2" : "");
    const params = role ? [username, role] : [username];
    const result = await query(q, params);
    const user = result.rows[0];
    if (!user) return res.status(401).json({ error: "Invalid credentials" });

    // compare hashed password
    const storedHash = user.password_hash || user.password || null;
    if (!storedHash) return res.status(401).json({ error: "Invalid credentials" });

    const match = await bcrypt.compare(password, storedHash);
    if (!match) return res.status(401).json({ error: "Invalid credentials" });

    // remove sensitive field before returning
    const { password_hash, ...safeUser } = user;
    return res.json(safeUser);
  } catch (err) {
    console.error("POST /api/auth error:", err);
    return res.status(500).json({ error: "Authentication error" });
  }
});

// Health check
app.get("/api/health", (req, res) => res.json({ ok: true }));

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
app.listen(PORT, () => {
  console.log(`API server listening on port ${PORT}`);
});
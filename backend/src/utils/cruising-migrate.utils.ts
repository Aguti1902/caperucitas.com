import prisma from '../lib/prisma';

let ready = false;

/**
 * Tablas de Cruising (se crean al arrancar si no existen; no tocan nada más).
 * Identidad anónima: cada dispositivo tiene un token secreto; aquí solo se
 * guarda su huella (hash). No se guardan fotos, fecha de nacimiento ni chats.
 */
export async function ensureCruisingSchema(): Promise<void> {
  if (ready) return;
  const statements = [
    `CREATE TABLE IF NOT EXISTS cruising_sessions (
      token_hash TEXT PRIMARY KEY,
      public_id TEXT NOT NULL,
      nickname TEXT NOT NULL,
      age_band TEXT NOT NULL,
      role TEXT,
      mode TEXT NOT NULL DEFAULT 'individual',
      description TEXT,
      lat DOUBLE PRECISION,
      lng DOUBLE PRECISION,
      approx_lat DOUBLE PRECISION,
      approx_lng DOUBLE PRECISION,
      offset_lat DOUBLE PRECISION NOT NULL DEFAULT 0,
      offset_lng DOUBLE PRECISION NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      ip_hash TEXT,
      started_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_heartbeat TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_sync TIMESTAMP(3),
      ended_at TIMESTAMP(3),
      end_reason TEXT
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS cruising_sessions_public_id_key ON cruising_sessions(public_id)`,
    `CREATE INDEX IF NOT EXISTS cruising_sessions_active_idx ON cruising_sessions(status, approx_lat, approx_lng)`,
    `CREATE TABLE IF NOT EXISTS cruising_exact_requests (
      id TEXT PRIMARY KEY,
      from_hash TEXT NOT NULL,
      to_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      responded_at TIMESTAMP(3),
      expires_at TIMESTAMP(3) NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS cruising_exact_from_idx ON cruising_exact_requests(from_hash, status)`,
    `CREATE INDEX IF NOT EXISTS cruising_exact_to_idx ON cruising_exact_requests(to_hash, status)`,
    `CREATE TABLE IF NOT EXISTS cruising_blocks (
      blocker_hash TEXT NOT NULL,
      blocked_hash TEXT NOT NULL,
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (blocker_hash, blocked_hash)
    )`,
    `CREATE TABLE IF NOT EXISTS cruising_reports (
      id TEXT PRIMARY KEY,
      reporter_hash TEXT NOT NULL,
      reported_hash TEXT NOT NULL,
      reported_nickname TEXT,
      reported_description TEXT,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE INDEX IF NOT EXISTS cruising_reports_status_idx ON cruising_reports(status, created_at)`,
    `CREATE TABLE IF NOT EXISTS cruising_bans (
      ban_key TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      reason TEXT,
      created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
  ];
  for (const sql of statements) await prisma.$executeRawUnsafe(sql);
  ready = true;
}

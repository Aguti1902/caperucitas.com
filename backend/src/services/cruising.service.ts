/**
 * Cruising: mapa de hombres conectados en un radio fijo de 20 km.
 *
 * Privacidad:
 *  - Cada sesión tiene un desplazamiento aleatorio (250-600 m) fijo mientras dura,
 *    y la posición pública se redondea a una cuadrícula (~110 m). Así, consultar
 *    muchas veces o desde varios sitios no permite calcular la posición real.
 *  - La posición exacta solo se envía a la otra persona tras aceptar los dos, dura
 *    30 minutos como máximo y se revoca al desconectar o con PÁNICO.
 *  - Al desconectar se borran las coordenadas guardadas.
 */
import { createHash, randomBytes, randomUUID } from 'crypto';
import prisma from '../lib/prisma';
import { ensureCruisingSchema } from '../utils/cruising-migrate.utils';

export const RADIUS_KM = 20;
export const INACTIVITY_MINUTES = 15;
export const EXACT_SHARE_MINUTES = 30;
export const REQUEST_PENDING_MINUTES = 5;
const GRID_DEG = 0.001; // ~110 m
const MIN_SYNC_MS = 3000;

export class CruisingError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

// ---------- utilidades ----------

export function hashToken(token: string): string {
  return createHash('sha256').update(`cruising:${token}`).digest('hex');
}

export function hashIp(ip: string | undefined): string | null {
  if (!ip) return null;
  const salt = process.env.JWT_SECRET || process.env.JWT_ACCESS_SECRET || 'cruising';
  return createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 32);
}

function newToken(): string {
  return randomBytes(32).toString('hex');
}

function newPublicId(): string {
  return randomBytes(9).toString('base64url');
}

function isValidCoord(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function randomOffset(lat: number): { offsetLat: number; offsetLng: number } {
  const distM = 250 + Math.random() * 350;
  const bearing = Math.random() * 2 * Math.PI;
  const dLat = (distM * Math.cos(bearing)) / 111_320;
  const dLng = (distM * Math.sin(bearing)) / (111_320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  return { offsetLat: dLat, offsetLng: dLng };
}

function approxOf(lat: number, lng: number, offsetLat: number, offsetLng: number) {
  return {
    approxLat: Math.round((lat + offsetLat) / GRID_DEG) * GRID_DEG,
    approxLng: Math.round((lng + offsetLng) / GRID_DEG) * GRID_DEG,
  };
}

function roundDistance(km: number): string {
  if (km < 1) return 'menos de 1 km';
  if (km < 10) return `~${Math.round(km)} km`;
  return `~${Math.round(km / 5) * 5} km`;
}

const CONTACT_PATTERNS = [
  /\d[\d\s.\-]{6,}\d/, // teléfonos
  /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i, // emails
  /(https?:\/\/|www\.)/i,
  /\b[a-z0-9-]+\.(com|es|net|org|me|io|app)\b/i,
  /@[a-z0-9_]{3,}/i, // @usuario
  /\b(whats?app|wasap|telegram|insta(gram)?|snap(chat)?|tlf|telf|movil|móvil)\b/i,
];

function cleanText(value: unknown, max: number, field: string, required: boolean): string | null {
  const s = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (!s) {
    if (required) throw new CruisingError(`Falta ${field}.`);
    return null;
  }
  if (s.length > max) throw new CruisingError(`${field} puede tener como máximo ${max} caracteres.`);
  if (CONTACT_PATTERNS.some((re) => re.test(s))) {
    throw new CruisingError(`No pongas teléfonos, emails, enlaces ni redes sociales en ${field.toLowerCase()}.`);
  }
  return s;
}

function ageFromBirthDate(raw: unknown): number {
  const s = typeof raw === 'string' ? raw : '';
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new CruisingError('Indica tu fecha de nacimiento.');
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const birth = new Date(Date.UTC(y, mo - 1, d));
  if (Number.isNaN(birth.getTime()) || birth.getUTCMonth() !== mo - 1) throw new CruisingError('Fecha de nacimiento no válida.');
  const now = new Date();
  let age = now.getUTCFullYear() - y;
  if (now.getUTCMonth() < mo - 1 || (now.getUTCMonth() === mo - 1 && now.getUTCDate() < d)) age--;
  if (age > 99 || age < 0) throw new CruisingError('Fecha de nacimiento no válida.');
  return age;
}

// ---------- acceso a datos ----------

type SessionRow = {
  token_hash: string;
  public_id: string;
  nickname: string;
  age_band: string;
  role: string | null;
  mode: string;
  description: string | null;
  lat: number | null;
  lng: number | null;
  approx_lat: number | null;
  approx_lng: number | null;
  offset_lat: number;
  offset_lng: number;
  status: string;
  last_sync: Date | null;
};

async function getActiveSession(tokenHash: string): Promise<SessionRow | null> {
  const rows = await prisma.$queryRawUnsafe<SessionRow[]>(
    `SELECT * FROM cruising_sessions
     WHERE token_hash = $1 AND status = 'active'
       AND last_heartbeat > NOW() - ($2 || ' minutes')::interval`,
    tokenHash,
    String(INACTIVITY_MINUTES)
  );
  return rows[0] || null;
}

async function isBanned(tokenHash: string): Promise<boolean> {
  const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(
    `SELECT COUNT(*)::int AS n FROM cruising_bans WHERE ban_key = $1`,
    tokenHash
  );
  return (rows[0]?.n || 0) > 0;
}

/** Máx. 40 conexiones nuevas por hora desde la misma red (evita abusos con muchos dispositivos falsos). */
async function assertActivationRate(ipHash: string | null, tokenHash: string) {
  if (!ipHash) return;
  const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(
    `SELECT COUNT(*)::int AS n FROM cruising_sessions
     WHERE ip_hash = $1 AND token_hash <> $2 AND started_at > NOW() - interval '1 hour'`,
    ipHash,
    tokenHash
  );
  if ((rows[0]?.n || 0) >= 40) throw new CruisingError('Demasiadas conexiones desde esta red. Inténtalo más tarde.', 429);
}

/** Cierra la sesión, borra coordenadas y revoca permisos de ubicación exacta. */
export async function endSession(tokenHash: string, reason: string): Promise<void> {
  await prisma.$executeRawUnsafe(
    `UPDATE cruising_sessions
     SET status = 'ended', ended_at = NOW(), end_reason = $2,
         lat = NULL, lng = NULL, approx_lat = NULL, approx_lng = NULL
     WHERE token_hash = $1 AND status = 'active'`,
    tokenHash,
    reason
  );
  await prisma.$executeRawUnsafe(
    `UPDATE cruising_exact_requests SET status = 'revoked', responded_at = COALESCE(responded_at, NOW())
     WHERE (from_hash = $1 OR to_hash = $1) AND status IN ('pending', 'accepted')`,
    tokenHash
  );
}

/** Caduca sesiones sin actividad (15 min) y permisos vencidos. Se ejecuta cada minuto. */
export async function expireCruising(): Promise<void> {
  await ensureCruisingSchema();
  const stale = await prisma.$queryRawUnsafe<{ token_hash: string }[]>(
    `SELECT token_hash FROM cruising_sessions
     WHERE status = 'active' AND last_heartbeat <= NOW() - ($1 || ' minutes')::interval`,
    String(INACTIVITY_MINUTES)
  );
  for (const s of stale) await endSession(s.token_hash, 'inactividad');
  await prisma.$executeRawUnsafe(
    `UPDATE cruising_exact_requests SET status = 'expired'
     WHERE status IN ('pending', 'accepted') AND expires_at <= NOW()`
  );
  // Limpieza: solicitudes antiguas y sesiones cerradas hace más de 7 días
  await prisma.$executeRawUnsafe(`DELETE FROM cruising_exact_requests WHERE created_at < NOW() - interval '2 days'`);
  await prisma.$executeRawUnsafe(
    `DELETE FROM cruising_sessions WHERE status = 'ended' AND ended_at < NOW() - interval '7 days'`
  );
}

// ---------- casos de uso ----------

export interface ActivateInput {
  token?: string;
  nickname: unknown;
  birthDate: unknown;
  mode: unknown;
  role: unknown;
  description: unknown;
  lat: unknown;
  lng: unknown;
  confirmMale: unknown;
  consentMap: unknown;
}

export async function activate(input: ActivateInput, ip: string | undefined) {
  await ensureCruisingSchema();
  if (input.confirmMale !== true) throw new CruisingError('Cruising es solo para hombres mayores de 18 años.');
  if (input.consentMap !== true) throw new CruisingError('Debes aceptar aparecer en el mapa para continuar.');

  const age = ageFromBirthDate(input.birthDate);
  if (age < 18) throw new CruisingError('Cruising es solo para mayores de 18 años.', 403);
  const ageBand = age <= 40 ? '18-40' : '41-99';

  const mode = input.mode === 'party' ? 'party' : 'individual';
  const role = mode === 'party' ? null : ['activo', 'pasivo', 'versatil'].includes(String(input.role)) ? String(input.role) : null;
  if (mode === 'individual' && !role) throw new CruisingError('Elige tu rol: activo, pasivo o versátil.');

  const nickname = cleanText(input.nickname, 20, 'El apodo', true)!;
  if (nickname.length < 2) throw new CruisingError('El apodo debe tener al menos 2 caracteres.');
  const description = cleanText(input.description, 50, 'La descripción', mode === 'party');

  if (!isValidCoord(input.lat, input.lng)) throw new CruisingError('Necesitamos tu ubicación para mostrarte el mapa.');
  const lat = input.lat as number;
  const lng = input.lng as number;

  const token = typeof input.token === 'string' && /^[a-f0-9]{64}$/.test(input.token) ? input.token : newToken();
  const tokenHash = hashToken(token);
  const ipHash = hashIp(ip);
  if (await isBanned(tokenHash)) throw new CruisingError('Tu acceso a Cruising está bloqueado por incumplir las normas.', 403);
  await assertActivationRate(ipHash, tokenHash);

  // Nueva conexión = nuevo identificador público y nuevo desplazamiento aleatorio
  await endSession(tokenHash, 'reconexion');
  const publicId = newPublicId();
  const { offsetLat, offsetLng } = randomOffset(lat);
  const { approxLat, approxLng } = approxOf(lat, lng, offsetLat, offsetLng);

  await prisma.$executeRawUnsafe(
    `INSERT INTO cruising_sessions
       (token_hash, public_id, nickname, age_band, role, mode, description, lat, lng, approx_lat, approx_lng,
        offset_lat, offset_lng, status, ip_hash, started_at, last_heartbeat, last_sync, ended_at, end_reason)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'active',$14,NOW(),NOW(),NULL,NULL,NULL)
     ON CONFLICT (token_hash) DO UPDATE SET
       public_id = EXCLUDED.public_id, nickname = EXCLUDED.nickname, age_band = EXCLUDED.age_band,
       role = EXCLUDED.role, mode = EXCLUDED.mode, description = EXCLUDED.description,
       lat = EXCLUDED.lat, lng = EXCLUDED.lng, approx_lat = EXCLUDED.approx_lat, approx_lng = EXCLUDED.approx_lng,
       offset_lat = EXCLUDED.offset_lat, offset_lng = EXCLUDED.offset_lng, status = 'active',
       ip_hash = EXCLUDED.ip_hash, started_at = NOW(), last_heartbeat = NOW(), last_sync = NULL,
       ended_at = NULL, end_reason = NULL`,
    tokenHash,
    publicId,
    nickname,
    ageBand,
    role,
    mode,
    description,
    lat,
    lng,
    approxLat,
    approxLng,
    offsetLat,
    offsetLng,
    ipHash
  );

  return { token, ...(await sync(token, lat, lng, true)) };
}

async function requireSession(token: unknown): Promise<SessionRow> {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw new CruisingError('No estás conectado.', 401);
  await ensureCruisingSchema();
  const s = await getActiveSession(hashToken(token));
  if (!s) throw new CruisingError('Tu conexión ha caducado. Vuelve a activar Cruising.', 401);
  return s;
}

/** Latido + posición + estado del mapa. El navegador lo llama cada ~20 s. */
export async function sync(token: unknown, lat: unknown, lng: unknown, skipRateLimit = false) {
  const me = await requireSession(token);

  if (!skipRateLimit) {
    // Comprobación en la base de datos (evita líos de zonas horarias)
    const recent = await prisma.$queryRawUnsafe<{ n: number }[]>(
      `SELECT COUNT(*)::int AS n FROM cruising_sessions
       WHERE token_hash = $1 AND last_sync > NOW() - ($2 || ' milliseconds')::interval`,
      me.token_hash,
      String(MIN_SYNC_MS)
    );
    if ((recent[0]?.n || 0) > 0) throw new CruisingError('Demasiadas peticiones, espera unos segundos.', 429);
  }

  let myLat = me.lat as number;
  let myLng = me.lng as number;
  if (isValidCoord(lat, lng)) {
    myLat = lat as number;
    myLng = lng as number;
  }
  const { approxLat, approxLng } = approxOf(myLat, myLng, me.offset_lat, me.offset_lng);
  await prisma.$executeRawUnsafe(
    `UPDATE cruising_sessions SET lat = $2, lng = $3, approx_lat = $4, approx_lng = $5,
       last_heartbeat = NOW(), last_sync = NOW()
     WHERE token_hash = $1 AND status = 'active'`,
    me.token_hash,
    myLat,
    myLng,
    approxLat,
    approxLng
  );

  // Candidatos en un cuadrado de ~20 km y después filtro exacto por distancia
  const dLat = RADIUS_KM / 111;
  const dLng = RADIUS_KM / (111 * Math.max(0.2, Math.cos((myLat * Math.PI) / 180)));
  const others = await prisma.$queryRawUnsafe<SessionRow[]>(
    `SELECT s.* FROM cruising_sessions s
     WHERE s.status = 'active'
       AND s.token_hash <> $1
       AND s.last_heartbeat > NOW() - ($6 || ' minutes')::interval
       AND s.approx_lat BETWEEN $2 AND $3 AND s.approx_lng BETWEEN $4 AND $5
       AND NOT EXISTS (SELECT 1 FROM cruising_blocks b
                       WHERE (b.blocker_hash = $1 AND b.blocked_hash = s.token_hash)
                          OR (b.blocker_hash = s.token_hash AND b.blocked_hash = $1))
       AND NOT EXISTS (SELECT 1 FROM cruising_bans x WHERE x.ban_key = s.token_hash)
     LIMIT 500`,
    me.token_hash,
    myLat - dLat,
    myLat + dLat,
    myLng - dLng,
    myLng + dLng,
    String(INACTIVITY_MINUTES)
  );

  // Permisos de ubicación exacta aceptados y vigentes (en ambos sentidos)
  const accepted = await prisma.$queryRawUnsafe<{ id: string; from_hash: string; to_hash: string; expires_at: Date; mins_left: number }[]>(
    `SELECT id, from_hash, to_hash, expires_at,
            GREATEST(1, CEIL(EXTRACT(EPOCH FROM (expires_at - NOW())) / 60))::int AS mins_left
     FROM cruising_exact_requests
     WHERE status = 'accepted' AND expires_at > NOW() AND (from_hash = $1 OR to_hash = $1)`,
    me.token_hash
  );
  const sharedWith = new Map<string, { requestId: string; expiresAt: Date; minutesLeft: number }>();
  for (const a of accepted) {
    const other = a.from_hash === me.token_hash ? a.to_hash : a.from_hash;
    sharedWith.set(other, { requestId: a.id, expiresAt: a.expires_at, minutesLeft: a.mins_left });
  }

  const byHash = new Map<string, SessionRow>();
  const markers = others
    .filter((o) => o.approx_lat != null && o.approx_lng != null)
    .map((o) => {
      byHash.set(o.token_hash, o);
      const km = haversineKm(myLat, myLng, o.approx_lat!, o.approx_lng!);
      const share = sharedWith.get(o.token_hash);
      return {
        km,
        marker: {
          id: o.public_id,
          nickname: o.nickname,
          ageBand: o.age_band,
          role: o.role,
          mode: o.mode,
          description: o.description,
          lat: o.approx_lat,
          lng: o.approx_lng,
          distance: roundDistance(km),
          exact:
            share && o.lat != null
              ? { lat: o.lat, lng: o.lng, requestId: share.requestId, expiresAt: share.expiresAt, minutesLeft: share.minutesLeft }
              : null,
        },
      };
    })
    .filter((m) => m.km <= RADIUS_KM)
    .sort((a, b) => a.km - b.km)
    .map((m) => m.marker);

  // Solicitudes recibidas pendientes
  const incomingRows = await prisma.$queryRawUnsafe<{ id: string; from_hash: string; created_at: Date }[]>(
    `SELECT id, from_hash, created_at FROM cruising_exact_requests
     WHERE to_hash = $1 AND status = 'pending' AND expires_at > NOW()
     ORDER BY created_at ASC LIMIT 10`,
    me.token_hash
  );
  const incoming = incomingRows
    .map((r) => {
      const from = byHash.get(r.from_hash);
      if (!from) return null; // fuera de radio, bloqueado o desconectado
      return {
        requestId: r.id,
        fromId: from.public_id,
        nickname: from.nickname,
        ageBand: from.age_band,
        role: from.role,
        mode: from.mode,
        distance: roundDistance(haversineKm(myLat, myLng, from.approx_lat!, from.approx_lng!)),
      };
    })
    .filter(Boolean);

  // Mis solicitudes enviadas (último estado por persona)
  const outgoingRows = await prisma.$queryRawUnsafe<{ id: string; to_hash: string; status: string; expires_at: Date }[]>(
    `SELECT DISTINCT ON (to_hash) id, to_hash, status, expires_at FROM cruising_exact_requests
     WHERE from_hash = $1 AND created_at > NOW() - interval '1 hour'
     ORDER BY to_hash, created_at DESC`,
    me.token_hash
  );
  const outgoing = outgoingRows
    .map((r) => {
      const to = byHash.get(r.to_hash);
      return to ? { requestId: r.id, toId: to.public_id, status: r.status, expiresAt: r.expires_at } : null;
    })
    .filter(Boolean);

  return {
    me: {
      id: me.public_id,
      nickname: me.nickname,
      ageBand: me.age_band,
      role: me.role,
      mode: me.mode,
      description: me.description,
      approx: { lat: approxLat, lng: approxLng },
    },
    radiusKm: RADIUS_KM,
    markers,
    incoming,
    outgoing,
    serverTime: new Date().toISOString(),
  };
}

export async function disconnect(token: unknown, panic: boolean) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return;
  await ensureCruisingSchema();
  await endSession(hashToken(token), panic ? 'panico' : 'desconexion');
}

async function sessionByPublicId(publicId: unknown): Promise<SessionRow> {
  if (typeof publicId !== 'string' || publicId.length > 40) throw new CruisingError('Usuario no encontrado.', 404);
  const rows = await prisma.$queryRawUnsafe<SessionRow[]>(
    `SELECT * FROM cruising_sessions WHERE public_id = $1 AND status = 'active'
       AND last_heartbeat > NOW() - ($2 || ' minutes')::interval`,
    publicId,
    String(INACTIVITY_MINUTES)
  );
  if (!rows[0]) throw new CruisingError('Este usuario ya no está conectado.', 404);
  return rows[0];
}

async function assertNotBlocked(a: string, b: string) {
  const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(
    `SELECT COUNT(*)::int AS n FROM cruising_blocks
     WHERE (blocker_hash = $1 AND blocked_hash = $2) OR (blocker_hash = $2 AND blocked_hash = $1)`,
    a,
    b
  );
  if ((rows[0]?.n || 0) > 0) throw new CruisingError('Este usuario ya no está disponible.', 404);
}

export async function requestExact(token: unknown, toPublicId: unknown) {
  const me = await requireSession(token);
  const other = await sessionByPublicId(toPublicId);
  if (other.token_hash === me.token_hash) throw new CruisingError('No puedes enviarte una solicitud a ti mismo.');
  await assertNotBlocked(me.token_hash, other.token_hash);
  if (me.lat == null || other.approx_lat == null || haversineKm(me.lat, me.lng!, other.approx_lat, other.approx_lng!) > RADIUS_KM) {
    throw new CruisingError('Este usuario está fuera de tu radio de 20 km.');
  }

  const recent = await prisma.$queryRawUnsafe<{ n: number }[]>(
    `SELECT COUNT(*)::int AS n FROM cruising_exact_requests WHERE from_hash = $1 AND created_at > NOW() - interval '10 minutes'`,
    me.token_hash
  );
  if ((recent[0]?.n || 0) >= 10) throw new CruisingError('Has enviado muchas solicitudes. Espera unos minutos.', 429);

  const open = await prisma.$queryRawUnsafe<{ id: string; status: string }[]>(
    `SELECT id, status FROM cruising_exact_requests
     WHERE ((from_hash = $1 AND to_hash = $2) OR (from_hash = $2 AND to_hash = $1))
       AND status IN ('pending', 'accepted') AND expires_at > NOW()`,
    me.token_hash,
    other.token_hash
  );
  if (open.length > 0) return { requestId: open[0].id, status: open[0].status };

  const id = randomUUID();
  await prisma.$executeRawUnsafe(
    `INSERT INTO cruising_exact_requests (id, from_hash, to_hash, status, created_at, expires_at)
     VALUES ($1, $2, $3, 'pending', NOW(), NOW() + ($4 || ' minutes')::interval)`,
    id,
    me.token_hash,
    other.token_hash,
    String(REQUEST_PENDING_MINUTES)
  );
  return { requestId: id, status: 'pending' };
}

export async function respondExact(token: unknown, requestId: unknown, accept: boolean) {
  const me = await requireSession(token);
  if (typeof requestId !== 'string') throw new CruisingError('Solicitud no válida.');
  const rows = await prisma.$queryRawUnsafe<{ id: string; from_hash: string }[]>(
    `SELECT id, from_hash FROM cruising_exact_requests
     WHERE id = $1 AND to_hash = $2 AND status = 'pending' AND expires_at > NOW()`,
    requestId,
    me.token_hash
  );
  if (!rows[0]) throw new CruisingError('La solicitud ya no está disponible.', 404);
  if (accept) {
    const from = await getActiveSession(rows[0].from_hash);
    if (!from) throw new CruisingError('Este usuario ya no está conectado.', 404);
    await prisma.$executeRawUnsafe(
      `UPDATE cruising_exact_requests SET status = 'accepted', responded_at = NOW(),
         expires_at = NOW() + ($2 || ' minutes')::interval
       WHERE id = $1`,
      requestId,
      String(EXACT_SHARE_MINUTES)
    );
  } else {
    await prisma.$executeRawUnsafe(
      `UPDATE cruising_exact_requests SET status = 'rejected', responded_at = NOW() WHERE id = $1`,
      requestId
    );
  }
  return { ok: true };
}

export async function revokeExact(token: unknown, requestId: unknown) {
  const me = await requireSession(token);
  if (typeof requestId !== 'string') throw new CruisingError('Solicitud no válida.');
  await prisma.$executeRawUnsafe(
    `UPDATE cruising_exact_requests SET status = 'revoked', responded_at = COALESCE(responded_at, NOW())
     WHERE id = $1 AND (from_hash = $2 OR to_hash = $2) AND status IN ('pending', 'accepted')`,
    requestId,
    me.token_hash
  );
  return { ok: true };
}

export async function block(token: unknown, publicId: unknown) {
  const me = await requireSession(token);
  const other = await sessionByPublicId(publicId);
  await prisma.$executeRawUnsafe(
    `INSERT INTO cruising_blocks (blocker_hash, blocked_hash) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
    me.token_hash,
    other.token_hash
  );
  await prisma.$executeRawUnsafe(
    `UPDATE cruising_exact_requests SET status = 'revoked', responded_at = COALESCE(responded_at, NOW())
     WHERE ((from_hash = $1 AND to_hash = $2) OR (from_hash = $2 AND to_hash = $1)) AND status IN ('pending', 'accepted')`,
    me.token_hash,
    other.token_hash
  );
  return { ok: true };
}

const REPORT_REASONS = ['acoso', 'menor', 'datos_personales', 'falso', 'actividad_ilegal', 'otro'];

export async function report(token: unknown, publicId: unknown, reason: unknown) {
  const me = await requireSession(token);
  const other = await sessionByPublicId(publicId);
  const r = REPORT_REASONS.includes(String(reason)) ? String(reason) : 'otro';
  await prisma.$executeRawUnsafe(
    `INSERT INTO cruising_reports (id, reporter_hash, reported_hash, reported_nickname, reported_description, reason)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    randomUUID(),
    me.token_hash,
    other.token_hash,
    other.nickname,
    other.description,
    r
  );
  // Quien denuncia deja de ver al denunciado
  await block(token, publicId);
  return { ok: true };
}

/** Público: cuántos hombres hay conectados ahora en toda España (para animar a entrar). */
export async function publicStats() {
  await ensureCruisingSchema();
  const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(
    `SELECT COUNT(*)::int AS n FROM cruising_sessions WHERE status = 'active'
       AND last_heartbeat > NOW() - ($1 || ' minutes')::interval`,
    String(INACTIVITY_MINUTES)
  );
  return { online: rows[0]?.n || 0 };
}

// ---------- moderación (panel admin) ----------

export async function adminOverview() {
  await ensureCruisingSchema();
  const [online] = await prisma.$queryRawUnsafe<{ online: number; parties: number }[]>(
    `SELECT COUNT(*)::int AS online, COUNT(*) FILTER (WHERE mode = 'party')::int AS parties
     FROM cruising_sessions WHERE status = 'active' AND last_heartbeat > NOW() - ($1 || ' minutes')::interval`,
    String(INACTIVITY_MINUTES)
  );
  const [today] = await prisma.$queryRawUnsafe<{ n: number }[]>(
    `SELECT COUNT(*)::int AS n FROM cruising_sessions WHERE started_at > NOW() - interval '24 hours'`
  );
  const reports = await prisma.$queryRawUnsafe<any[]>(
    `SELECT r.id, r.reported_nickname, r.reported_description, r.reason, r.status, r.created_at,
            (SELECT COUNT(*)::int FROM cruising_reports r2 WHERE r2.reported_hash = r.reported_hash) AS total_reports,
            EXISTS (SELECT 1 FROM cruising_bans b WHERE b.ban_key = r.reported_hash) AS banned
     FROM cruising_reports r
     ORDER BY (r.status = 'pending') DESC, r.created_at DESC
     LIMIT 200`
  );
  const [bans] = await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT COUNT(*)::int AS n FROM cruising_bans`);
  return {
    online: online?.online || 0,
    parties: online?.parties || 0,
    sessionsLast24h: today?.n || 0,
    bans: bans?.n || 0,
    reports: reports.map((r) => ({
      id: r.id,
      nickname: r.reported_nickname,
      description: r.reported_description,
      reason: r.reason,
      status: r.status,
      createdAt: r.created_at,
      totalReports: r.total_reports,
      banned: r.banned,
    })),
  };
}

export async function adminBanFromReport(reportId: string) {
  await ensureCruisingSchema();
  const rows = await prisma.$queryRawUnsafe<{ reported_hash: string }[]>(
    `SELECT reported_hash FROM cruising_reports WHERE id = $1`,
    reportId
  );
  if (!rows[0]) throw new CruisingError('Denuncia no encontrada.', 404);
  const hash = rows[0].reported_hash;
  await prisma.$executeRawUnsafe(
    `INSERT INTO cruising_bans (ban_key, kind, reason) VALUES ($1, 'device', 'denuncia') ON CONFLICT DO NOTHING`,
    hash
  );
  await endSession(hash, 'expulsado');
  await prisma.$executeRawUnsafe(
    `UPDATE cruising_reports SET status = 'resolved' WHERE reported_hash = $1 AND status = 'pending'`,
    hash
  );
  return { ok: true };
}

export async function adminDismissReport(reportId: string) {
  await ensureCruisingSchema();
  await prisma.$executeRawUnsafe(`UPDATE cruising_reports SET status = 'dismissed' WHERE id = $1`, reportId);
  return { ok: true };
}

export async function adminUnbanFromReport(reportId: string) {
  await ensureCruisingSchema();
  const rows = await prisma.$queryRawUnsafe<{ reported_hash: string }[]>(
    `SELECT reported_hash FROM cruising_reports WHERE id = $1`,
    reportId
  );
  if (!rows[0]) throw new CruisingError('Denuncia no encontrada.', 404);
  await prisma.$executeRawUnsafe(`DELETE FROM cruising_bans WHERE ban_key = $1`, rows[0].reported_hash);
  return { ok: true };
}

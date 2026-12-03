import axios from 'axios'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api'
const http = axios.create({ baseURL: `${API_URL}/cruising`, timeout: 15000 })

const TOKEN_KEY = 'cap_cruising_token'
const PREFS_KEY = 'cap_cruising_prefs'

export type CruisingRole = 'activo' | 'pasivo' | 'versatil'
export type CruisingMode = 'individual' | 'party'
export type AgeBand = '18-40' | '41-99'

export interface CruisingMarker {
  id: string
  nickname: string
  ageBand: AgeBand
  role: CruisingRole | null
  mode: CruisingMode
  description: string | null
  lat: number
  lng: number
  distance: string
  exact: { lat: number; lng: number; requestId: string; expiresAt: string; minutesLeft: number } | null
}

export interface CruisingIncoming {
  requestId: string
  fromId: string
  nickname: string
  ageBand: AgeBand
  role: CruisingRole | null
  mode: CruisingMode
  distance: string
}

export interface CruisingOutgoing {
  requestId: string
  toId: string
  status: 'pending' | 'accepted' | 'rejected' | 'revoked' | 'expired'
  expiresAt: string
}

export interface CruisingState {
  me: {
    id: string
    nickname: string
    ageBand: AgeBand
    role: CruisingRole | null
    mode: CruisingMode
    description: string | null
    approx: { lat: number; lng: number }
  }
  radiusKm: number
  markers: CruisingMarker[]
  incoming: CruisingIncoming[]
  outgoing: CruisingOutgoing[]
  serverTime: string
}

export interface CruisingPrefs {
  nickname: string
  ageBand: AgeBand | ''
  role: CruisingRole | ''
  mode: CruisingMode
  description: string
}

/** Aviso que la portada de Cruising muestra tras desconectar (PÁNICO, caducidad…). */
const NOTICE_KEY = 'cap_cruising_notice'
export function setNotice(msg: string) {
  try {
    sessionStorage.setItem(NOTICE_KEY, msg)
  } catch {
    /* ignorar */
  }
}
export function takeNotice(): string {
  try {
    const m = sessionStorage.getItem(NOTICE_KEY) || ''
    sessionStorage.removeItem(NOTICE_KEY)
    return m
  } catch {
    return ''
  }
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function safeSet(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    /* sin almacenamiento */
  }
}

export const getToken = () => safeGet(TOKEN_KEY)
export const setToken = (t: string | null) => safeSet(TOKEN_KEY, t)

export function getPrefs(): Partial<CruisingPrefs> {
  try {
    return JSON.parse(safeGet(PREFS_KEY) || '{}')
  } catch {
    return {}
  }
}
export const savePrefs = (p: CruisingPrefs) => safeSet(PREFS_KEY, JSON.stringify(p))

export function errorText(err: any, fallback = 'Ha ocurrido un error. Inténtalo de nuevo.'): string {
  return err?.response?.data?.error || fallback
}
export const isSessionLost = (err: any) => err?.response?.status === 401

export async function activate(body: {
  nickname: string
  ageBand: AgeBand
  mode: CruisingMode
  role: CruisingRole | null
  description: string
  lat: number
  lng: number
  confirmMale: boolean
  consentMap: boolean
}): Promise<CruisingState & { token: string }> {
  const { data } = await http.post('/activate', { ...body, token: getToken() })
  setToken(data.token)
  return data
}

export async function sync(lat?: number, lng?: number): Promise<CruisingState> {
  const { data } = await http.post('/sync', { token: getToken(), lat, lng })
  return data
}

/** Desconectar / PÁNICO. Usa sendBeacon si se cierra la página. */
export async function disconnect(panic = false) {
  const token = getToken()
  if (!token) return
  await http.post('/disconnect', { token, panic })
}

/** Al cerrar la pestaña: avisar al servidor aunque la página se esté cerrando. */
export function disconnectOnClose() {
  const token = getToken()
  if (!token) return
  try {
    fetch(`${API_URL}/cruising/disconnect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, panic: false }),
      keepalive: true,
    }).catch(() => {})
  } catch {
    /* ignorar */
  }
}

export const requestExact = (toId: string) => http.post('/exact/request', { token: getToken(), toId }).then((r) => r.data)
export const respondExact = (requestId: string, accept: boolean) =>
  http.post('/exact/respond', { token: getToken(), requestId, accept }).then((r) => r.data)
export const revokeExact = (requestId: string) => http.post('/exact/revoke', { token: getToken(), requestId }).then((r) => r.data)
export const blockUser = (id: string) => http.post('/block', { token: getToken(), id }).then((r) => r.data)
export const reportUser = (id: string, reason: string) => http.post('/report', { token: getToken(), id, reason }).then((r) => r.data)
export const getStats = (): Promise<{ online: number }> => http.get('/stats').then((r) => r.data)

// ---- Colores (mitad izquierda: edad · mitad derecha: rol · naranja: Sex Party) ----
export const AGE_COLORS: Record<AgeBand, string> = { '18-40': '#ffffff', '41-99': '#111111' }
export const ROLE_COLORS: Record<CruisingRole, string> = { activo: '#e11d48', pasivo: '#2563eb', versatil: '#16a34a' }
export const PARTY_COLOR = '#f97316'
export const ROLE_LABEL: Record<CruisingRole, string> = { activo: 'Activo', pasivo: 'Pasivo', versatil: 'Versátil' }

export function directionsUrl(lat: number, lng: number) {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(5)},${lng.toFixed(5)}&travelmode=walking`
}

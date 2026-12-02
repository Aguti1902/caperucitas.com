import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  MapPin,
  AlertTriangle,
  Navigation,
  Crosshair,
  Ban,
  Flag,
  X,
  Power,
  Info,
  Users,
  Check,
  Clock,
} from 'lucide-react'
import SeoHead from '@/components/common/SeoHead'
import CruisingMap, { markerSvg } from '@/components/cruising/CruisingMap'
import CruisingLegend from '@/components/cruising/CruisingLegend'
import * as api from '@/services/cruising.api'
import type { CruisingMarker, CruisingMode, CruisingRole, CruisingState } from '@/services/cruising.api'

const SYNC_MS = 20_000

type GeoState = 'idle' | 'asking' | 'ok' | 'denied' | 'unavailable'

const REPORT_REASONS: { id: string; label: string }[] = [
  { id: 'acoso', label: 'Acoso o comportamiento abusivo' },
  { id: 'menor', label: 'Parece menor de edad' },
  { id: 'datos_personales', label: 'Publica datos personales' },
  { id: 'falso', label: 'Perfil falso o suplantación' },
  { id: 'actividad_ilegal', label: 'Actividad ilegal' },
  { id: 'otro', label: 'Otro motivo' },
]

function describe(m: { ageBand: string; role: CruisingRole | null; mode: CruisingMode }) {
  if (m.mode === 'party') return 'Sex Party'
  return `${m.ageBand} años · ${m.role ? api.ROLE_LABEL[m.role] : ''}`
}

export default function CruisingMapPage() {
  const navigate = useNavigate()
  const prefs = useMemo(() => api.getPrefs(), [])

  // ---------- formulario ----------
  const [nickname, setNickname] = useState(prefs.nickname || '')
  const [birthDate, setBirthDate] = useState('')
  const [mode, setMode] = useState<CruisingMode>(prefs.mode || 'individual')
  const [role, setRole] = useState<CruisingRole | ''>(prefs.role || '')
  const [description, setDescription] = useState(prefs.description || '')
  const [confirmMale, setConfirmMale] = useState(false)
  const [consentMap, setConsentMap] = useState(false)
  const [formError, setFormError] = useState('')
  const [activating, setActivating] = useState(false)

  // ---------- estado de la conexión ----------
  const [state, setState] = useState<CruisingState | null>(null)
  const [checking, setChecking] = useState(true)
  const [geo, setGeo] = useState<GeoState>('idle')
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(null)
  const positionRef = useRef(position)
  positionRef.current = position
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [toast, setToast] = useState('')
  const [showLegend, setShowLegend] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [panicDone, setPanicDone] = useState(false)
  const watchRef = useRef<number | null>(null)
  const [handledRequests, setHandledRequests] = useState<string[]>([])
  // Se incrementa al desconectar: respuestas que lleguen tarde se ignoran (no vuelve a aparecer el mapa)
  const epochRef = useRef(0)

  const flash = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(''), 3500)
  }

  const stopGeo = () => {
    if (watchRef.current != null && navigator.geolocation) navigator.geolocation.clearWatch(watchRef.current)
    watchRef.current = null
  }

  const startGeo = useCallback((): Promise<{ lat: number; lng: number }> => {
    return new Promise((resolve, reject) => {
      if (!('geolocation' in navigator)) {
        setGeo('unavailable')
        return reject(new Error('unavailable'))
      }
      setGeo('asking')
      let resolved = false
      stopGeo()
      watchRef.current = navigator.geolocation.watchPosition(
        (p) => {
          const pos = { lat: p.coords.latitude, lng: p.coords.longitude }
          setPosition(pos)
          setGeo('ok')
          if (!resolved) {
            resolved = true
            resolve(pos)
          }
        },
        (err) => {
          // Permiso retirado: nunca seguir publicando una posición antigua
          setGeo(err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable')
          if (!resolved) {
            resolved = true
            reject(err)
          } else if (err.code === err.PERMISSION_DENIED) {
            epochRef.current += 1
            api.disconnect(false).catch(() => {})
            setState(null)
          }
        },
        { enableHighAccuracy: true, maximumAge: 30_000, timeout: 20_000 }
      )
    })
  }, [])

  const handleLost = useCallback((err: any) => {
    if (api.isSessionLost(err)) {
      setState(null)
      setSelectedId(null)
      stopGeo()
      flash('Tu conexión ha terminado. Vuelve a activar Cruising cuando quieras.')
      return true
    }
    return false
  }, [])

  const doSync = useCallback(async () => {
    const pos = positionRef.current
    const epoch = epochRef.current
    try {
      const s = await api.sync(pos?.lat, pos?.lng)
      if (epoch !== epochRef.current) return
      setState(s)
    } catch (err: any) {
      if (handleLost(err)) return
      if (err?.response?.status !== 429) console.warn('Cruising sync:', err?.message)
    }
  }, [handleLost])

  // Al entrar: si había una conexión activa en este dispositivo, retomarla
  useEffect(() => {
    let cancelled = false
    const token = api.getToken()
    if (!token) {
      setChecking(false)
      return
    }
    api
      .sync()
      .then(async (s) => {
        if (cancelled) return
        setState(s)
        try {
          await startGeo()
        } catch {
          /* se gestiona con el aviso de GPS */
        }
      })
      .catch(() => {})
      .finally(() => !cancelled && setChecking(false))
    return () => {
      cancelled = true
    }
  }, [startGeo])

  // Latido periódico mientras estoy conectado
  const connected = !!state
  useEffect(() => {
    if (!connected) return
    const t = window.setInterval(doSync, SYNC_MS)
    const onVisible = () => document.visibilityState === 'visible' && doSync()
    const onClose = () => api.disconnectOnClose()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pagehide', onClose)
    return () => {
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pagehide', onClose)
    }
  }, [connected, doSync])

  useEffect(() => () => stopGeo(), [])

  // ---------- acciones ----------
  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError('')
    if (!confirmMale) return setFormError('Confirma que eres un hombre mayor de 18 años.')
    if (!birthDate) return setFormError('Indica tu fecha de nacimiento.')
    if (!consentMap) return setFormError('Acepta aparecer en el mapa para continuar.')
    if (mode === 'individual' && !role) return setFormError('Elige tu rol.')
    if (mode === 'party' && !description.trim()) return setFormError('Describe brevemente la Sex Party.')
    setActivating(true)
    try {
      let pos = positionRef.current
      if (!pos || geo !== 'ok') {
        try {
          pos = await startGeo()
        } catch {
          setFormError('Necesitamos tu ubicación para mostrarte el mapa. Activa el permiso de ubicación en tu navegador.')
          return
        }
      }
      const s = await api.activate({
        nickname: nickname.trim(),
        birthDate,
        mode,
        role: mode === 'party' ? null : (role as CruisingRole),
        description: description.trim(),
        lat: pos.lat,
        lng: pos.lng,
        confirmMale,
        consentMap,
      })
      api.savePrefs({ nickname: nickname.trim(), role, mode, description: description.trim() })
      epochRef.current += 1
      setState(s)
      setPanicDone(false)
    } catch (err) {
      setFormError(api.errorText(err))
    } finally {
      setActivating(false)
    }
  }

  const handleDisconnect = async (panic: boolean) => {
    // Primero quitamos todo de la pantalla; el aviso al servidor va a la vez
    epochRef.current += 1
    const p = api.disconnect(panic).catch(() => {})
    stopGeo()
    setState(null)
    setSelectedId(null)
    setPosition(null)
    if (panic) {
      setPanicDone(true)
    } else {
      flash('Te has desconectado. Ya no apareces en el mapa.')
    }
    await p
  }

  const selected = state?.markers.find((m) => m.id === selectedId) || null
  const outgoingFor = (id: string) => state?.outgoing.find((o) => o.toId === id) || null

  const withSync = async (fn: () => Promise<unknown>, okMsg?: string) => {
    try {
      await fn()
      if (okMsg) flash(okMsg)
      await new Promise((r) => setTimeout(r, 3100)) // el servidor limita a 1 consulta cada 3 s
      await doSync()
    } catch (err) {
      if (!handleLost(err)) flash(api.errorText(err))
    }
  }

  const openDirections = (m: CruisingMarker) => {
    if (m.exact) {
      window.open(api.directionsUrl(m.exact.lat, m.exact.lng), '_blank', 'noopener')
      return
    }
    if (window.confirm('La ruta te llevará a la ZONA APROXIMADA de esta persona, no a su posición exacta. ¿Continuar?')) {
      window.open(api.directionsUrl(m.lat, m.lng), '_blank', 'noopener')
    }
  }

  // Comparticiones exactas activas (para mostrar el aviso con el tiempo restante)
  const activeShares = (state?.markers || []).filter((m) => m.exact)
  const incoming = state?.incoming?.find((r) => !handledRequests.includes(r.requestId)) || null

  // ---------- render ----------
  if (checking) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-red-600/30 border-t-red-600 rounded-full animate-spin" />
      </div>
    )
  }

  if (!state) {
    return (
      <div className="min-h-screen bg-gray-950 text-white">
        <SeoHead
          title="Activar Cruising | Caperucitas.com"
          description="Activa Cruising y aparece en el mapa de hombres conectados cerca de ti."
          canonical="https://www.caperucitas.com/cruising/mapa"
          noindex
        />
        <div className="max-w-lg mx-auto px-4 py-6">
          <div className="flex items-center justify-between mb-4">
            <button onClick={() => navigate('/cruising')} className="text-gray-400 hover:text-white text-sm">
              ← Volver
            </button>
            <Link to="/cruising" className="text-gray-400 hover:text-white text-sm flex items-center gap-1">
              <Info className="w-4 h-4" /> Cómo funciona
            </Link>
          </div>

          {panicDone && (
            <div className="mb-4 rounded-xl border border-green-600 bg-green-900/30 p-3 text-green-300 text-sm flex items-center gap-2">
              <Check className="w-5 h-5" /> Desconectado. Ya no apareces en el mapa y se han retirado los permisos de ubicación.
            </div>
          )}
          {toast && <div className="mb-4 rounded-xl border border-gray-700 bg-gray-900 p-3 text-gray-200 text-sm">{toast}</div>}

          <div className="rounded-2xl bg-gray-900 border border-gray-800 p-5 text-center mb-5">
            <h1 className="text-3xl font-black tracking-wide">CRUISING</h1>
            <p className="text-gray-400 mt-1">Encuentra hombres cerca de ti</p>
          </div>

          <form onSubmit={handleActivate} className="space-y-5">
            <div>
              <label className="block text-sm font-semibold text-gray-300 mb-2">Modalidad</label>
              <div className="grid grid-cols-2 gap-2">
                {(['individual', 'party'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={`py-3 rounded-xl font-bold border ${
                      mode === m
                        ? m === 'party'
                          ? 'bg-orange-500 border-orange-400 text-white'
                          : 'bg-red-600 border-red-500 text-white'
                        : 'bg-gray-900 border-gray-700 text-gray-300'
                    }`}
                  >
                    {m === 'party' ? 'Sex Party' : 'Individual'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-300 mb-2">Apodo *</label>
              <input
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                maxLength={20}
                required
                placeholder="Ej: Lobo, Discreto…"
                className="w-full rounded-xl bg-gray-900 border border-gray-700 focus:border-red-500 outline-none p-3"
              />
              <p className="text-gray-500 text-xs mt-1">No pongas tu nombre real ni teléfonos.</p>
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-300 mb-2">Fecha de nacimiento *</label>
              <input
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                max={new Date(Date.now() - 18 * 365.25 * 86400000).toISOString().slice(0, 10)}
                required
                className="w-full rounded-xl bg-gray-900 border border-gray-700 focus:border-red-500 outline-none p-3 [color-scheme:dark]"
              />
              <p className="text-gray-500 text-xs mt-1">
                No la guardamos: solo la usamos para comprobar tu edad y mostrar tu intervalo (18–40 o 41–99).
              </p>
            </div>

            {mode === 'individual' && (
              <div>
                <label className="block text-sm font-semibold text-gray-300 mb-2">Rol *</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['activo', 'pasivo', 'versatil'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRole(r)}
                      className={`py-3 rounded-xl font-bold border-2 ${role === r ? 'text-white' : 'text-gray-300 border-gray-700 bg-gray-900'}`}
                      style={role === r ? { background: api.ROLE_COLORS[r], borderColor: api.ROLE_COLORS[r] } : undefined}
                    >
                      {api.ROLE_LABEL[r]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-semibold text-gray-300 mb-2">
                {mode === 'party' ? 'Descripción de la fiesta *' : 'Descripción (opcional)'}
              </label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={50}
                placeholder={mode === 'party' ? 'Ej: Fiesta tranquila, hasta las 2' : 'Ej: Discreto, con sitio'}
                className="w-full rounded-xl bg-gray-900 border border-gray-700 focus:border-red-500 outline-none p-3"
              />
              <p className="text-gray-500 text-xs mt-1 text-right">{description.length}/50</p>
              {mode === 'party' && (
                <p className="text-orange-300 text-xs">No publiques la dirección exacta: solo se muestra una zona aproximada.</p>
              )}
            </div>

            <div className="space-y-3 rounded-xl border border-gray-800 bg-gray-900/60 p-4">
              <label className="flex items-start gap-3 text-sm cursor-pointer">
                <input type="checkbox" checked={confirmMale} onChange={(e) => setConfirmMale(e.target.checked)} className="mt-1" />
                <span>Soy un hombre mayor de 18 años y acepto las normas de Cruising.</span>
              </label>
              <label className="flex items-start gap-3 text-sm cursor-pointer">
                <input type="checkbox" checked={consentMap} onChange={(e) => setConsentMap(e.target.checked)} className="mt-1" />
                <span>
                  Acepto aparecer en el mapa con una <strong>ubicación aproximada</strong> mientras esté conectado. Mi posición exacta
                  solo se compartirá si yo lo acepto.
                </span>
              </label>
            </div>

            {(geo === 'denied' || geo === 'unavailable') && (
              <div className="rounded-xl border border-amber-600 bg-amber-900/20 p-3 text-amber-300 text-sm">
                {geo === 'denied'
                  ? 'Has bloqueado la ubicación. Actívala en los ajustes del navegador para este sitio y vuelve a intentarlo.'
                  : 'No hemos podido obtener tu ubicación. Revisa que el GPS esté activado.'}
              </div>
            )}
            {formError && (
              <div className="rounded-xl border border-red-600 bg-red-900/20 p-3 text-red-300 text-sm flex gap-2">
                <AlertTriangle className="w-5 h-5 flex-shrink-0" /> {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={activating}
              className="w-full rounded-2xl bg-[#b91c3a] hover:bg-[#cc1f40] disabled:opacity-60 py-5 flex flex-col items-center gap-1"
            >
              <MapPin className="w-7 h-7" />
              <span className="text-2xl font-black">{activating ? 'CONECTANDO…' : 'ACTIVAR CRUISING'}</span>
              <span className="text-sm text-white/90">Conectarme y aparecer en el mapa</span>
            </button>
            <p className="text-center text-gray-400 text-xs">Tu ubicación solo estará disponible mientras estés conectado.</p>
          </form>
        </div>
      </div>
    )
  }

  // ---------- mapa ----------
  return (
    <div className="fixed inset-0 bg-gray-950 text-white overflow-hidden">
      <SeoHead
        title="Cruising · Mapa | Caperucitas.com"
        description="Mapa de hombres conectados cerca de ti."
        canonical="https://www.caperucitas.com/cruising/mapa"
        noindex
      />
      <CruisingMap myPosition={position} radiusKm={state.radiusKm} markers={state.markers} onSelect={setSelectedId} />

      {/* Barra superior */}
      <div className="absolute top-0 inset-x-0 z-[500] p-2 flex items-start justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto rounded-xl bg-black/80 backdrop-blur px-3 py-2 text-sm">
          <div className="flex items-center gap-2 font-bold">
            <span dangerouslySetInnerHTML={{ __html: markerSvg(state.me, 22) }} />
            {state.me.nickname}
          </div>
          <div className="text-gray-400 text-xs flex items-center gap-1">
            <Users className="w-3 h-3" /> {state.markers.length} conectados en 20 km
          </div>
        </div>
        <div className="pointer-events-auto flex flex-col gap-2 items-end mr-12">
          <button
            onClick={() => handleDisconnect(true)}
            className="rounded-xl bg-red-600 hover:bg-red-500 active:scale-95 border-2 border-white px-4 py-2.5 font-black text-sm shadow-xl flex items-center gap-1.5"
            aria-label="Pánico: desconectar inmediatamente"
          >
            <AlertTriangle className="w-4 h-4" /> PÁNICO
          </button>
        </div>
      </div>

      {/* Avisos */}
      {geo === 'denied' && (
        <div className="absolute top-20 inset-x-2 z-[500] rounded-xl bg-amber-600/95 p-3 text-sm font-semibold">
          Has retirado el permiso de ubicación: ya no se publica tu posición.
        </div>
      )}
      {state.markers.length === 0 && !selected && (
        <div className="absolute top-20 inset-x-4 z-[400] mx-auto max-w-sm rounded-xl bg-black/80 p-3 text-center text-sm text-gray-200">
          Ahora mismo no hay nadie conectado cerca. Quédate conectado: aparecerán en cuanto se conecten.
        </div>
      )}
      {toast && (
        <div className="absolute top-20 inset-x-4 z-[600] mx-auto max-w-sm rounded-xl bg-gray-900/95 border border-gray-700 p-3 text-center text-sm">
          {toast}
        </div>
      )}

      {/* Barra inferior */}
      <div className="absolute bottom-0 inset-x-0 z-[500] p-2 space-y-2">
        {activeShares.length > 0 && !selected && (
          <div className="rounded-xl bg-yellow-500 text-gray-900 px-3 py-2 text-sm font-semibold flex items-center justify-between gap-2">
            <span>
              Compartiendo ubicación exacta con {activeShares.map((m) => m.nickname).join(', ')} (
              {activeShares[0].exact!.minutesLeft} min)
            </span>
            <button
              onClick={() => withSync(() => Promise.all(activeShares.map((m) => api.revokeExact(m.exact!.requestId))), 'Has dejado de compartir tu ubicación exacta.')}
              className="bg-gray-900 text-white rounded-lg px-2 py-1 text-xs"
            >
              Dejar de compartir
            </button>
          </div>
        )}
        <div className="flex gap-2">
          <button
            onClick={() => setShowLegend((v) => !v)}
            className="rounded-xl bg-black/80 px-3 py-3 text-sm font-semibold flex items-center gap-1"
          >
            <Info className="w-4 h-4" /> Colores
          </button>
          <button
            onClick={() => handleDisconnect(false)}
            className="flex-1 rounded-xl bg-gray-800 hover:bg-gray-700 px-3 py-3 text-sm font-bold flex items-center justify-center gap-2"
          >
            <Power className="w-4 h-4" /> Desconectar
          </button>
        </div>
      </div>

      {showLegend && (
        <div className="absolute bottom-20 left-2 z-[600] rounded-xl bg-black/90 border border-gray-700 p-4">
          <CruisingLegend compact />
        </div>
      )}

      {/* Ficha del marcador */}
      {selected && (
        <div className="absolute bottom-0 inset-x-0 z-[700] rounded-t-3xl bg-gray-900 border-t border-gray-700 p-5 pb-6 shadow-2xl max-w-lg mx-auto">
          <button onClick={() => { setSelectedId(null); setReporting(false) }} className="absolute top-3 right-3 text-gray-400 hover:text-white" aria-label="Cerrar">
            <X className="w-6 h-6" />
          </button>
          <div className="flex items-center gap-3 mb-3">
            <span dangerouslySetInnerHTML={{ __html: markerSvg(selected, 44, !!selected.exact) }} />
            <div>
              <p className="font-black text-lg">{selected.nickname}</p>
              <p className={`text-sm ${selected.mode === 'party' ? 'text-orange-400 font-bold' : 'text-gray-300'}`}>{describe(selected)}</p>
            </div>
            <span className="ml-auto text-gray-400 text-sm flex items-center gap-1">
              <MapPin className="w-4 h-4" /> {selected.distance}
            </span>
          </div>
          {selected.description && <p className="text-gray-200 mb-4">“{selected.description}”</p>}

          {reporting ? (
            <div className="space-y-2">
              <p className="text-sm font-semibold mb-1">¿Por qué lo denuncias?</p>
              {REPORT_REASONS.map((r) => (
                <button
                  key={r.id}
                  onClick={() =>
                    withSync(async () => {
                      await api.reportUser(selected.id, r.id)
                      setSelectedId(null)
                      setReporting(false)
                    }, 'Denuncia enviada. Ya no verás a este usuario.')
                  }
                  className="w-full text-left rounded-xl bg-gray-800 hover:bg-gray-700 px-4 py-3 text-sm"
                >
                  {r.label}
                </button>
              ))}
              <button onClick={() => setReporting(false)} className="w-full text-gray-400 text-sm py-2">
                Cancelar
              </button>
            </div>
          ) : (
            <>
              <button
                onClick={() => openDirections(selected)}
                className="w-full rounded-xl bg-blue-600 hover:bg-blue-500 py-3 font-black flex items-center justify-center gap-2 mb-2"
              >
                <Navigation className="w-5 h-5" /> CÓMO LLEGAR {selected.exact ? '(exacta)' : '(zona aproximada)'}
              </button>

              {(() => {
                if (selected.exact) {
                  return (
                    <div className="rounded-xl bg-yellow-500/15 border border-yellow-500 p-3 mb-2 text-sm">
                      <p className="text-yellow-300 font-semibold flex items-center gap-1">
                        <Crosshair className="w-4 h-4" /> Ubicación exacta compartida ({selected.exact.minutesLeft} min)
                      </p>
                      <button
                        onClick={() => withSync(() => api.revokeExact(selected.exact!.requestId), 'Has dejado de compartir la ubicación exacta.')}
                        className="mt-2 text-xs underline text-yellow-200"
                      >
                        Dejar de compartir
                      </button>
                    </div>
                  )
                }
                const out = outgoingFor(selected.id)
                if (out?.status === 'pending') {
                  return (
                    <div className="rounded-xl bg-gray-800 p-3 mb-2 text-sm text-gray-300 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1">
                        <Clock className="w-4 h-4" /> Solicitud enviada. Esperando respuesta…
                      </span>
                      <button onClick={() => withSync(() => api.revokeExact(out.requestId))} className="text-xs underline">
                        Cancelar
                      </button>
                    </div>
                  )
                }
                return (
                  <>
                    {out && (out.status === 'rejected' || out.status === 'expired') && (
                      <p className="text-gray-500 text-xs mb-1 text-center">
                        {out.status === 'rejected' ? 'No ha aceptado compartir su ubicación exacta.' : 'La solicitud anterior caducó.'}
                      </p>
                    )}
                    <button
                      onClick={() => withSync(() => api.requestExact(selected.id), 'Solicitud enviada.')}
                      className="w-full rounded-xl bg-gray-800 hover:bg-gray-700 py-3 font-bold flex items-center justify-center gap-2 mb-2"
                    >
                      <Crosshair className="w-5 h-5" /> SOLICITAR UBICACIÓN EXACTA
                    </button>
                  </>
                )
              })()}

              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => {
                    if (window.confirm(`¿Bloquear a ${selected.nickname}? Dejaréis de veros en el mapa.`)) {
                      withSync(async () => {
                        await api.blockUser(selected.id)
                        setSelectedId(null)
                      }, 'Usuario bloqueado.')
                    }
                  }}
                  className="flex-1 rounded-xl bg-gray-800 hover:bg-gray-700 py-2.5 text-sm flex items-center justify-center gap-1 text-gray-300"
                >
                  <Ban className="w-4 h-4" /> Bloquear
                </button>
                <button
                  onClick={() => setReporting(true)}
                  className="flex-1 rounded-xl bg-gray-800 hover:bg-gray-700 py-2.5 text-sm flex items-center justify-center gap-1 text-gray-300"
                >
                  <Flag className="w-4 h-4" /> Denunciar
                </button>
              </div>
              <p className="text-gray-500 text-[11px] text-center mt-3">
                La posición del mapa es aproximada. Nunca se muestra la exacta sin que los dos lo aceptéis.
              </p>
            </>
          )}
        </div>
      )}

      {/* Solicitud recibida: solo ACEPTAR o RECHAZAR, sin chat */}
      {incoming && (
        <div className="absolute inset-0 z-[800] bg-black/70 flex items-end sm:items-center justify-center p-3">
          <div className="w-full max-w-sm rounded-2xl bg-gray-900 border border-gray-700 p-5">
            <div className="flex items-center gap-3 mb-3">
              <span dangerouslySetInnerHTML={{ __html: markerSvg(incoming, 44) }} />
              <div>
                <p className="font-black">{incoming.nickname}</p>
                <p className="text-gray-400 text-sm">
                  {describe(incoming)} · {incoming.distance}
                </p>
              </div>
            </div>
            <p className="text-gray-200 text-sm mb-4">
              Quiere <strong>intercambiar la ubicación exacta</strong> contigo durante 30 minutos. Si aceptas, los dos veréis la posición real
              del otro. Puedes retirarla cuando quieras.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  setHandledRequests((h) => [...h, incoming.requestId])
                  withSync(() => api.respondExact(incoming.requestId, false))
                }}
                className="rounded-xl bg-gray-800 hover:bg-gray-700 py-3 font-bold"
              >
                RECHAZAR
              </button>
              <button
                onClick={() => {
                  setHandledRequests((h) => [...h, incoming.requestId])
                  withSync(() => api.respondExact(incoming.requestId, true), 'Ubicación exacta compartida durante 30 min.')
                }}
                className="rounded-xl bg-green-600 hover:bg-green-500 py-3 font-bold"
              >
                ACEPTAR
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

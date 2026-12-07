import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Check, MapPin } from 'lucide-react'
import StaticPageSeo from '@/components/common/StaticPageSeo'
import CruisingStartingBlock from '@/components/cruising/CruisingStartingBlock'
import * as api from '@/services/cruising.api'
import type { AgeBand, CruisingMode, CruisingRole } from '@/services/cruising.api'

const FOREST = '#14321f'

type Choice = CruisingRole | 'party'

const ROLE_CHOICES: { id: Choice; label: string; color: string }[] = [
  { id: 'activo', label: 'Activo', color: api.ROLE_COLORS.activo },
  { id: 'pasivo', label: 'Pasivo', color: api.ROLE_COLORS.pasivo },
  { id: 'versatil', label: 'Versátil', color: api.ROLE_COLORS.versatil },
  { id: 'party', label: 'Sex Party', color: api.PARTY_COLOR },
]

function getPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('unavailable'))
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (err) => reject(err),
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 30_000 }
    )
  })
}

/** Portada de Cruising: ficha obligatoria + ENTRAR. La información de debajo la enviará el cliente. */
export default function CruisingInfoPage() {
  const navigate = useNavigate()
  const prefs = useMemo(() => api.getPrefs(), [])
  const [nickname, setNickname] = useState(prefs.nickname || '')
  const [ageBand, setAgeBand] = useState<AgeBand | ''>(prefs.ageBand || '')
  const [choice, setChoice] = useState<Choice | ''>(prefs.mode === 'party' ? 'party' : prefs.role || '')
  const [description, setDescription] = useState(prefs.description || '')
  const [confirmMale, setConfirmMale] = useState(false)
  const [consentMap, setConsentMap] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [entering, setEntering] = useState(false)
  const [online, setOnline] = useState<number | null>(null)
  const [activeNick, setActiveNick] = useState<string | null>(null)

  useEffect(() => {
    setNotice(api.takeNotice())
    api.getStats().then((s) => setOnline(s.online)).catch(() => {})
    if (api.getToken()) {
      api
        .sync()
        .then((s) => setActiveNick(s.me.nickname))
        .catch(() => {})
    }
  }, [])

  const handleEnter = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!nickname.trim()) return setError('Escribe tu apodo.')
    if (!ageBand) return setError('Elige tu edad.')
    if (!choice) return setError('Elige tu rol o Sex Party.')
    if (!description.trim()) return setError('Escribe una breve descripción.')
    if (!confirmMale) return setError('Confirma que eres un hombre mayor de 18 años.')
    if (!consentMap) return setError('Acepta aparecer en el mapa con tu ubicación aproximada.')

    setEntering(true)
    try {
      let pos: { lat: number; lng: number }
      try {
        pos = await getPosition()
      } catch (err: any) {
        setError(
          err?.code === 1
            ? 'Has bloqueado la ubicación. Actívala en los ajustes del navegador para esta web y vuelve a pulsar ENTRAR.'
            : 'No hemos podido obtener tu ubicación. Revisa que el GPS esté activado y vuelve a intentarlo.'
        )
        return
      }
      const mode: CruisingMode = choice === 'party' ? 'party' : 'individual'
      await api.activate({
        nickname: nickname.trim(),
        ageBand,
        mode,
        role: choice === 'party' ? null : choice,
        description: description.trim(),
        lat: pos.lat,
        lng: pos.lng,
        confirmMale,
        consentMap,
      })
      api.savePrefs({
        nickname: nickname.trim(),
        ageBand,
        role: choice === 'party' ? '' : choice,
        mode,
        description: description.trim(),
      })
      navigate('/cruising/mapa')
    } catch (err) {
      setError(api.errorText(err))
    } finally {
      setEntering(false)
    }
  }

  const field = 'w-full rounded-lg bg-black/40 border border-yellow-400/70 focus:border-yellow-300 outline-none p-3 text-white placeholder-gray-400'

  return (
    <div className="min-h-screen text-white" style={{ backgroundColor: FOREST }}>
      <StaticPageSeo path="/cruising" />

      <div className="max-w-xl mx-auto px-4 pt-4 pb-10">
        <div className="flex items-center justify-between gap-2 mb-3">
          <button onClick={() => navigate(-1)} className="flex items-center gap-1 text-emerald-200/80 hover:text-white text-sm">
            <ArrowLeft className="w-4 h-4" /> Volver
          </button>
          <Link to="/cruising/info" className="text-sm font-black text-orange-300 hover:text-orange-200">
            + INFO CRUISING
          </Link>
        </div>

        {/* Cabecera */}
        <header className="rounded-2xl bg-gray-950/90 border border-emerald-900 px-5 py-6 text-center shadow-xl">
          <p className="text-2xl font-black tracking-wide">CAPERUCITAS.COM</p>
          <h1 className="text-4xl font-black text-orange-400 mt-1 tracking-wider">CRUISING</h1>
          <p className="text-emerald-200 font-bold mt-1">Encuentros entre hombres gays al aire libre</p>
          <p className="text-gray-200 mt-3">Encuentros espontáneos. Sin fotos. Sin chat. Sin complicaciones.</p>
          <span className="inline-block mt-3 rounded-full bg-emerald-800/70 border border-emerald-600 px-3 py-1 text-xs font-bold text-emerald-100">
            Mayores de 18 años
          </span>
          {online !== null && online > 0 && (
            <p className="mt-3 text-emerald-300 text-sm font-semibold">
              {online} {online === 1 ? 'hombre conectado' : 'hombres conectados'} ahora
            </p>
          )}
        </header>

        {notice && (
          <div className="mt-4 rounded-xl border border-emerald-500 bg-emerald-950/60 p-3 text-emerald-200 text-sm flex items-center gap-2">
            <Check className="w-5 h-5 flex-shrink-0" /> {notice}
          </div>
        )}
        {activeNick && (
          <button
            onClick={() => navigate('/cruising/mapa')}
            className="mt-4 w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 py-3 font-black"
          >
            Ya estás conectado como «{activeNick}» · VOLVER AL MAPA
          </button>
        )}

        {/* Ficha obligatoria */}
        <form onSubmit={handleEnter} className="mt-5 rounded-2xl bg-black/30 border-2 border-yellow-400/80 p-4 space-y-4">
          <div>
            <label className="block text-yellow-300 text-sm font-black uppercase mb-1.5">Apodo</label>
            <input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={20} placeholder="Ej: Lobo, Discreto…" className={field} />
          </div>

          <div>
            <label className="block text-yellow-300 text-sm font-black uppercase mb-1.5">Edad</label>
            <div className="grid grid-cols-2 gap-2">
              {(['18-40', '41-99'] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setAgeBand(b)}
                  className={`py-3 px-2 rounded-lg font-bold border-2 flex items-center justify-center gap-2 text-sm sm:text-base ${
                    ageBand === b ? 'bg-yellow-400 border-yellow-400 text-gray-900' : 'bg-black/30 border-yellow-400/40 text-white'
                  }`}
                >
                  <span
                    className="inline-block w-4 h-4 rounded-full border border-gray-400"
                    style={{ background: api.AGE_COLORS[b] }}
                  />
                  Entre {b.replace('-', ' y ')} años
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-yellow-300 text-sm font-black uppercase mb-1.5">Rol</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {ROLE_CHOICES.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setChoice(r.id)}
                  className="py-3 rounded-lg font-bold border-2 text-white"
                  style={
                    choice === r.id
                      ? { background: r.color, borderColor: r.color }
                      : { background: 'rgba(0,0,0,.3)', borderColor: `${r.color}99` }
                  }
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-yellow-300 text-sm font-black uppercase mb-1.5">Breve descripción</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={50}
              placeholder={choice === 'party' ? 'Ej: Fiesta tranquila, hasta las 2' : 'Ej: Discreto, con sitio'}
              className={field}
            />
            <p className="text-gray-400 text-xs mt-1 flex justify-between">
              <span>Sin teléfonos, emails ni redes sociales.</span>
              <span>{description.length}/50</span>
            </p>
          </div>

          <div className="space-y-2.5 text-sm">
            <label className="flex items-start gap-3 cursor-pointer">
              <input type="checkbox" checked={confirmMale} onChange={(e) => setConfirmMale(e.target.checked)} className="mt-1" />
              <span>Soy un hombre mayor de 18 años y acepto las normas de Cruising.</span>
            </label>
            <label className="flex items-start gap-3 cursor-pointer">
              <input type="checkbox" checked={consentMap} onChange={(e) => setConsentMap(e.target.checked)} className="mt-1" />
              <span>
                Acepto aparecer en el mapa con una <strong>ubicación aproximada</strong> mientras esté conectado. La exacta solo se comparte si yo
                lo acepto.
              </span>
            </label>
          </div>

          {error && (
            <div className="rounded-lg border border-red-500 bg-red-950/70 p-3 text-red-200 text-sm flex gap-2">
              <AlertTriangle className="w-5 h-5 flex-shrink-0" /> {error}
            </div>
          )}

          <button
            type="submit"
            disabled={entering}
            className="w-full rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 py-5 text-4xl font-black tracking-wider shadow-xl flex items-center justify-center gap-3"
          >
            <MapPin className="w-8 h-8" /> {entering ? 'ENTRANDO…' : 'ENTRAR'}
          </button>
          <p className="text-center text-gray-300 text-xs">Tu ubicación solo estará disponible mientras estés conectado.</p>
        </form>

        <div className="mt-6">
          <CruisingStartingBlock />
        </div>

        {/* Acceso al resto de la web (aquí no se ve la cabecera de Caperucitas.com) */}
        <section className="mt-6 rounded-2xl overflow-hidden border border-red-800/70 bg-gradient-to-br from-gray-950 to-red-950/80 p-5 text-center space-y-3">
          <p className="text-lg font-black">🌹 ¡Descubre todo lo que te ofrece Caperucitas.com!</p>
          <p className="text-gray-300 text-sm">
            Perfiles de chicas y chicos cerca de ti, chat gratis para conocer gente, sexo gratis y muchas más posibilidades.
          </p>
          <Link to="/" className="block w-full rounded-xl bg-red-600 hover:bg-red-500 py-3.5 font-black text-lg">
            ¡ENTRA YA!
          </Link>
          <p className="text-gray-400 text-xs">Conoce gente, conecta y disfruta.</p>
        </section>

        <div className="h-6" />

        <p className="text-center text-emerald-200/70 text-xs">
          <Link to="/normas" className="underline">Normas</Link> · <Link to="/privacidad" className="underline">Privacidad</Link> · En caso de
          emergencia, llama al 112.
        </p>
      </div>
    </div>
  )
}

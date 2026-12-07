import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Camera, Pause, Play, Star, Trash2, ExternalLink, Crown } from 'lucide-react'
import BackNavBar from '@/components/common/BackNavBar'
import ContactPhoneFields from '@/components/common/ContactPhoneFields'
import {
  getMyContentProfile,
  saveMyContentProfile,
  setMyContentPaused,
  uploadMyContentPhoto,
  deleteMyContentPhoto,
  setMyContentCover,
  CONTENT_CATEGORIES,
  type ContentCategory,
  type MyContentProfile,
} from '@/services/content.api'

const LANGUAGES = ['Español', 'Inglés', 'Catalán', 'Francés', 'Alemán', 'Italiano', 'Portugués', 'Árabe', 'Ruso']
const MAX_PHOTOS = 7

function errMsg(err: any, fallback: string) {
  return err?.response?.data?.error || fallback
}

export default function ContentXEditPage() {
  const [profile, setProfile] = useState<MyContentProfile | null>(null)
  const [isPremium, setIsPremium] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [category, setCategory] = useState<ContentCategory | ''>('')
  const [alias, setAlias] = useState('')
  const [age, setAge] = useState('')
  const [phone, setPhone] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [aboutMe, setAboutMe] = useState('')
  const [services, setServices] = useState('')
  const [links, setLinks] = useState('')
  const [city, setCity] = useState('')
  const [languages, setLanguages] = useState<string[]>(['Español'])
  const [confirmAdult, setConfirmAdult] = useState(false)
  const [hasMainProfile, setHasMainProfile] = useState(true)
  // Fotos elegidas antes de publicar (se suben al pulsar «Publicar perfil»)
  const [pendingPhotos, setPendingPhotos] = useState<{ file: File; url: string }[]>([])

  const fill = (p: MyContentProfile) => {
    setProfile(p)
    setCategory(p.category)
    setAlias(p.alias)
    setAge(String(p.age))
    setPhone(p.phone || '')
    setWhatsapp(p.whatsapp || '')
    setAboutMe(p.aboutMe || '')
    setServices(p.services || '')
    setLinks(p.links || '')
    setCity(p.city || '')
    setLanguages(p.languages?.length ? p.languages : ['Español'])
    setConfirmAdult(true)
  }

  useEffect(() => {
    getMyContentProfile()
      .then(({ profile: p, isPremium: prem, hasMainProfile: hasMain }) => {
        setIsPremium(prem)
        setHasMainProfile(hasMain !== false)
        if (p) fill(p)
      })
      .catch((err) => setError(errMsg(err, 'No se pudo cargar tu perfil de contenido')))
      .finally(() => setIsLoading(false))
  }, [])

  const flash = (msg: string) => {
    setSuccess(msg)
    setError('')
    setTimeout(() => setSuccess(''), 3000)
  }

  useEffect(() => () => pendingPhotos.forEach((p) => URL.revokeObjectURL(p.url)), [pendingPhotos])

  const totalPhotos = (profile?.photos.length || 0) + pendingPhotos.length

  const addPendingPhotos = (files: FileList | null) => {
    if (!files) return
    setError('')
    const room = MAX_PHOTOS - totalPhotos
    const valid = Array.from(files)
      .filter((f) => ['image/jpeg', 'image/png', 'image/webp'].includes(f.type) && f.size <= 5 * 1024 * 1024)
      .slice(0, Math.max(0, room))
    if (valid.length < files.length) setError('Algunas fotos no se han añadido: deben ser JPG, PNG o WEBP de máximo 5 MB (y 7 fotos como mucho).')
    setPendingPhotos((cur) => [...cur, ...valid.map((file) => ({ file, url: URL.createObjectURL(file) }))])
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (!category) return setError('Elige la categoría.')
    if (!alias.trim()) return setError('Pon tu nombre o alias.')
    const ageNum = Number(age)
    if (!Number.isInteger(ageNum) || ageNum < 18 || ageNum > 99) return setError('La edad debe estar entre 18 y 99 años.')
    if (totalPhotos === 0) return setError('Añade al menos una foto antes de publicar.')
    if (!confirmAdult) return setError('Marca la casilla para confirmar que eres mayor de edad y que el contenido es tuyo.')
    setIsSaving(true)
    try {
      const saved = await saveMyContentProfile({
        category,
        alias,
        age: Number(age),
        phone,
        whatsapp,
        aboutMe,
        services,
        links,
        city,
        languages,
        confirmAdult,
      })
      const isNew = !profile
      let current = saved
      // Subir las fotos elegidas
      for (const p of pendingPhotos) {
        current = await uploadMyContentPhoto(p.file)
      }
      setPendingPhotos([])
      fill(current)
      flash(isNew ? '¡Perfil publicado! Ya aparece en Venta de contenidos X.' : 'Cambios guardados.')
    } catch (err) {
      setError(errMsg(err, 'No se pudo guardar. Revisa los datos e inténtalo de nuevo.'))
    } finally {
      setIsSaving(false)
    }
  }

  const handleUpload = async (files: FileList | null) => {
    if (!files) return
    if (!profile) return addPendingPhotos(files)
    setError('')
    setIsUploading(true)
    try {
      let current = profile
      for (const file of Array.from(files).slice(0, MAX_PHOTOS - current.photos.length)) {
        current = await uploadMyContentPhoto(file)
      }
      setProfile(current)
      flash('Foto(s) subida(s).')
    } catch (err) {
      setError(errMsg(err, 'No se pudo subir la foto'))
    } finally {
      setIsUploading(false)
    }
  }

  const handleDeletePhoto = async (url: string) => {
    if (!window.confirm('¿Borrar esta foto?')) return
    try {
      setProfile(await deleteMyContentPhoto(url))
    } catch (err) {
      setError(errMsg(err, 'No se pudo borrar la foto'))
    }
  }

  const handleCover = async (url: string) => {
    try {
      setProfile(await setMyContentCover(url))
    } catch (err) {
      setError(errMsg(err, 'No se pudo cambiar la foto principal'))
    }
  }

  const togglePause = async () => {
    if (!profile) return
    try {
      await setMyContentPaused(!profile.isPaused)
      setProfile({ ...profile, isPaused: !profile.isPaused })
      flash(profile.isPaused ? 'Anuncio activado.' : 'Anuncio pausado.')
    } catch (err) {
      setError(errMsg(err, 'No se pudo cambiar el estado'))
    }
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <div className="w-10 h-10 border-4 border-red-600/30 border-t-red-600 rounded-full animate-spin" />
      </div>
    )
  }

  const inputCls = 'w-full rounded-lg bg-gray-900 border border-gray-700 focus:border-red-500 outline-none text-white p-3 text-sm'

  return (
    <div className="min-h-screen bg-gray-950">
      <BackNavBar title="Mi perfil de contenido X" backTo={hasMainProfile ? '/app/edit-profile' : '/'} />
      <div className="max-w-2xl mx-auto px-4 py-4 pb-24 space-y-5">
        {profile && (
          <div
            className={`rounded-xl p-4 border flex items-center justify-between gap-3 ${
              profile.isPaused || profile.photos.length === 0 ? 'bg-orange-900/20 border-orange-700' : 'bg-green-900/20 border-green-700'
            }`}
          >
            <div>
              <p className={`font-semibold ${profile.isPaused || profile.photos.length === 0 ? 'text-orange-400' : 'text-green-400'}`}>
                {profile.isPaused ? '⏸ Anuncio pausado' : profile.photos.length === 0 ? '📸 Falta una foto' : '✓ Anuncio activo'}
              </p>
              <p className="text-gray-400 text-xs mt-0.5">
                {profile.isPaused
                  ? 'No aparece en Venta de contenido X'
                  : profile.photos.length === 0
                    ? 'Sube al menos una foto para aparecer'
                    : 'Visible en Venta de contenido X'}
              </p>
            </div>
            <div className="flex gap-2">
              {!profile.isPaused && profile.photos.length > 0 && (
                <Link to={`/contenido-x/${profile.id}`} className="flex items-center gap-1 px-3 py-2 rounded-lg bg-gray-800 text-white text-sm">
                  <ExternalLink className="w-4 h-4" /> Ver
                </Link>
              )}
              <button
                type="button"
                onClick={togglePause}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm text-white ${
                  profile.isPaused ? 'bg-green-600 hover:bg-green-700' : 'bg-orange-600 hover:bg-orange-700'
                }`}
              >
                {profile.isPaused ? (
                  <>
                    <Play className="w-4 h-4" /> Activar
                  </>
                ) : (
                  <>
                    <Pause className="w-4 h-4" /> Pausar
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        <div className="text-center">
          <h1 className="text-xl font-bold text-white uppercase">Completa tu perfil de venta de contenidos</h1>
          <p className="text-gray-400 text-xs mt-1 flex items-center justify-center gap-1">
            <Crown className="w-3.5 h-3.5 text-amber-400" />
            {isPremium
              ? 'Tu PREMIUM también se aplica a este perfil: no pagas dos veces.'
              : hasMainProfile
                ? 'Si activas PREMIUM en tu perfil principal, también se aplica a este.'
                : 'Perfil gratuito con tu cuenta. Si más adelante creas otro perfil, compartirán el PREMIUM.'}
          </p>
        </div>


        <form onSubmit={handleSave} className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Tipo de perfil *</label>
            <div className="rounded-lg bg-gray-900 border border-gray-700 p-3 text-white font-black text-sm uppercase">
              Venta de contenidos, vídeos personales X, videollamadas, OnlyFans, etc.
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Categoría *</label>
            <div className="grid grid-cols-2 gap-3">
              {CONTENT_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`py-3 px-2 rounded-lg border text-center ${
                    category === c.id ? 'bg-red-600 border-red-500 text-white' : 'bg-gray-900 border-gray-700 text-gray-200 hover:border-gray-500'
                  }`}
                >
                  <span className="block font-black uppercase">{c.label}</span>
                  <span className={`block text-xs mt-0.5 ${category === c.id ? 'text-white/90' : 'text-gray-400'}`}>{c.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Nombre / Alias (máx. 20 caracteres)</label>
            <input value={alias} onChange={(e) => setAlias(e.target.value)} maxLength={20} placeholder="Ej: Sofía, Ana" className={inputCls} required />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Edad (18-99 años)</label>
            <input type="number" min={18} max={99} value={age} onChange={(e) => setAge(e.target.value)} placeholder="Tu edad" className={inputCls} required />
          </div>

          <div className="rounded-xl border border-gray-700 bg-gray-900/60 p-4 space-y-3">
            <p className="text-white font-semibold text-sm">📞 Datos de contacto</p>
            <p className="text-gray-400 text-xs">
              Mensaje siempre activo. El teléfono y WhatsApp que indiques serán <strong className="text-amber-300">públicos</strong> mientras tengas PREMIUM.
            </p>
            <ContactPhoneFields
              phone={phone}
              whatsapp={whatsapp}
              onChange={(n) => {
                setPhone(n.phone)
                setWhatsapp(n.whatsapp)
              }}
              phoneLabel="Teléfono (visible en público)"
              whatsappLabel="WhatsApp (visible)"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Descríbete</label>
            <textarea value={aboutMe} onChange={(e) => setAboutMe(e.target.value)} rows={4} maxLength={2000} placeholder="Cuéntanos sobre ti, tu físico, tu personalidad..." className={inputCls} />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">Lo que ofrezco / Servicios</label>
            <textarea value={services} onChange={(e) => setServices(e.target.value)} rows={4} maxLength={2000} placeholder="Describe tus servicios, lo que ofreces, tus tarifas si quieres..." className={inputCls} />
          </div>

          <div>
            <label className="block text-sm font-black text-white mb-2 uppercase">Tus enlaces a OnlyFans, Instagram, X, etc.</label>
            <textarea
              value={links}
              onChange={(e) => setLinks(e.target.value)}
              rows={3}
              maxLength={1000}
              placeholder={'onlyfans.com/tuusuario\ninstagram.com/tuusuario'}
              className="w-full rounded-lg bg-black border-2 border-yellow-400 outline-none text-sky-300 p-3 text-sm"
            />
            <p className="text-gray-500 text-xs mt-1">Un enlace por línea.</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-300 mb-2">📍 Ciudad (opcional)</label>
            <input value={city} onChange={(e) => setCity(e.target.value)} maxLength={80} placeholder="Ej: Valencia" className={inputCls} />
          </div>

          <div className="rounded-xl border border-gray-700 bg-gray-900/60 p-4">
            <p className="text-white font-semibold text-sm mb-2">🌐 Idiomas</p>
            <div className="flex flex-wrap gap-2">
              {LANGUAGES.map((l) => {
                const on = languages.includes(l)
                return (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setLanguages(on ? languages.filter((x) => x !== l) : [...languages, l])}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold ${on ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-300'}`}
                  >
                    {l}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Fotos: se eligen aquí, antes de publicar */}
          <div className="rounded-xl border border-gray-700 bg-gray-900/60 p-4">
            <p className="text-white font-semibold text-sm mb-1">
              📷 Fotos <span className="text-red-400">*</span> (obligatoria al menos 1, hasta {MAX_PHOTOS})
            </p>
            <p className="text-gray-500 text-xs mb-3">La primera foto es la que aparece en el listado.</p>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mb-3">
              {(profile?.photos || []).map((url, i) => (
                <div key={url} className="relative aspect-square rounded-lg overflow-hidden bg-gray-800">
                  <img src={url} alt="" className="w-full h-full object-cover" />
                  {i === 0 && <span className="absolute top-1 left-1 bg-red-600 text-white text-[10px] font-bold px-1.5 rounded">Principal</span>}
                  <div className="absolute bottom-1 right-1 flex gap-1">
                    {i > 0 && (
                      <button type="button" onClick={() => handleCover(url)} title="Poner como principal" className="bg-black/70 text-yellow-300 p-1 rounded">
                        <Star className="w-4 h-4" />
                      </button>
                    )}
                    <button type="button" onClick={() => handleDeletePhoto(url)} title="Borrar" className="bg-black/70 text-red-400 p-1 rounded">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
              {pendingPhotos.map((p, i) => (
                <div key={p.url} className="relative aspect-square rounded-lg overflow-hidden bg-gray-800 ring-2 ring-yellow-400/70">
                  <img src={p.url} alt="" className="w-full h-full object-cover" />
                  {!profile?.photos.length && i === 0 && (
                    <span className="absolute top-1 left-1 bg-red-600 text-white text-[10px] font-bold px-1.5 rounded">Principal</span>
                  )}
                  <span className="absolute bottom-1 left-1 bg-black/70 text-yellow-300 text-[10px] font-bold px-1.5 rounded">Sin publicar</span>
                  <button
                    type="button"
                    onClick={() => setPendingPhotos((cur) => cur.filter((x) => x.url !== p.url))}
                    title="Quitar"
                    className="absolute bottom-1 right-1 bg-black/70 text-red-400 p-1 rounded"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
            {totalPhotos < MAX_PHOTOS && (
              <label className={`w-full flex items-center justify-center gap-2 bg-gray-800 hover:bg-gray-700 border border-gray-600 text-white font-bold py-3 rounded-xl cursor-pointer ${isUploading ? 'opacity-50 pointer-events-none' : ''}`}>
                <Camera className="w-5 h-5" /> {isUploading ? 'Subiendo…' : '+ Añadir fotos'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (profile) handleUpload(e.target.files)
                    else addPendingPhotos(e.target.files)
                    e.target.value = ''
                  }}
                />
              </label>
            )}
          </div>

          <div className="rounded-xl border border-gray-700 bg-gray-900/60 p-4 text-xs text-gray-400 space-y-1">
            <p className="text-white font-semibold text-sm mb-1">📋 Normas importantes</p>
            <p>• Solo mayores de 18 años. No se permiten fotos ni contenido de menores.</p>
            <p>• Solo puedes vender contenido propio, en el que aparezcas tú, y con el consentimiento de todas las personas que salgan.</p>
            <p>• El incumplimiento de las normas supone la eliminación del perfil.</p>
          </div>

          <label className="flex items-start gap-2 text-sm text-gray-200 cursor-pointer">
            <input type="checkbox" checked={confirmAdult} onChange={(e) => setConfirmAdult(e.target.checked)} className="mt-1" />
            <span>Confirmo que soy mayor de edad, que el contenido que ofrezco es mío y que todas las personas que aparecen son mayores de edad y han dado su consentimiento.</span>
          </label>

          <div className="rounded-xl border border-yellow-600/60 bg-yellow-900/20 p-3 text-yellow-300 text-xs font-semibold">
            ⚠️ Si publicas un perfil falso con fotos y/o el teléfono de otra persona sin su consentimiento, puedes enfrentarte a delitos como suplantación, difamación o acoso, con multas e incluso consecuencias penales.
          </div>

          {error && (
            <div className="bg-red-500/10 border border-red-500 text-red-300 px-4 py-3 rounded-lg text-sm font-semibold">⚠️ {error}</div>
          )}
          {success && <div className="bg-green-500/10 border border-green-600 text-green-300 px-4 py-3 rounded-lg text-sm">✓ {success}</div>}

          <button
            type="submit"
            disabled={isSaving}
            className="w-full bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold py-4 rounded-xl"
          >
            {isSaving ? (pendingPhotos.length ? 'Publicando y subiendo fotos…' : 'Guardando…') : profile ? 'Guardar cambios' : 'Publicar perfil'}
          </button>
        </form>

      </div>
    </div>
  )
}

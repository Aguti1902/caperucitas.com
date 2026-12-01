import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Crown, MapPin, Phone, MessageCircle, Plus } from 'lucide-react'
import BackNavBar from '@/components/common/BackNavBar'
import StaticPageSeo from '@/components/common/StaticPageSeo'
import { useAuthStore } from '@/store/authStore'
import { listContentProfiles, type ContentCategory, type ContentProfileCard } from '@/services/content.api'
import { getWhatsAppLink } from '@/utils/phoneUtils'

const FILTERS: { id: 'todos' | ContentCategory; label: string }[] = [
  { id: 'todos', label: 'TODOS' },
  { id: 'hetero', label: 'HÉTEROS' },
  { id: 'gay', label: 'GAYS' },
]

export default function ContentXPage() {
  const navigate = useNavigate()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const [params, setParams] = useSearchParams()
  const filter = (FILTERS.find((f) => f.id === params.get('tipo'))?.id || 'todos') as 'todos' | ContentCategory
  const [profiles, setProfiles] = useState<ContentProfileCard[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    setIsLoading(true)
    setError('')
    listContentProfiles(filter === 'todos' ? undefined : filter)
      .then((p) => alive && setProfiles(p))
      .catch(() => alive && setError('No se pudieron cargar los perfiles. Inténtalo de nuevo.'))
      .finally(() => alive && setIsLoading(false))
    return () => {
      alive = false
    }
  }, [filter])

  return (
    <div className="min-h-screen bg-gray-950">
      <StaticPageSeo path="/contenido-x" />
      <BackNavBar title="Venta de contenido X" backTo="/perfiles" />

      <div className="max-w-6xl mx-auto px-3 py-4">
        {/* Cabecera + filtro */}
        <div className="rounded-xl border-2 border-white/80 bg-black px-4 py-3 flex flex-wrap items-center justify-between gap-3 mb-4">
          <h1 className="text-white font-black text-xl sm:text-2xl tracking-tight uppercase">Venta de contenidos X.</h1>
          <div className="flex items-center gap-1 text-lg sm:text-xl font-bold">
            {FILTERS.map((f, i) => (
              <span key={f.id} className="flex items-center gap-1">
                {i > 0 && <span className="text-gray-500">/</span>}
                <button
                  type="button"
                  onClick={() => setParams(f.id === 'todos' ? {} : { tipo: f.id })}
                  className={`transition-colors ${filter === f.id ? 'text-sky-300 underline underline-offset-4' : 'text-sky-500 hover:text-sky-300'}`}
                >
                  {f.label}
                </button>
              </span>
            ))}
          </div>
        </div>

        <p className="text-gray-400 text-sm mb-4">
          Vídeos personales, fotos, videollamadas, OnlyFans y más. Solo mayores de 18 años y contenido propio.
        </p>

        <button
          type="button"
          onClick={() => navigate(isAuthenticated ? '/app/contenido-x' : '/register')}
          className="w-full mb-6 flex items-center justify-center gap-2 bg-white hover:bg-gray-100 text-gray-900 font-black py-3 rounded-xl"
        >
          <Plus className="w-5 h-5" /> Publica tu perfil de venta de contenido
        </button>

        {isLoading ? (
          <div className="flex justify-center py-16">
            <div className="w-10 h-10 border-4 border-red-600/30 border-t-red-600 rounded-full animate-spin" />
          </div>
        ) : error ? (
          <p className="text-center text-red-400 py-12">{error}</p>
        ) : profiles.length === 0 ? (
          <p className="text-center text-gray-400 py-12">
            Todavía no hay perfiles en esta sección. ¡Sé la primera persona en publicar el tuyo!
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {profiles.map((p) => {
              const waHref = p.whatsapp ? getWhatsAppLink(p.whatsapp, `Hola, he visto tu perfil de contenido en Caperucitas.com`) : null
              return (
                <div key={p.id} className="bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex flex-col">
                  <Link to={`/contenido-x/${p.id}`} className="relative block aspect-[3/4] bg-gray-800">
                    {p.photo && <img src={p.photo} alt={p.alias} loading="lazy" className="absolute inset-0 w-full h-full object-cover" />}
                    <span
                      className={`absolute top-2 left-2 text-[10px] font-black px-2 py-0.5 rounded-full text-white ${
                        p.category === 'gay' ? 'bg-green-600' : 'bg-pink-600'
                      }`}
                    >
                      {p.category === 'gay' ? 'Gay' : 'Hetero'}
                    </span>
                    {p.isPremium && (
                      <span className="absolute top-2 right-2 bg-amber-500 text-gray-900 rounded-full p-1">
                        <Crown className="w-3 h-3" />
                      </span>
                    )}
                    <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/90 to-transparent p-2">
                      <p className="text-white font-bold text-sm truncate">
                        {p.alias}, {p.age}
                      </p>
                      {p.city && (
                        <p className="text-gray-300 text-[11px] flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3" /> {p.city}
                        </p>
                      )}
                    </div>
                  </Link>
                  <div className="flex gap-1 p-1.5">
                    {p.phone && (
                      <a href={`tel:${p.phone}`} className="flex-1 flex items-center justify-center gap-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold py-1.5 rounded-lg">
                        <Phone className="w-3 h-3" /> <span className="hidden sm:inline">Llamar</span>
                      </a>
                    )}
                    {waHref && (
                      <a href={waHref} target="_blank" rel="noopener noreferrer" className="flex-1 flex items-center justify-center gap-1 bg-green-600 hover:bg-green-700 text-white text-xs font-bold py-1.5 rounded-lg">
                        <MessageCircle className="w-3 h-3" /> <span className="hidden sm:inline">WhatsApp</span>
                      </a>
                    )}
                    <Link to={`/contenido-x/${p.id}`} className="flex-1 flex items-center justify-center bg-gray-800 hover:bg-gray-700 text-white text-xs font-bold py-1.5 rounded-lg">
                      Ver
                    </Link>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

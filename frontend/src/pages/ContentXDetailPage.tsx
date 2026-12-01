import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Crown, MapPin, Phone, MessageCircle, ExternalLink, Languages } from 'lucide-react'
import BackNavBar from '@/components/common/BackNavBar'
import SeoHead from '@/components/common/SeoHead'
import GuestMessageModal from '@/components/common/GuestMessageModal'
import { getContentProfile, type ContentProfileDetail } from '@/services/content.api'
import { getWhatsAppLink } from '@/utils/phoneUtils'
import { shouldShowMessageButton } from '@/utils/contactUtils'

function linkLabel(url: string) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '')
    if (host.includes('onlyfans')) return 'OnlyFans'
    if (host.includes('instagram')) return 'Instagram'
    if (host === 'x.com' || host.includes('twitter')) return 'X / Twitter'
    if (host.includes('fansly')) return 'Fansly'
    if (host.includes('telegram') || host === 't.me') return 'Telegram'
    return host
  } catch {
    return url
  }
}

export default function ContentXDetailPage() {
  const { id } = useParams()
  const [profile, setProfile] = useState<ContentProfileDetail | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [photoIndex, setPhotoIndex] = useState(0)
  const [showMessage, setShowMessage] = useState(false)

  useEffect(() => {
    if (!id) return
    setIsLoading(true)
    getContentProfile(id)
      .then(setProfile)
      .catch(() => setProfile(null))
      .finally(() => setIsLoading(false))
  }, [id])

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-red-600/30 border-t-red-600 rounded-full animate-spin" />
      </div>
    )
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-gray-950">
        <BackNavBar title="Venta de contenido X" backTo="/contenido-x" />
        <p className="text-center text-gray-400 py-16">Este perfil no existe o está pausado.</p>
      </div>
    )
  }

  const kind = profile.category === 'gay' ? 'gay' : 'hetero'
  const waHref = profile.whatsapp
    ? getWhatsAppLink(
        profile.whatsapp,
        `Hola, he visto tu perfil de contenido en Caperucitas.com\n${window.location.origin}/contenido-x/${profile.id}`
      )
    : null
  const showMsg = shouldShowMessageButton(profile)
  const photo = profile.photos[photoIndex] || profile.photo

  return (
    <div className="min-h-screen bg-gray-950 pb-28">
      <SeoHead
        title={`${profile.alias}, ${profile.age} · Venta de contenido X ${kind}${profile.city ? ` en ${profile.city}` : ''} | Caperucitas.com`}
        description={`${(profile.aboutMe || `${profile.alias} vende contenido X: vídeos, fotos, videollamadas y más.`).replace(/\s+/g, ' ').slice(0, 140)} Contacto directo en Caperucitas.com.`}
        canonical={`https://www.caperucitas.com/contenido-x/${profile.id}`}
      />
      <BackNavBar title="Venta de contenido X" backTo="/contenido-x" />

      <div className="max-w-2xl mx-auto">
        {photo && (
          <div className="relative bg-black">
            <img src={photo} alt={profile.alias} className="w-full max-h-[70vh] object-contain" />
          </div>
        )}
        {profile.photos.length > 1 && (
          <div className="flex gap-2 overflow-x-auto px-3 py-2">
            {profile.photos.map((p, i) => (
              <button
                key={p}
                onClick={() => setPhotoIndex(i)}
                className={`flex-shrink-0 w-16 h-16 rounded-lg overflow-hidden border-2 ${i === photoIndex ? 'border-red-500' : 'border-transparent'}`}
              >
                <img src={p} alt={`${profile.alias} foto ${i + 1}`} className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        )}

        <div className="px-4 py-4 space-y-5">
          <div>
            <h1 className="text-2xl font-black text-white flex items-center gap-2 flex-wrap">
              {profile.alias}, {profile.age}
              {profile.isPremium && (
                <span className="inline-flex items-center gap-1 bg-amber-500 text-gray-900 text-xs font-black px-2 py-0.5 rounded-full">
                  <Crown className="w-3 h-3" /> PREMIUM
                </span>
              )}
            </h1>
            <div className="flex flex-wrap gap-3 text-sm text-gray-400 mt-1">
              <span className={`font-bold ${kind === 'gay' ? 'text-green-400' : 'text-pink-400'}`}>
                Contenido {kind === 'gay' ? 'gay' : 'hetero'}
              </span>
              {profile.city && (
                <span className="flex items-center gap-1">
                  <MapPin className="w-4 h-4" /> {profile.city}
                </span>
              )}
              {profile.languages.length > 0 && (
                <span className="flex items-center gap-1">
                  <Languages className="w-4 h-4" /> {profile.languages.join(', ')}
                </span>
              )}
            </div>
          </div>

          {profile.aboutMe && (
            <section>
              <h2 className="text-white font-bold mb-1">Sobre mí</h2>
              <p className="text-gray-300 whitespace-pre-wrap">{profile.aboutMe}</p>
            </section>
          )}
          {profile.services && (
            <section>
              <h2 className="text-white font-bold mb-1">Lo que ofrezco</h2>
              <p className="text-gray-300 whitespace-pre-wrap">{profile.services}</p>
            </section>
          )}
          {profile.links.length > 0 && (
            <section>
              <h2 className="text-white font-bold mb-2">Mis enlaces</h2>
              <div className="flex flex-wrap gap-2">
                {profile.links.map((l) => (
                  <a
                    key={l}
                    href={l}
                    target="_blank"
                    rel="noopener noreferrer nofollow ugc"
                    className="inline-flex items-center gap-1.5 bg-gray-800 hover:bg-gray-700 text-sky-300 text-sm font-semibold px-3 py-2 rounded-lg"
                  >
                    <ExternalLink className="w-4 h-4" /> {linkLabel(l)}
                  </a>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {(profile.phone || waHref || showMsg) && (
        <div className="fixed bottom-0 inset-x-0 z-40 flex shadow-2xl max-w-2xl mx-auto">
          {profile.phone && (
            <a href={`tel:${profile.phone}`} className="flex-1 flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-bold py-4">
              <Phone className="w-5 h-5" /> Llamar
            </a>
          )}
          {waHref && (
            <a href={waHref} target="_blank" rel="noopener noreferrer" className="flex-1 flex items-center justify-center gap-2 bg-green-600 hover:bg-green-700 text-white font-bold py-4">
              <MessageCircle className="w-5 h-5" /> WhatsApp
            </a>
          )}
          {showMsg && (
            <button onClick={() => setShowMessage(true)} className="flex-1 flex items-center justify-center gap-2 bg-purple-600 hover:bg-purple-700 text-white font-bold py-4">
              <MessageCircle className="w-5 h-5" /> Mensaje
            </button>
          )}
        </div>
      )}

      {showMessage && (
        <GuestMessageModal profileId={profile.profileId} profileTitle={profile.alias} onClose={() => setShowMessage(false)} />
      )}
    </div>
  )
}

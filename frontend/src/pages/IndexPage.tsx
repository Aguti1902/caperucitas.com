import { useState, useEffect, useRef, useMemo } from 'react'
import { useNavigate, useParams, useLocation, Link } from 'react-router-dom'
import Logo from '@/components/common/Logo'
import LoadingSpinner from '@/components/common/LoadingSpinner'
import SeoHead from '@/components/common/SeoHead'
import { fetchPublicProfiles } from '@/services/profile.api'
import { useAuthStore } from '@/store/authStore'
import { MapPin, Search, Phone, MessageCircle, Zap, Share2, Info, Home, ChevronLeft, ChevronRight, X, Crown, Mail, LogOut, Eye, Wifi, ChevronDown, MessagesSquare } from 'lucide-react'
import VisitorRecommendPromo from '@/components/common/VisitorRecommendPromo'
import IndexInfoMenu from '@/components/common/IndexInfoMenu'
import { getProfileCoverPhoto } from '@/utils/profileUtils'
import { formatLastSeen } from '@/utils/timeUtils'
import { useUnreadMessages } from '@/hooks/useUnreadMessages'
import { useNotificationStore } from '@/store/notificationStore'
import {
  getCityBySlug,
  getCityCanonical,
  getCityPath,
  getCitySeoMeta,
  getCitySeoBody,
  getNearbyMunicipalities,
  findMunicipalityByName,
  getCategoryBySlug,
  getCategoryByGenderId,
  cityToSlug,
  SITE_URL,
  type SeoSection,
} from '@/utils/citySeo'
import { resolveCityFromCoords } from '@/utils/geoCityRedirect'
import SexoGratisInfoModal from '@/components/common/SexoGratisInfoModal'
import { getWhatsAppLink } from '@/utils/phoneUtils'
import { shouldShowMessageButton } from '@/utils/contactUtils'
import ShareWhatsAppBanner from '@/components/common/ShareWhatsAppBanner'

const GENDER_LABELS: Record<string, { label: string; color: string }> = {
  chica: { label: 'Chica', color: 'bg-pink-600' },
  chico: { label: 'Chico', color: 'bg-blue-600' },
  trans: { label: 'Trans', color: 'bg-purple-600' },
  casa: { label: 'Habitaciones', color: 'bg-orange-600' },
  gay: { label: 'Gay', color: 'bg-green-600' },
  masajes: { label: 'Masajes', color: 'bg-teal-600' },
}

const GENDER_FILTERS = [
  { id: 'all', label: 'Todas' },
  { id: 'chica', label: 'Chicas' },
  { id: 'chico', label: 'Chicos' },
  { id: 'trans', label: 'Trans' },
  { id: 'gay', label: 'Gay' },
  { id: 'masajes', label: 'Masajes' },
  { id: 'casa', label: 'Habitaciones' },
]

/**
 * Búsquedas rápidas por palabra (solo en Escorts): no son categorías, filtran el listado
 * como si se escribiera la palabra en el buscador. `stem` va sin tildes.
 */
const QUICK_KEYWORDS: { id: string; label: string; stem: string }[] = [
  { id: 'publicistas', label: 'PUBLICISTAS', stem: 'publicist' },
  { id: 'publicidad', label: 'PUBLICIDAD', stem: 'publicidad' },
  { id: 'habitaciones', label: 'SOLO HABITACIONES', stem: 'habitac' },
]

const normalizeText = (t: unknown) =>
  String(t || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

/** En Sexo gratis no se muestran Trans / Masajes / Habitaciones */
const SEXO_GRATIS_HIDDEN_GENDERS = new Set(['trans', 'masajes', 'casa'])

type ProfileSection = 'escort' | 'sexo_gratis'
/** Filtro de actividad / antigüedad — por defecto TODOS (evitar listados vacíos) */
type ActivityFilter = 'all' | 'online' | '2m' | '4m'

const ACTIVITY_OPTIONS: { id: ActivityFilter; label: string; color: string }[] = [
  { id: 'all', label: 'TODOS', color: 'bg-red-600 text-white' },
  { id: 'online', label: 'EN LÍNEA', color: 'bg-emerald-500 text-white' },
  { id: '2m', label: 'ÚLTIMOS 2 MESES', color: 'bg-sky-500 text-white' },
  { id: '4m', label: 'ÚLTIMOS 4 MESES', color: 'bg-violet-500 text-white' },
]

function cityNameMatches(profileCity: string | undefined, target: string): boolean {
  if (!profileCity || !target) return false
  const a = profileCity.toLowerCase()
  const b = target.toLowerCase()
  return a.includes(b) || b.includes(a.split(',')[0].trim())
}

function monthsAgo(n: number): Date {
  const d = new Date()
  d.setMonth(d.getMonth() - n)
  return d
}

/** Haversine: distancia en km entre dos puntos lat/lng */
function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

/** Filtros del listado — persisten en sessionStorage al abrir un perfil y al Volver */
const BROWSE_FILTERS_KEY = 'cap_browseFilters'

type BrowseFiltersSnapshot = {
  selectedSection?: ProfileSection
  selectedGender?: string
  activityFilter?: ActivityFilter
  escortListingTab?: 'todos' | 'premium'
  searchQuery?: string
  minAge?: string
  maxAge?: string
  maxDistance?: number | null
  citySearch?: string
  returnPath?: string
}

function loadBrowseFilters(): BrowseFiltersSnapshot | null {
  try {
    const raw = sessionStorage.getItem(BROWSE_FILTERS_KEY)
    if (!raw) return null
    return JSON.parse(raw) as BrowseFiltersSnapshot
  } catch {
    return null
  }
}

function saveBrowseFilters(snapshot: BrowseFiltersSnapshot) {
  try {
    sessionStorage.setItem(BROWSE_FILTERS_KEY, JSON.stringify(snapshot))
  } catch {
    /* ignore */
  }
}

export default function IndexPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { citySlug, categorySlug: routeCategorySlug } = useParams<{
    citySlug?: string
    categorySlug?: string
  }>()
  const { isAuthenticated, hasProfile, logout } = useAuthStore()
  const unreadMessagesCount = useNotificationStore((s) => s.unreadMessagesCount)
  useUnreadMessages(isAuthenticated && hasProfile)

  /**
   * Vista de listado — SOLO preferencia local (localStorage).
   * Misma URL canónica / same SEO: no query ni rutas distintas → sin contenido duplicado.
   */
  type ListingView = 'rapida' | 'extensa'
  const [listingView, setListingView] = useState<ListingView>(() => {
    try {
      return localStorage.getItem('cap_listingView') === 'extensa' ? 'extensa' : 'rapida'
    } catch {
      return 'rapida'
    }
  })
  const changeListingView = (view: ListingView) => {
    setListingView(view)
    try {
      localStorage.setItem('cap_listingView', view)
    } catch {
      /* ignore */
    }
  }

  const handleSalir = async () => {
    if (isAuthenticated) {
      try {
        await logout()
      } catch {
        /* ignore */
      }
    }
    navigate('/')
  }

  const routeSection: SeoSection | null = location.pathname.startsWith('/sexo-gratis/')
    ? 'sexo_gratis'
    : location.pathname.startsWith('/putas/')
      ? 'escort'
      : null

  const routeCategory = useMemo(
    () => getCategoryBySlug(routeCategorySlug),
    [routeCategorySlug]
  )

  const seoCity = useMemo(
    () => (citySlug ? getCityBySlug(citySlug) : undefined),
    [citySlug]
  )

  // Restaurar filtros al volver desde un perfil (sessionStorage)
  const savedBrowse = useMemo(() => loadBrowseFilters(), [])

  const [profiles, setProfiles] = useState<any[]>([])
  const [profileTotal, setProfileTotal] = useState(0)
  const [nearbyProfiles, setNearbyProfiles] = useState<any[]>([])
  const [roamProfiles, setRoamProfiles] = useState<any[]>([])
  const [premiumCarouselProfiles, setPremiumCarouselProfiles] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>(() => {
    const a = savedBrowse?.activityFilter
    return a === 'online' || a === '2m' || a === '4m' || a === 'all' ? a : 'all'
  })
  const [showActivityMenu, setShowActivityMenu] = useState(false)
  const [selectedGender, setSelectedGender] = useState(() => {
    if (routeCategory?.id) return routeCategory.id
    if (savedBrowse?.selectedGender) return savedBrowse.selectedGender
    return 'all'
  })
  const [selectedSection, setSelectedSection] = useState<ProfileSection>(() => {
    if (routeSection) return routeSection
    if (savedBrowse?.selectedSection === 'sexo_gratis' || savedBrowse?.selectedSection === 'escort') {
      return savedBrowse.selectedSection
    }
    const saved = localStorage.getItem('cap_profileSection')
    return saved === 'sexo_gratis' ? 'sexo_gratis' : 'escort'
  })
  const [citySearch, setCitySearch] = useState<string>(() => {
    if (seoCity) return seoCity.name
    if (savedBrowse?.citySearch) return savedBrowse.citySearch
    return ''
  })
  const [showCityModal, setShowCityModal] = useState(false)
  const [modalSearch, setModalSearch] = useState('')
  const [isDetectingModal, setIsDetectingModal] = useState(false)
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(() => {
    if (seoCity?.lat != null && seoCity?.lng != null) {
      return { lat: seoCity.lat, lng: seoCity.lng }
    }
    // Remate nov-2026: mantener ubicación al volver desde un perfil
    try {
      const raw = sessionStorage.getItem('cap_sessionLoc')
      if (raw) return JSON.parse(raw)
    } catch {
      /* ignore */
    }
    return null
  })
  const [showGeoPopup, setShowGeoPopup] = useState(() => {
    if (seoCity) return false
    try {
      if (sessionStorage.getItem('cap_geoDone') === '1') return false
      if (sessionStorage.getItem('cap_sessionLoc')) return false
    } catch {
      /* ignore */
    }
    return true
  })
  const [geoDetecting, setGeoDetecting] = useState(false)
  const [nominatimResults, setNominatimResults] = useState<{ name: string; displayName: string; lat: number; lng: number }[]>([])
  const [isSearchingCity, setIsSearchingCity] = useState(false)

  const persistSessionLocation = (loc: { lat: number; lng: number } | null) => {
    try {
      if (loc) {
        sessionStorage.setItem('cap_sessionLoc', JSON.stringify(loc))
        sessionStorage.setItem('cap_geoDone', '1')
      }
    } catch {
      /* ignore */
    }
  }

  // Limpiar persistencia antigua de ciudad/geo entre sesiones (localStorage), no sessionStorage
  useEffect(() => {
    localStorage.removeItem('cap_citySearch')
    localStorage.removeItem('cap_userLocation')
  }, [])

  // Búsqueda de ubicaciones reales via Nominatim (OpenStreetMap) — cualquier municipio de España
  useEffect(() => {
    if (modalSearch.length < 2) { setNominatimResults([]); return }
    const timer = setTimeout(async () => {
      setIsSearchingCity(true)
      try {
        const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(modalSearch)}&format=json&addressdetails=1&countrycodes=es&limit=8&accept-language=es`
        const res = await fetch(url, { headers: { 'User-Agent': 'Caperucitas/1.0' } })
        const data = await res.json()
        const results = data.map((r: any) => ({
          name: r.address?.city || r.address?.town || r.address?.village || r.address?.municipality || r.name,
          displayName: r.display_name,
          lat: parseFloat(r.lat),
          lng: parseFloat(r.lon),
        })).filter((r: any) => r.name)
        setNominatimResults(results)
      } catch { setNominatimResults([]) }
      finally { setIsSearchingCity(false) }
    }, 400)
    return () => clearTimeout(timer)
  }, [modalSearch])

  const goToCity = async (name: string, lat: number, lng: number) => {
    const loc = { lat, lng }
    setUserLocation(loc)
    persistSessionLocation(loc)
    setShowGeoPopup(false)
    setShowCityModal(false)
    setNominatimResults([])

    let match = name ? findMunicipalityByName(name) : undefined

    if (!match) {
      const resolved = await resolveCityFromCoords(lat, lng, selectedSection)
      if (resolved) {
        setCitySearch(resolved.name)
        navigate(resolved.path)
        return
      }
    }

    if (!match && name) {
      match = getCityBySlug(cityToSlug(name))
    }

    if (!match) {
      const resolved = await resolveCityFromCoords(lat, lng, selectedSection)
      if (resolved) {
        setCitySearch(resolved.name)
        navigate(resolved.path)
      }
      return
    }

    setCitySearch(match.name)
    navigate(getCityPath(selectedSection, match, getCategoryByGenderId(selectedGender)?.slug))
  }

  /**
   * GPS / "Permitir mi ubicación": mostrar TODOS los perfiles (como antes),
   * ordenados por cercanía. El filtro por ciudad solo aplica al elegir ciudad manualmente.
   */
  const applyGpsLocation = async (loc: { lat: number; lng: number }) => {
    setUserLocation(loc)
    persistSessionLocation(loc)
    // Sin ciudad manual → no filtrar; se ven todos ordenados por cercanía
    setCitySearch('')
    setShowGeoPopup(false)
    setShowCityModal(false)
    setGeoDetecting(false)
    setIsDetectingModal(false)
    setNominatimResults([])

    // Si estábamos en URL de ciudad, salir a /perfiles para ver todos
    if (seoCity || location.pathname.startsWith('/putas/') || location.pathname.startsWith('/sexo-gratis/')) {
      navigate('/perfiles')
      return
    }

    loadProfiles(loc)
  }

  const closeGeoPopup = async (loc: { lat: number; lng: number } | null) => {
    setShowGeoPopup(false)
    setGeoDetecting(false)
    if (!loc) return
    await applyGpsLocation(loc)
  }

  const handleGeoAllow = () => {
    setGeoDetecting(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        closeGeoPopup({ lat: pos.coords.latitude, lng: pos.coords.longitude })
      },
      async () => {
        // Fallback por IP si niega o falla GPS
        try {
          const r = await fetch('https://ipapi.co/json/')
          const d = await r.json()
          if (d.latitude && d.longitude) closeGeoPopup({ lat: d.latitude, lng: d.longitude })
          else closeGeoPopup(null)
        } catch { closeGeoPopup(null) }
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60 * 1000 }
    )
  }

  const handleUseMyLocation = () => {
    setIsDetectingModal(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await applyGpsLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude })
      },
      async () => {
        try {
          const r = await fetch('https://ipapi.co/json/')
          const d = await r.json()
          if (d.latitude && d.longitude) {
            await applyGpsLocation({ lat: d.latitude, lng: d.longitude })
            return
          }
        } catch { /* sin ciudad */ }
        setIsDetectingModal(false)
        setShowCityModal(false)
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }
  const [searchQuery, setSearchQuery] = useState(() => savedBrowse?.searchQuery || '')
  const [quickKeyword, setQuickKeyword] = useState<string>('')
  const [minAge, setMinAge] = useState(() => savedBrowse?.minAge || '')
  const [maxAge, setMaxAge] = useState(() => savedBrowse?.maxAge || '')
  const [showAgeFilter, setShowAgeFilter] = useState(false)
  const [maxDistance, setMaxDistance] = useState<number | null>(() =>
    typeof savedBrowse?.maxDistance === 'number' ? savedBrowse.maxDistance : null
  )
  const [showDistFilter, setShowDistFilter] = useState(false)
  const [showSexoGratisInfo, setShowSexoGratisInfo] = useState(false)
  const [showIndexInfoMenu, setShowIndexInfoMenu] = useState(false)
  const [chatUnread, setChatUnread] = useState(0)
  const [dismissedSexoGratisBanner, setDismissedSexoGratisBanner] = useState(
    () => localStorage.getItem('cap_dismissedSexoGratisBanner') === '1'
  )
  /** Escorts: TODOS (gratis+premium) | PREMIUM (solo de pago). Default TODOS. */
  const [escortListingTab, setEscortListingTab] = useState<'todos' | 'premium'>(() =>
    savedBrowse?.escortListingTab === 'premium' ? 'premium' : 'todos'
  )
  /** Sexo gratis: filtro ubicación fija / móvil */
  const [locationModeFilter, setLocationModeFilter] = useState<'all' | 'fixed' | 'mobile'>('all')
  const [dismissedEscortPremiumBanner, setDismissedEscortPremiumBanner] = useState(
    () => localStorage.getItem('cap_dismissedEscortPremiumBanner') === '1'
  )

  const DIST_OPTIONS = [5, 10, 25, 50, 100]
  const roamRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLElement>(null)
  const [headerHeight, setHeaderHeight] = useState(0)

  useEffect(() => {
    if (!routeSection) localStorage.setItem('cap_profileSection', selectedSection)
  }, [selectedSection, routeSection])

  useEffect(() => {
    if (routeSection) setSelectedSection(routeSection)
  }, [routeSection])

  // Solo sincronizar género desde la URL cuando hay categoría SEO.
  // En /perfiles NO forzar 'all' — conserva el filtro restaurado al Volver.
  useEffect(() => {
    if (routeCategory?.id) setSelectedGender(routeCategory.id)
  }, [routeCategory?.id])

  useEffect(() => {
    if (seoCity) {
      setCitySearch(seoCity.name)
      if (seoCity.lat != null && seoCity.lng != null) {
        setUserLocation({ lat: seoCity.lat, lng: seoCity.lng })
      }
      setShowGeoPopup(false)
    }
  }, [seoCity?.slug])

  // Persistir filtros de listado (al Volver desde un perfil se restauran)
  useEffect(() => {
    saveBrowseFilters({
      selectedSection,
      selectedGender,
      activityFilter,
      escortListingTab,
      searchQuery,
      minAge,
      maxAge,
      maxDistance,
      citySearch,
      returnPath: `${location.pathname}${location.search}`,
    })
  }, [
    selectedSection,
    selectedGender,
    activityFilter,
    escortListingTab,
    searchQuery,
    minAge,
    maxAge,
    maxDistance,
    citySearch,
    location.pathname,
    location.search,
  ])

  const visibleGenderFilters = useMemo(
    () =>
      selectedSection === 'sexo_gratis'
        ? GENDER_FILTERS.filter((f) => !SEXO_GRATIS_HIDDEN_GENDERS.has(f.id))
        : GENDER_FILTERS,
    [selectedSection]
  )

  // Si el filtro activo no existe en Sexo gratis, volver a "Todas"
  useEffect(() => {
    if (selectedSection === 'sexo_gratis' && SEXO_GRATIS_HIDDEN_GENDERS.has(selectedGender)) {
      setSelectedGender('all')
    }
  }, [selectedSection, selectedGender])

  const activeCategorySlug = getCategoryByGenderId(selectedGender)?.slug || null

  const clearCityFilter = () => {
    setCitySearch('')
    setUserLocation(null)
    localStorage.removeItem('cap_citySearch')
    localStorage.removeItem('cap_userLocation')
    try {
      sessionStorage.removeItem('cap_sessionLoc')
      sessionStorage.removeItem('cap_geoDone')
    } catch {
      /* ignore */
    }
    // Si estamos en URL de ciudad SEO, salir a /perfiles para dejar de filtrar
    if (seoCity || location.pathname.startsWith('/putas/') || location.pathname.startsWith('/sexo-gratis/')) {
      navigate('/perfiles')
    } else {
      setShowGeoPopup(true)
    }
  }

  const changeSection = (section: ProfileSection) => {
    setSelectedSection(section)
    if (seoCity) {
      navigate(getCityPath(section, seoCity, activeCategorySlug))
    }
  }

  const changeGender = (genderId: string) => {
    setSelectedGender(genderId)
    if (seoCity && routeSection) {
      const catSlug = getCategoryByGenderId(genderId)?.slug || null
      navigate(getCityPath(routeSection, seoCity, catSlug))
    }
  }

  const seoMeta = seoCity
    ? getCitySeoMeta(seoCity, selectedSection, activeCategorySlug)
    : null
  const seoBody = seoCity
    ? getCitySeoBody(seoCity, selectedSection, activeCategorySlug)
    : null
  const nearbyCities = useMemo(
    () => (seoCity ? getNearbyMunicipalities(seoCity, 8) : []),
    [seoCity]
  )

  useEffect(() => {
    loadProfiles()
  }, [selectedGender, selectedSection, seoCity?.name, escortListingTab, locationModeFilter])

  // Badge de privados sin leer en el chat global
  useEffect(() => {
    let cancelled = false
    const poll = async () => {
      try {
        const guestId = localStorage.getItem('cap_globalChatGuestId')
        if (!guestId) {
          if (!cancelled) setChatUnread(0)
          return
        }
        const { api } = await import('@/services/api')
        const res = await api.get('/global-chat/unread', { params: { guestId } })
        if (!cancelled) setChatUnread(res.data.unread || 0)
      } catch {
        /* ignore */
      }
    }
    poll()
    const t = window.setInterval(poll, 8000)
    return () => {
      cancelled = true
      window.clearInterval(t)
    }
  }, [])

  // Solo logo + ESCORTS/SEXO GRATIS están fixed; medir su alto
  useEffect(() => {
    const el = headerRef.current
    if (!el) return
    const observer = new ResizeObserver(() => {
      setHeaderHeight(el.offsetHeight)
    })
    observer.observe(el)
    setHeaderHeight(el.offsetHeight)
    return () => observer.disconnect()
  }, [selectedSection, isAuthenticated, hasProfile])

  const sortByDistance = (list: any[], loc: { lat: number; lng: number } | null) => {
    if (!loc) return list
    return [...list].sort((a, b) => {
      const hasA = a.latitude != null && a.longitude != null
      const hasB = b.latitude != null && b.longitude != null
      if (!hasA && !hasB) return 0
      if (!hasA) return 1
      if (!hasB) return -1
      return haversineKm(loc.lat, loc.lng, a.latitude, a.longitude) -
             haversineKm(loc.lat, loc.lng, b.latitude, b.longitude)
    })
  }

  /**
   * Búsqueda por ciudad (remate PDF):
   * 1) perfiles de esa ciudad
   * 2) recomendados (premium / roaming)
   * 3) resto por proximidad
   * Así las páginas SEO nunca quedan vacías.
   */
  const sortForCitySearch = (
    list: any[],
    cityName: string,
    loc: { lat: number; lng: number } | null
  ) => {
    const byDist = sortByDistance(list, loc)
    const city: any[] = []
    const recommended: any[] = []
    const rest: any[] = []
    for (const p of byDist) {
      if (cityNameMatches(p.city, cityName)) city.push(p)
      else if (p.isPremium || p.isRoaming) recommended.push(p)
      else rest.push(p)
    }
    return [...city, ...recommended, ...rest]
  }

  const loadProfiles = async (loc?: { lat: number; lng: number } | null) => {
    setIsLoading(true)
    try {
      // Sin filtrar por ciudad en API: traemos todos y ordenamos en cliente
      // (ciudad → recomendados → proximidad) para evitar páginas vacías.
      const params: Record<string, string> = { profileType: selectedSection }
      if (selectedGender !== 'all') params.gender = selectedGender
      if (selectedSection === 'escort' && escortListingTab === 'premium') {
        params.premiumOnly = '1'
      }
      if (selectedSection === 'sexo_gratis' && locationModeFilter !== 'all') {
        params.locationMode = locationModeFilter
      }

      const { profiles: all } = await fetchPublicProfiles(params)
      const unique = all.filter(
        (p: any, i: number, self: any[]) => i === self.findIndex((x) => x.id === p.id)
      )
      const currentLoc =
        loc !== undefined
          ? loc
          : userLocation ||
            (seoCity?.lat != null && seoCity?.lng != null
              ? { lat: seoCity.lat, lng: seoCity.lng }
              : null)

      const sorted = seoCity
        ? sortForCitySearch(unique, seoCity.name, currentLoc)
        : sortByDistance(unique, currentLoc)

      const cityExactCount = seoCity
        ? sorted.filter((p) => cityNameMatches(p.city, seoCity.name)).length
        : sorted.length

      setProfiles(sorted)
      setProfileTotal(seoCity ? cityExactCount : sorted.length)
      setRoamProfiles(
        selectedSection === 'escort' ? sorted.filter((p: any) => p.isRoaming) : []
      )

      // Carrusel Premium Sexo gratis (~10 km), estilo Destacamos
      if (selectedSection === 'sexo_gratis') {
        const premium = sorted.filter((p: any) => {
          if (!p.isPremium) return false
          if (!currentLoc || p.latitude == null || p.longitude == null) return true
          return haversineKm(currentLoc.lat, currentLoc.lng, p.latitude, p.longitude) <= 10
        })
        setPremiumCarouselProfiles(sortByDistance(premium, currentLoc))
      } else {
        setPremiumCarouselProfiles([])
      }

      // Si la ciudad tiene pocos exactos, los no-ciudad ya vienen mezclados como recomendados/proximidad
      setNearbyProfiles([])
    } catch {
      setProfiles([])
      setProfileTotal(0)
      setNearbyProfiles([])
      setPremiumCarouselProfiles([])
    } finally {
      setIsLoading(false)
    }
  }

  // Reordenar perfiles existentes cuando se obtiene la ubicación del usuario
  useEffect(() => {
    if (userLocation && profiles.length > 0) {
      setProfiles((prev) =>
        seoCity
          ? sortForCitySearch(prev, seoCity.name, userLocation)
          : sortByDistance(prev, userLocation)
      )
      setRoamProfiles(prev => sortByDistance(prev, userLocation))
      setPremiumCarouselProfiles(prev =>
        sortByDistance(
          prev.filter((p) => {
            if (p.latitude == null || p.longitude == null) return true
            return haversineKm(userLocation.lat, userLocation.lng, p.latitude, p.longitude) <= 10
          }),
          userLocation
        )
      )
    }
  }, [userLocation])

  const filteredProfiles = profiles.filter((p) => {
    if (searchQuery && !p.title?.toLowerCase().includes(searchQuery.toLowerCase())) return false
    if (quickKeyword && selectedSection === 'escort') {
      const stem = QUICK_KEYWORDS.find((k) => k.id === quickKeyword)?.stem || quickKeyword
      if (!normalizeText(p.title).includes(stem) && !normalizeText((p as any).aboutMe).includes(stem)) return false
    }
    if (minAge && p.age < parseInt(minAge)) return false
    if (maxAge && p.age > parseInt(maxAge)) return false
    if (maxDistance && userLocation && p.latitude != null && p.longitude != null) {
      const dist = haversineKm(userLocation.lat, userLocation.lng, p.latitude, p.longitude)
      if (dist > maxDistance) return false
    }
    if (activityFilter === 'online' && !p.isOnline) return false
    if (activityFilter === '2m' || activityFilter === '4m') {
      const cutoff = monthsAgo(activityFilter === '2m' ? 2 : 4)
      const ref = p.lastSeenAt || p.createdAt || p.updatedAt
      if (!ref || new Date(ref).getTime() < cutoff.getTime()) return false
    }
    return true
  })

  const handleProfileClick = (profileId: string, index: number) => {
    sessionStorage.setItem('browseProfiles', JSON.stringify(filteredProfiles.map(p => p.id)))
    sessionStorage.setItem('browseIndex', String(index))
    // Snapshot explícito antes de salir (Index se desmonta al navegar)
    saveBrowseFilters({
      selectedSection,
      selectedGender,
      activityFilter,
      escortListingTab,
      searchQuery,
      minAge,
      maxAge,
      maxDistance,
      citySearch,
      returnPath: `${location.pathname}${location.search}`,
    })
    navigate(`/profile/${profileId}`)
  }

  const handleEscortAccess = () => {
    if (isAuthenticated && hasProfile) navigate('/edit-profile')
    else if (isAuthenticated) navigate('/create-profile')
    else navigate('/register')
  }

  const handleShare = () => {
    const msg = encodeURIComponent(
      '🔥 Novedad en Caperucitas.com: nueva sección SEXO GRATIS + escorts cerca de ti.\n\n' +
      'Encuentros consensuados sin pagar, o compañía profesional si lo prefieres.\n\n' +
      '👉 https://www.caperucitas.com'
    )
    window.open(`https://wa.me/?text=${msg}`, '_blank')
  }

  const scrollRoam = (dir: 'left' | 'right') => {
    if (roamRef.current) {
      roamRef.current.scrollBy({ left: dir === 'left' ? -300 : 300, behavior: 'smooth' })
    }
  }

  return (
    <div className="min-h-screen bg-gray-950">
      {seoMeta && seoCity ? (
        <SeoHead
          title={seoMeta.title}
          description={seoMeta.description}
          canonical={getCityCanonical(selectedSection, seoCity, activeCategorySlug)}
          keywords={seoMeta.keywords}
          jsonLd={[
            {
              '@context': 'https://schema.org',
              '@type': 'WebPage',
              name: seoMeta.title,
              description: seoMeta.description,
              url: getCityCanonical(selectedSection, seoCity, activeCategorySlug),
              inLanguage: 'es-ES',
              about: {
                '@type': 'Place',
                name: seoCity.name,
                ...(seoCity.lat != null && seoCity.lng != null
                  ? {
                      geo: {
                        '@type': 'GeoCoordinates',
                        latitude: seoCity.lat,
                        longitude: seoCity.lng,
                      },
                    }
                  : {}),
              },
            },
            ...(seoBody?.faq && seoBody.faq.length > 0
              ? [
                  {
                    '@context': 'https://schema.org',
                    '@type': 'FAQPage',
                    mainEntity: seoBody.faq.map((item) => ({
                      '@type': 'Question',
                      name: item.q,
                      acceptedAnswer: {
                        '@type': 'Answer',
                        text: item.a,
                      },
                    })),
                  },
                ]
              : []),
            ...(filteredProfiles.length > 0
              ? [
                  {
                    '@context': 'https://schema.org',
                    '@type': 'ItemList',
                    name: seoMeta.title,
                    numberOfItems: Math.min(filteredProfiles.length, 24),
                    itemListElement: filteredProfiles.slice(0, 24).map((p, i) => ({
                      '@type': 'ListItem',
                      position: i + 1,
                      url: `${SITE_URL}/profile/${p.id}`,
                      name: p.title || `Perfil ${i + 1}`,
                    })),
                  },
                ]
              : []),
          ]}
        />
      ) : (
        <SeoHead
          title={
            selectedSection === 'sexo_gratis'
              ? 'Sexo gratis cerca de ti | Caperucitas'
              : 'Escorts y acompañantes en España | Caperucitas'
          }
          description="Directorio de escorts y sexo gratis consensuado en España. Filtra por ciudad y categoría."
          canonical={`${SITE_URL}/perfiles`}
        />
      )}

      {/* ── Popup geolocalización obligatorio ── */}
      {showGeoPopup && (
        <div className="fixed inset-0 z-[99999] flex items-center justify-center px-4"
          style={{ background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(6px)' }}
        >
          <div className="w-full max-w-sm bg-gray-900 rounded-2xl border border-gray-700 shadow-2xl overflow-hidden animate-fade-in">
            {/* Cabecera visual */}
            <div className="bg-gradient-to-br from-red-700 to-red-900 px-6 pt-8 pb-6 text-center">
              <div className="w-16 h-16 bg-white/10 rounded-full flex items-center justify-center mx-auto mb-3">
                <MapPin className="w-8 h-8 text-white" />
              </div>
              <h2 className="text-white text-xl font-black">¿Dónde estás?</h2>
              <p className="text-red-200 text-sm mt-1">Para ver las Caperucitas más cercanas a ti</p>
            </div>

            {/* Cuerpo */}
            <div className="px-6 py-5 space-y-3">
              <button
                onClick={handleGeoAllow}
                disabled={geoDetecting}
                className="w-full flex items-center justify-center gap-3 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-black text-base py-4 rounded-xl transition-all active:scale-95"
              >
                {geoDetecting ? (
                  <>
                    <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    Detectando ubicación...
                  </>
                ) : (
                  <>
                    <MapPin className="w-5 h-5" />
                    Permitir mi ubicación
                  </>
                )}
              </button>

              <button
                onClick={() => { setShowCityModal(true); setShowGeoPopup(false) }}
                className="w-full py-3 rounded-xl border border-gray-700 text-gray-300 hover:text-white hover:border-gray-500 text-sm font-semibold transition-colors"
              >
                Elegir ciudad manualmente
              </button>

              <p className="text-center text-gray-600 text-xs pt-1">
                Solo se usa para ordenar perfiles por cercanía.<br/>No guardamos tu ubicación.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Header fijo Index: INFO + Entrar/Mi cuenta + ESCORTS/SEXO GRATIS (el resto scrollea) */}
      <header ref={headerRef} className="fixed top-0 left-0 right-0 z-50 bg-gray-900/95 backdrop-blur border-b border-gray-800 shadow-lg">
        <div className="max-w-7xl mx-auto px-3 flex items-center justify-between h-14 gap-2">
          <Logo size="sm" />
          <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={() => setShowIndexInfoMenu(true)}
              className="inline-flex items-center gap-1 bg-gray-800 hover:bg-gray-700 text-emerald-300 text-sm font-black px-2.5 sm:px-3 py-2 rounded-lg transition-colors"
              title="Menú de información"
              aria-label="Abrir menú Info"
            >
              <Info className="w-4 h-4" />
              <span className="hidden xs:inline sm:inline">Info</span>
            </button>
            {isAuthenticated ? (
              <>
                <button
                  type="button"
                  onClick={handleSalir}
                  className="text-gray-300 hover:text-white text-sm font-semibold px-2 py-2 transition-colors inline-flex items-center gap-1"
                  title="Salir"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="text-xs sm:text-sm">Salir</span>
                </button>
                {hasProfile && (
                  <button
                    onClick={() => navigate('/app/inbox')}
                    className="relative bg-gray-700 hover:bg-gray-600 text-white text-sm font-bold px-2.5 sm:px-3 py-2 rounded-lg transition-colors inline-flex items-center gap-1.5"
                    title="Buzón"
                  >
                    <Mail className="w-4 h-4" />
                    <span className="text-xs sm:text-sm">Buzón</span>
                    {unreadMessagesCount > 0 && (
                      <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                        {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                      </span>
                    )}
                  </button>
                )}
                <button
                  onClick={handleEscortAccess}
                  className="bg-red-600 hover:bg-red-700 text-white text-sm font-bold px-3 sm:px-4 py-2 rounded-lg transition-colors"
                >
                  Mi cuenta
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleSalir}
                  className="text-gray-300 hover:text-white text-sm font-semibold px-2 py-2 transition-colors hidden sm:inline"
                  title="Salir"
                >
                  Salir
                </button>
                <button
                  onClick={() => navigate('/login')}
                  className="bg-gray-700 hover:bg-gray-600 text-white text-sm font-bold px-3 py-2 rounded-lg transition-colors"
                >
                  Entrar
                </button>
                <button
                  onClick={() => navigate('/register')}
                  className="bg-red-600 hover:bg-red-700 text-white text-sm font-bold px-3 py-2 rounded-lg transition-colors hidden sm:inline"
                >
                  Crear cuenta
                </button>
              </>
            )}
          </div>
        </div>

        <div className="border-t border-gray-800 px-3 py-2.5 bg-gray-950/80">
          <div className="max-w-7xl mx-auto flex items-center gap-2">
            <div className="grid grid-cols-2 gap-2 p-1 bg-gray-800 rounded-xl flex-1">
              <button
                onClick={() => changeSection('escort')}
                className={`relative py-2.5 rounded-lg text-sm font-black transition-all ${
                  selectedSection === 'escort'
                    ? 'bg-red-600 text-white shadow-lg shadow-red-900/40'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                ESCORTS
              </button>
              <button
                onClick={() => changeSection('sexo_gratis')}
                className={`relative py-2.5 rounded-lg text-sm font-black transition-all ${
                  selectedSection === 'sexo_gratis'
                    ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-900/40'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                SEXO GRATIS
                <span className="absolute -top-1.5 -right-1 bg-yellow-400 text-gray-900 text-[9px] font-black px-1.5 py-0.5 rounded-full">
                  NUEVO
                </span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowSexoGratisInfo(true)}
              className="flex-shrink-0 w-9 h-9 rounded-full bg-gray-800 hover:bg-gray-700 text-emerald-400 flex items-center justify-center transition-colors"
              title="Información rápida sobre Sexo gratis"
              aria-label="Información rápida sobre Sexo gratis"
            >
              <Info className="w-4 h-4" />
            </button>
          </div>
          <div className="max-w-7xl mx-auto mt-2">
            <ShareWhatsAppBanner />
          </div>
          {selectedSection === 'sexo_gratis' && (
            <div className="max-w-7xl mx-auto mt-2">
              <Link
                to="/cruising"
                className="flex items-center justify-center gap-2 w-full rounded-lg bg-[#1f4d2b] hover:bg-[#26603a] border border-emerald-400/60 text-white font-black text-sm sm:text-base py-2.5 tracking-wide transition-colors"
              >
                <MapPin className="w-4 h-4" /> ENTRA EN LA ZONA CRUISING GAY
              </Link>
            </div>
          )}
        </div>
      </header>

      <IndexInfoMenu open={showIndexInfoMenu} onClose={() => setShowIndexInfoMenu(false)} />

      <SexoGratisInfoModal
        isOpen={showSexoGratisInfo}
        onClose={() => setShowSexoGratisInfo(false)}
      />

      {/* Modal de búsqueda de ciudad */}
      {showCityModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center px-4">
          {/* Fondo oscuro */}
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setShowCityModal(false)} />

          {/* Panel */}
          <div className="relative w-full max-w-md mx-auto bg-gray-900 rounded-2xl shadow-2xl border border-gray-700 overflow-hidden">
            {/* Cabecera */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-800">
              <h2 className="text-white font-bold text-lg">Cambiar ubicación</h2>
              <button onClick={() => setShowCityModal(false)} className="text-gray-400 hover:text-white transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-4 space-y-4">
              {/* Botón usar mi ubicación */}
              <button
                onClick={handleUseMyLocation}
                disabled={isDetectingModal}
                className="w-full flex items-center justify-center gap-3 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-bold text-base py-4 rounded-xl transition-all active:scale-95"
              >
                {isDetectingModal ? (
                  <>
                    <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    Detectando...
                  </>
                ) : (
                  <>
                    <MapPin className="w-5 h-5" />
                    Usar mi ubicación actual
                  </>
                )}
              </button>

              {/* Separador */}
              <div className="flex items-center gap-3">
                <div className="flex-1 h-px bg-gray-700" />
                <span className="text-gray-500 text-xs">o busca tu ciudad</span>
                <div className="flex-1 h-px bg-gray-700" />
              </div>

              {/* Input búsqueda */}
              <div className="flex items-center gap-2 bg-gray-800 rounded-xl px-4 py-3 border border-gray-700 focus-within:border-red-500 transition-colors">
                <Search className="w-4 h-4 text-gray-400 flex-shrink-0" />
                <input
                  type="text"
                  placeholder="Buscar ciudad en España..."
                  value={modalSearch}
                  onChange={(e) => setModalSearch(e.target.value)}
                  autoFocus
                  className="bg-transparent text-white text-sm focus:outline-none w-full placeholder-gray-500"
                  autoComplete="off"
                />
                {modalSearch && (
                  <button onClick={() => setModalSearch('')} className="text-gray-400 hover:text-white">
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Resultados */}
              <div className="max-h-64 overflow-y-auto rounded-xl">
                {modalSearch.length < 2 ? (
                  <div className="flex flex-col items-center justify-center py-8 gap-2 text-gray-500">
                    <Search className="w-10 h-10 opacity-30" />
                    <p className="text-sm font-medium">Escribe al menos 2 letras para buscar</p>
                    <p className="text-xs opacity-60">Ejemplo: Vilafant, Figueres, Gerona...</p>
                  </div>
                ) : isSearchingCity ? (
                  <div className="flex items-center justify-center py-8 gap-2 text-gray-500">
                    <span className="w-5 h-5 border-2 border-gray-500 border-t-white rounded-full animate-spin" />
                    <span className="text-sm">Buscando...</span>
                  </div>
                ) : nominatimResults.length === 0 ? (
                  <p className="text-center text-gray-500 text-sm py-6">Sin resultados para "{modalSearch}"</p>
                ) : (
                  <div className="space-y-0.5">
                    {nominatimResults.map((place, i) => (
                      <button
                        key={i}
                        onClick={() => goToCity(place.name, place.lat, place.lng)}
                        className="w-full flex items-start gap-3 px-4 py-3 text-left hover:bg-gray-800 rounded-xl transition-colors"
                      >
                        <MapPin className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                        <div>
                          <p className="text-white text-sm font-medium">{place.name}</p>
                          <p className="text-gray-500 text-xs truncate max-w-[280px]">{place.displayName}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Espaciador dinámico — empuja el contenido justo debajo del header fixed */}
      <div style={{ paddingTop: headerHeight }} />

      {/* Filtros scrolleables (amarillo): TODOS/PREMIUM, ciudad, edad, géneros — suben y desaparecen */}
      <div className="bg-gray-900 border-b border-gray-800">
        {/* Tabs listado + filtros actividad (EN LÍNEA / 2m / 4m / TODOS) */}
        <div className="border-b border-gray-800 px-3 py-2 bg-gray-950">
          <div className="max-w-7xl mx-auto space-y-2">
            {selectedSection === 'escort' && (
              <div className="grid grid-cols-2 gap-2 p-1 bg-gray-800 rounded-xl w-full">
                <button
                  type="button"
                  onClick={() => setEscortListingTab('todos')}
                  className={`py-2 rounded-lg text-sm font-black transition-all ${
                    escortListingTab === 'todos'
                      ? 'bg-red-600 text-white shadow-lg shadow-red-900/40'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  TODOS
                </button>
                <button
                  type="button"
                  onClick={() => setEscortListingTab('premium')}
                  className={`py-2 rounded-lg text-sm font-black transition-all ${
                    escortListingTab === 'premium'
                      ? 'bg-amber-500 text-gray-900 shadow-lg shadow-amber-900/40'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  PREMIUM
                </button>
              </div>
            )}

            {selectedSection === 'sexo_gratis' && (
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-gray-800 rounded-xl w-full">
                {(
                  [
                    { id: 'all' as const, label: 'TODAS' },
                    { id: 'fixed' as const, label: '📍 FIJA' },
                    { id: 'mobile' as const, label: '📶 MÓVIL' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLocationModeFilter(opt.id)}
                    className={`py-2 rounded-lg text-xs sm:text-sm font-black transition-all ${
                      locationModeFilter === opt.id
                        ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-900/40'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {/* Remate PDF: EN LÍNEA abre desplegable con antigüedad; por defecto TODOS */}
            <div className="relative flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setShowActivityMenu((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black transition-all ${
                  ACTIVITY_OPTIONS.find((o) => o.id === activityFilter)?.color ||
                  'bg-gray-800 text-gray-300'
                }`}
              >
                <Wifi className="w-3.5 h-3.5" />
                {ACTIVITY_OPTIONS.find((o) => o.id === activityFilter)?.label || 'TODOS'}
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showActivityMenu ? 'rotate-180' : ''}`} />
              </button>

              <Link
                to="/contenido-x"
                className="inline-flex items-center px-3 py-2 rounded-xl text-xs font-black bg-white text-gray-900 hover:bg-gray-100 transition-all"
              >
                VENTA DE CONTENIDOS X
              </Link>

              {ACTIVITY_OPTIONS.filter((o) => o.id !== activityFilter).slice(0, 3).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setActivityFilter(opt.id)
                    setShowActivityMenu(false)
                  }}
                  className={`hidden sm:inline-flex px-3 py-2 rounded-xl text-[10px] font-black transition-all ${
                    activityFilter === opt.id ? opt.color : 'bg-gray-800 text-gray-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}

              {showActivityMenu && (
                <div className="absolute left-0 top-full mt-1 z-40 w-56 bg-gray-900 border border-gray-700 rounded-xl shadow-2xl overflow-hidden">
                  {ACTIVITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setActivityFilter(opt.id)
                        setShowActivityMenu(false)
                      }}
                      className={`w-full text-left px-4 py-3 text-xs font-black transition-colors ${
                        activityFilter === opt.id
                          ? opt.color
                          : 'text-gray-300 hover:bg-gray-800'
                      }`}
                    >
                      {opt.label}
                      {opt.id === 'all' && (
                        <span className="block text-[10px] font-normal text-gray-400 mt-0.5">
                          Incluye todos los perfiles (recomendado)
                        </span>
                      )}
                      {opt.id === 'online' && (
                        <span className="block text-[10px] font-normal text-gray-400 mt-0.5">
                          Solo conectados ahora
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Selector de vista — misma URL (SEO: sin páginas duplicadas) */}
        <div className="border-b border-gray-800 px-3 py-2 bg-gray-950/90">
          <div className="max-w-7xl mx-auto">
            <div className="grid grid-cols-2 gap-2 p-1 bg-gray-800 rounded-xl w-full">
              <button
                type="button"
                onClick={() => changeListingView('rapida')}
                className={`py-2 rounded-lg text-sm font-black transition-all ${
                  listingView === 'rapida'
                    ? 'bg-yellow-400 text-gray-900 shadow-lg shadow-yellow-900/30'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                VISTA RÁPIDA
              </button>
              <button
                type="button"
                onClick={() => changeListingView('extensa')}
                className={`py-2 rounded-lg text-sm font-black transition-all ${
                  listingView === 'extensa'
                    ? 'bg-yellow-400 text-gray-900 shadow-lg shadow-yellow-900/30'
                    : 'text-gray-400 hover:text-white'
                }`}
              >
                VISTA EXTENSA
              </button>
            </div>
          </div>
        </div>

        <div className="px-3 py-2 border-b border-gray-800">
          <div className="max-w-7xl mx-auto flex items-center gap-2 flex-wrap">
            <button
              onClick={() => { setModalSearch(''); setShowCityModal(true) }}
              className="flex-1 min-w-[130px] max-w-[220px] flex items-center gap-1.5 bg-gray-800 hover:bg-gray-700 rounded-full px-3 py-1.5 transition-colors"
            >
              <MapPin className="w-3.5 h-3.5 text-red-400 flex-shrink-0" />
              <span className={`text-sm truncate ${citySearch ? 'text-white font-medium' : 'text-gray-400'}`}>
                {citySearch || 'Ciudad...'}
              </span>
              {citySearch && (
                <span
                  role="button"
                  onClick={(e) => { e.stopPropagation(); clearCityFilter() }}
                  className="ml-auto text-gray-400 hover:text-white flex-shrink-0"
                >
                  <X className="w-3 h-3" />
                </span>
              )}
            </button>
            <button
              onClick={() => { setShowAgeFilter(v => !v); setShowDistFilter(false) }}
              className={`flex-shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-full text-sm font-semibold transition-colors ${showAgeFilter || minAge || maxAge ? 'bg-yellow-500 text-gray-900' : 'bg-gray-800 text-gray-300 hover:bg-gray-700'}`}
            >
              EDAD {minAge || maxAge ? `${minAge||'0'}-${maxAge||'99'}` : ''}
            </button>
            <button
              onClick={() => { setShowDistFilter(v => !v); setShowAgeFilter(false) }}
              className={`flex-shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-full text-sm font-semibold transition-colors ${maxDistance ? 'bg-blue-500 text-white' : 'bg-gray-800 text-gray-300 hover:bg-gray-700'}`}
              title={userLocation ? 'Filtrar por distancia' : 'Activa la ubicación para usar este filtro'}
            >
              {maxDistance ? `≤${maxDistance}km` : 'KM'}
            </button>
            <button
              onClick={handleShare}
              className="flex-shrink-0 p-2 rounded-full bg-[#25D366] text-white hover:bg-[#1ebe5d] transition-colors"
              title="Compartir en WhatsApp"
            >
              <Share2 className="w-4 h-4" />
            </button>
            <div className="flex items-center bg-gray-800 rounded-full px-3 py-1.5 flex-1 min-w-[100px]">
              <Search className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
              <input
                type="text"
                placeholder="Nombre..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-transparent text-white text-sm pl-2 focus:outline-none w-full"
              />
            </div>
          </div>
          {showAgeFilter && (
            <div className="max-w-7xl mx-auto flex items-center gap-3 pt-2">
              <span className="text-gray-400 text-xs">Edad entre:</span>
              <input
                type="number"
                placeholder="Min"
                min={18} max={99}
                value={minAge}
                onChange={(e) => setMinAge(e.target.value)}
                className="w-16 bg-gray-800 text-white text-sm rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-red-500"
              />
              <span className="text-gray-400 text-xs">y</span>
              <input
                type="number"
                placeholder="Max"
                min={18} max={99}
                value={maxAge}
                onChange={(e) => setMaxAge(e.target.value)}
                className="w-16 bg-gray-800 text-white text-sm rounded-lg px-2 py-1 focus:outline-none focus:ring-1 focus:ring-red-500"
              />
              {(minAge || maxAge) && (
                <button onClick={() => { setMinAge(''); setMaxAge('') }} className="text-gray-400 hover:text-white text-xs">Limpiar</button>
              )}
            </div>
          )}
          {showDistFilter && (
            <div className="max-w-7xl mx-auto pt-2">
              {!userLocation ? (
                <p className="text-yellow-400 text-xs">⚠️ Activa tu ubicación para filtrar por distancia</p>
              ) : (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-gray-400 text-xs flex-shrink-0">Máx. distancia:</span>
                  {DIST_OPTIONS.map(km => (
                    <button
                      key={km}
                      onClick={() => setMaxDistance(maxDistance === km ? null : km)}
                      className={`px-3 py-1 rounded-full text-xs font-bold transition-colors ${
                        maxDistance === km ? 'bg-blue-500 text-white' : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                      }`}
                    >
                      {km} km
                    </button>
                  ))}
                  {maxDistance && (
                    <button onClick={() => setMaxDistance(null)} className="text-gray-400 hover:text-white text-xs">
                      Limpiar
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-3 py-2">
          <div className="max-w-7xl mx-auto flex items-center gap-2 overflow-x-auto no-scrollbar">
            {visibleGenderFilters.map((f) => (
              <button
                key={f.id}
                onClick={() => changeGender(f.id)}
                className={`flex-shrink-0 px-4 py-1.5 rounded-full text-sm font-semibold transition-colors ${
                  selectedGender === f.id ? 'bg-red-600 text-white' : 'bg-gray-800 text-gray-300 hover:bg-gray-700'
                }`}
              >
                {f.label}
              </button>
            ))}
            {selectedSection === 'escort' &&
              QUICK_KEYWORDS.map((k) => (
                <button
                  key={k.id}
                  onClick={() => setQuickKeyword((cur) => (cur === k.id ? '' : k.id))}
                  className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs sm:text-sm font-black transition-colors bg-yellow-400 text-gray-900 hover:bg-yellow-300 ${
                    quickKeyword === k.id ? 'ring-2 ring-white' : ''
                  }`}
                  aria-pressed={quickKeyword === k.id}
                >
                  {k.label}
                </button>
              ))}
          </div>
        </div>
      </div>

      {/* Banner principal — scrollea con el resto */}
      <a href="/" className="w-full block overflow-hidden">
        <img
          src="/logo-caperucitas.jpeg"
          alt="Caperucitas.com"
          className="w-full block"
          style={{ height: 'auto', maxHeight: 'none', display: 'block' }}
        />
      </a>

      <main className="max-w-7xl mx-auto px-3 py-4 space-y-6">

        {seoMeta && seoCity && seoBody && (
          <header className="space-y-3">
            <div className="space-y-1">
              <h1 className="text-xl md:text-2xl font-black text-white">{seoMeta.h1}</h1>
              <p className="text-gray-400 text-sm">{seoMeta.subtitle}</p>
              {!isLoading && (
                <p className="text-red-400 text-sm font-bold">
                  {profileTotal === 1
                    ? '1 perfil activo ahora'
                    : `${profileTotal} perfiles activos ahora`}
                  {selectedSection === 'sexo_gratis' ? ' · Sexo gratis' : ' · Escorts'}
                  {' '}en {seoCity.name}
                </p>
              )}
            </div>
            <div className="text-gray-400 text-sm leading-relaxed space-y-2 max-w-3xl">
              <p>{seoBody.intro}</p>
              {seoBody.localNote && (
                <p className="text-gray-500 text-xs">{seoBody.localNote}</p>
              )}
              <p className="text-gray-500 text-xs">{seoBody.disclaimer}</p>
            </div>
            {seoBody.faq && seoBody.faq.length > 0 && (
              <div className="space-y-2 max-w-3xl">
                {seoBody.faq.map((item) => (
                  <details
                    key={item.q}
                    className="bg-gray-900/50 border border-gray-800 rounded-lg px-3 py-2"
                  >
                    <summary className="text-white text-sm font-semibold cursor-pointer">
                      {item.q}
                    </summary>
                    <p className="text-gray-400 text-xs mt-2 leading-relaxed">{item.a}</p>
                  </details>
                ))}
              </div>
            )}
          </header>
        )}

        {selectedSection === 'escort' && !dismissedEscortPremiumBanner && (
          <div className="flex items-start gap-2.5 bg-amber-900/20 border border-amber-800/40 rounded-xl px-3 py-3">
            <Info className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
            <div className="text-gray-300 text-xs flex-1 leading-relaxed space-y-1.5">
              <p>
                <strong className="text-amber-200">Premium gratis hasta el 1 de abril de 2027:</strong>{' '}
                teléfono y WhatsApp visibles si el anunciante los indicó al crear su perfil.
              </p>
              <p className="text-gray-400">
                También puedes contactar por mensaje interno. Sin caducidad de anuncios de momento.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDismissedEscortPremiumBanner(true)
                localStorage.setItem('cap_dismissedEscortPremiumBanner', '1')
              }}
              className="text-gray-500 hover:text-white flex-shrink-0 p-0.5"
              aria-label="Cerrar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {selectedSection === 'sexo_gratis' && !dismissedSexoGratisBanner && (
          <div className="flex items-start gap-2.5 bg-emerald-900/20 border border-emerald-800/40 rounded-xl px-3 py-3">
            <Info className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
            <div className="text-gray-300 text-xs flex-1 leading-relaxed space-y-1.5">
              <p>
                Encuentros consentidos sin compensación económica, si pides dinero o regalos, serás expulsado/a.
              </p>
              <p className="font-semibold text-white">
                Crear y mantener tu perfil en esta sección es siempre gratis. No tienes que pagar nada.
              </p>
              <p>
                <button
                  type="button"
                  onClick={() => setShowSexoGratisInfo(true)}
                  className="text-yellow-300 font-black underline underline-offset-2 hover:text-yellow-200"
                >
                  + INFO
                </button>
                {' '}
                Y recuerda: si no encuentras lo que buscas, en nuestra sección &quot;escorts&quot; puedes
                encontrar las chicas y chicos de pago cerca de ti.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDismissedSexoGratisBanner(true)
                localStorage.setItem('cap_dismissedSexoGratisBanner', '1')
              }}
              className="text-gray-500 hover:text-white flex-shrink-0 p-0.5"
              aria-label="Cerrar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {isLoading ? (
          <LoadingSpinner />
        ) : (
          <>
            {/* Carrusel Premium Sexo gratis (~10 km) */}
            {selectedSection === 'sexo_gratis' && premiumCarouselProfiles.length > 0 && (
              <section>
                <div className="bg-gradient-to-r from-emerald-500 to-teal-600 rounded-xl p-3 mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Crown className="w-5 h-5 text-white" />
                    <div>
                      <span className="text-white font-black text-lg tracking-wide">PREMIUM</span>
                      <span className="text-emerald-100 text-xs ml-2">(cerca de ti)</span>
                    </div>
                  </div>
                </div>
                <p className="text-gray-400 text-xs mb-3 px-1">
                  Perfiles Premium Sexo gratis en ~10 km. Más visibles y con teléfono/WhatsApp.
                </p>
                <div className="relative">
                  <button
                    onClick={() => scrollRoam('left')}
                    className="absolute left-0 top-1/2 -translate-y-1/2 z-10 bg-gray-900/80 hover:bg-gray-800 text-white rounded-full p-1.5 shadow-lg -ml-2"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div
                    ref={roamRef}
                    className="flex gap-3 overflow-x-auto no-scrollbar scroll-smooth pb-2"
                  >
                    {premiumCarouselProfiles.map((profile, index) => (
                      <div key={profile.id} className="flex-shrink-0 w-36">
                        <ProfileCard
                          profile={profile}
                          onClick={() => handleProfileClick(profile.id, index)}
                          compact
                        />
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={() => scrollRoam('right')}
                    className="absolute right-0 top-1/2 -translate-y-1/2 z-10 bg-gray-900/80 hover:bg-gray-800 text-white rounded-full p-1.5 shadow-lg -mr-2"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </section>
            )}

            {/* Sección ROAM (escorts) */}
            {selectedSection === 'escort' && roamProfiles.length > 0 && (
              <section>
                <div className="bg-gradient-to-r from-yellow-500 to-orange-500 rounded-xl p-3 mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Zap className="w-5 h-5 text-gray-900" fill="currentColor" strokeWidth={0} />
                    <div>
                      <span className="text-gray-900 font-black text-lg tracking-wide">PERFILES ROAM</span>
                      <span className="text-gray-800 text-xs ml-2">(CARRUSEL)</span>
                    </div>
                  </div>
                  <button
                    onClick={() => navigate('/roam')}
                    className="bg-gray-900/30 hover:bg-gray-900/50 text-gray-900 text-xs font-bold px-3 py-1 rounded-full transition-colors"
                  >
                    ¿Qué es ROAM?
                  </button>
                </div>
                <p className="text-gray-400 text-xs mb-3 px-1">
                  ⚡ Activa ROAM y aparece en las primeras posiciones de tu ciudad y alrededores
                </p>
                <div className="relative">
                  <button
                    onClick={() => scrollRoam('left')}
                    className="absolute left-0 top-1/2 -translate-y-1/2 z-10 bg-gray-900/80 hover:bg-gray-800 text-white rounded-full p-1.5 shadow-lg -ml-2"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div
                    ref={roamRef}
                    className="flex gap-3 overflow-x-auto no-scrollbar scroll-smooth pb-2"
                  >
                    {roamProfiles.map((profile, index) => (
                      <div key={profile.id} className="flex-shrink-0 w-36">
                        <ProfileCard
                          profile={profile}
                          onClick={() => handleProfileClick(profile.id, index)}
                          compact
                        />
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={() => scrollRoam('right')}
                    className="absolute right-0 top-1/2 -translate-y-1/2 z-10 bg-gray-900/80 hover:bg-gray-800 text-white rounded-full p-1.5 shadow-lg -mr-2"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </section>
            )}

            {/* Grid principal */}
            {filteredProfiles.length === 0 ? (
              <div className="space-y-6">
                <div className="bg-gray-900/60 border border-gray-800 rounded-xl p-5 text-left space-y-3">
                  <h2 className="text-white font-bold text-lg">
                    {seoBody?.emptyTitle || (selectedSection === 'sexo_gratis'
                      ? 'Aún no hay perfiles en esta zona'
                      : 'No hay perfiles disponibles')}
                  </h2>
                  <p className="text-gray-400 text-sm leading-relaxed">
                    {seoBody?.emptyText || 'Prueba a cambiar los filtros o explorar otra ciudad.'}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {selectedSection === 'sexo_gratis' && (
                      <button
                        onClick={() => changeSection('escort')}
                        className="bg-red-600 hover:bg-red-700 text-white font-bold px-4 py-2 rounded-xl transition-colors text-sm"
                      >
                        Ver escorts en {seoCity?.name || 'esta zona'}
                      </button>
                    )}
                    <button
                      onClick={() => navigate('/register')}
                      className="bg-emerald-700 hover:bg-emerald-600 text-white font-bold px-4 py-2 rounded-xl transition-colors text-sm"
                    >
                      Crear perfil gratis
                    </button>
                  </div>
                </div>

                {nearbyProfiles.length > 0 && (
                  <section>
                    <h2 className="text-white font-bold text-sm mb-3">
                      {seoBody?.nearbyTitle || 'Explora otros perfiles cerca de ti'}
                    </h2>
                    {listingView === 'extensa' ? (
                      <div className="divide-y divide-gray-800 border border-gray-800 rounded-xl overflow-hidden bg-gray-950">
                        {nearbyProfiles.map((profile, index) => (
                          <ProfileCardExtensa
                            key={profile.id}
                            profile={profile}
                            onClick={() => {
                              sessionStorage.setItem(
                                'browseProfiles',
                                JSON.stringify(nearbyProfiles.map((p) => p.id))
                              )
                              sessionStorage.setItem('browseIndex', String(index))
                              navigate(`/profile/${profile.id}`)
                            }}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2 md:gap-3">
                        {nearbyProfiles.map((profile, index) => (
                          <ProfileCard
                            key={profile.id}
                            profile={profile}
                            onClick={() => {
                              sessionStorage.setItem(
                                'browseProfiles',
                                JSON.stringify(nearbyProfiles.map((p) => p.id))
                              )
                              sessionStorage.setItem('browseIndex', String(index))
                              navigate(`/profile/${profile.id}`)
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                )}
              </div>
            ) : listingView === 'extensa' ? (
              <div className="divide-y divide-gray-800 border border-gray-800 rounded-xl overflow-hidden bg-gray-950">
                {filteredProfiles.map((profile, index) => (
                  <ProfileCardExtensa
                    key={profile.id}
                    profile={profile}
                    onClick={() => handleProfileClick(profile.id, index)}
                  />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2 md:gap-3">
                {filteredProfiles.map((profile, index) => (
                  <ProfileCard
                    key={profile.id}
                    profile={profile}
                    onClick={() => handleProfileClick(profile.id, index)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </main>

      {seoCity && nearbyCities.length > 0 && (
        <section className="max-w-7xl mx-auto px-3 pb-6">
          <h2 className="text-white font-bold text-sm mb-2">
            {selectedSection === 'escort' ? 'Putas y escorts cerca de' : 'Sexo gratis cerca de'} {seoCity.name}
          </h2>
          <div className="flex flex-wrap gap-2">
            {nearbyCities.map((city) => (
              <button
                key={city.slug}
                onClick={() => navigate(getCityPath(selectedSection, city, activeCategorySlug))}
                className="text-xs font-semibold px-3 py-1.5 rounded-full bg-gray-800 text-gray-300 hover:bg-gray-700 hover:text-white transition-colors"
              >
                {city.name}
              </button>
            ))}
            <button
              onClick={() => navigate('/ciudades')}
              className="text-xs font-semibold px-3 py-1.5 rounded-full border border-gray-700 text-gray-400 hover:text-white transition-colors"
            >
              Todas las ciudades →
            </button>
          </div>
        </section>
      )}

      {/* Texto legal - pequeño, antes del nav */}
      <div className="text-center py-4 px-4 pb-24">
        <div className="flex justify-center flex-wrap gap-3 text-xs text-gray-700">
          <button onClick={() => navigate('/privacidad')} className="hover:text-gray-400">Privacidad</button>
          <button onClick={() => navigate('/terminos')} className="hover:text-gray-400">Términos</button>
          <button onClick={() => navigate('/cookies')} className="hover:text-gray-400">Cookies</button>
          <button onClick={() => navigate('/normas')} className="hover:text-gray-400">Normas</button>
          <button onClick={() => navigate('/ciudades')} className="hover:text-gray-400">Ciudades</button>
          <button onClick={() => navigate('/blog')} className="hover:text-gray-400">Blog</button>
        </div>
        <p className="text-xs text-gray-800 mt-1">© {new Date().getFullYear()} Caperucitas.com</p>
      </div>

      {/* Barra de navegación fija inferior — estilo app */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 bg-gray-900 border-t border-gray-800 flex items-center justify-around h-16 safe-area-bottom shadow-2xl">
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="flex flex-col items-center gap-0.5 text-gray-400 hover:text-white transition-colors px-4"
        >
          <Home className="w-6 h-6" />
          <span className="text-[10px]">Navegar</span>
        </button>
        <button
          onClick={() => navigate('/roam')}
          className="flex flex-col items-center gap-0.5 text-yellow-400 hover:text-yellow-300 transition-colors px-4"
        >
          <Zap className="w-6 h-6" fill="currentColor" strokeWidth={0} />
          <span className="text-[10px]">ROAM</span>
        </button>
        <button
          onClick={handleShare}
          className="flex flex-col items-center gap-0.5 text-[#25D366] hover:text-[#1ebe5d] transition-colors px-4"
        >
          <Share2 className="w-6 h-6" />
          <span className="text-[10px]">Compartir</span>
        </button>
        <button
          onClick={() => setShowIndexInfoMenu(true)}
          className="flex flex-col items-center gap-0.5 text-gray-400 hover:text-white transition-colors px-4"
        >
          <Info className="w-6 h-6" />
          <span className="text-[10px]">Info</span>
        </button>
      </nav>

      {/* Chat global flotante (visitantes) */}
      <button
        type="button"
        onClick={() => navigate('/chat-global')}
        className="fixed bottom-20 right-3 z-50 flex items-center gap-2 bg-pink-600 hover:bg-pink-500 text-white font-black text-sm px-4 py-3 rounded-full shadow-xl shadow-pink-900/40"
        aria-label="Chat global"
      >
        <span className="relative">
          <MessagesSquare className="w-5 h-5" />
          {chatUnread > 0 && (
            <span className="absolute -top-2 -right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-yellow-400 text-gray-900 text-[10px] font-black flex items-center justify-center">
              {chatUnread > 99 ? '99+' : chatUnread}
            </span>
          )}
        </span>
        Chat
      </button>

      {/* Pop-up recomendar (visitantes) — 1 vez por semana */}
      <VisitorRecommendPromo />
    </div>
  )
}

function truncateText(text: string | null | undefined, max: number): string {
  if (!text) return ''
  const t = text.trim()
  if (t.length <= max) return t
  return `${t.slice(0, max - 1).trimEnd()}…`
}

/** VISTA EXTENSA — listado horizontal (foto izq. + textos). Misma URL que VISTA RÁPIDA. */
function ProfileCardExtensa({ profile, onClick }: { profile: any; onClick: () => void }) {
  const coverPhoto = getProfileCoverPhoto(profile)
  const genderMeta = profile.gender ? GENDER_LABELS[profile.gender] : null
  const about = truncateText(profile.aboutMe, 80)
  const offer = truncateText(profile.lookingFor, 185)
  const cityLabel = (profile.city || 'España').split(',')[0].trim()
  const profileUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/profile/${profile.id}`
      : `https://www.caperucitas.com/profile/${profile.id}`
  const waHref = getWhatsAppLink(
    profile.whatsapp,
    `Hola, he visto tu perfil en Caperucitas.com y quiero quedar contigo, ¿estás disponible?\n${profileUrl}`
  )

  return (
    <article
      className="flex gap-3 p-3 cursor-pointer hover:bg-gray-900/80 transition-colors"
      onClick={onClick}
    >
      <div className="w-28 sm:w-32 flex-shrink-0 aspect-[3/4] rounded-lg overflow-hidden bg-gray-800">
        {coverPhoto ? (
          <img
            src={coverPhoto.url}
            alt={profile.title}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-3xl">👤</div>
        )}
      </div>

      <div className="flex-1 min-w-0 flex flex-col gap-1">
        {/* Fila 1: nombre + edad + PREMIUM */}
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-blue-400 font-black text-sm sm:text-base uppercase leading-tight">
            {profile.title}
            {profile.age != null ? `, ${profile.age}` : ''}
          </h3>
          {profile.isPremium && (
            <div className="flex-shrink-0 flex flex-col items-center text-amber-400">
              <Crown className="w-4 h-4" />
              <span className="text-[8px] font-black tracking-wide">PREMIUM</span>
            </div>
          )}
        </div>

        {/* Fila 2: Sobre mí (máx. 80) */}
        {about && (
          <p className="text-blue-300/80 text-xs leading-snug">{about}</p>
        )}

        {/* Fila 3: Lo que busca / ofrezco (destacado en sexo gratis) */}
        {offer && (
          <div
            className={
              profile.profileType === 'sexo_gratis'
                ? 'bg-emerald-950/50 border border-emerald-600/40 rounded-lg px-2 py-1.5'
                : undefined
            }
          >
            {profile.profileType === 'sexo_gratis' && (
              <p className="text-emerald-400 text-[10px] font-black uppercase tracking-wide mb-0.5">
                Busca / ofrece
              </p>
            )}
            <p className="text-white text-xs sm:text-sm leading-snug font-medium">{offer}</p>
          </div>
        )}
        {profile.profileType === 'sexo_gratis' && (
          <span
            className={`inline-flex w-fit text-[10px] font-bold px-2 py-0.5 rounded-full ${
              profile.mobileLocationEnabled && profile.isOnline
                ? 'bg-sky-600 text-white'
                : 'bg-gray-700 text-gray-200'
            }`}
          >
            {profile.mobileLocationEnabled && profile.isOnline ? '📶 Ubicación móvil' : '📍 Ubicación fija'}
          </span>
        )}

        {/* Fila 4: ciudad / última conexión · categoría · contactos */}
        <div className="mt-auto pt-2 flex flex-wrap items-end gap-2">
          <div className="min-w-0 mr-1">
            <div className="flex items-center gap-1 text-gray-400 text-[11px]">
              <Eye className="w-3 h-3 flex-shrink-0" />
              <span className="truncate">{cityLabel}</span>
            </div>
            <p className={`text-[10px] mt-0.5 ${profile.isOnline ? 'text-green-400' : 'text-gray-500'}`}>
              {profile.isOnline ? 'En línea' : formatLastSeen(profile.lastSeenAt)}
            </p>
          </div>

          {genderMeta && (
            <span className={`${genderMeta.color} text-white text-[10px] font-bold px-2 py-0.5 rounded-full`}>
              {genderMeta.label}
            </span>
          )}

          <div className="flex flex-wrap gap-1.5 ml-auto" onClick={(e) => e.stopPropagation()}>
            {profile.phone && (
              <a
                href={`tel:${profile.phone}`}
                className="inline-flex items-center gap-1 bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-full"
              >
                <Phone className="w-3 h-3" />
                Llamar
              </a>
            )}
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 bg-green-600 hover:bg-green-700 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-full"
              >
                <MessageCircle className="w-3 h-3" />
                WhatsApp
              </a>
            )}
            {shouldShowMessageButton(profile) && (
              <button
                type="button"
                onClick={() => {
                  window.location.href = `/profile/${profile.id}`
                }}
                className="inline-flex items-center gap-1 bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold px-2.5 py-1.5 rounded-full"
              >
                <MessageCircle className="w-3 h-3" />
                Mensaje
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}

function ProfileCard({ profile, onClick, compact = false }: { profile: any; onClick: () => void; compact?: boolean }) {
  const coverPhoto = getProfileCoverPhoto(profile)

  return (
    <div
      className="cursor-pointer group rounded-xl overflow-hidden bg-gray-900 border border-gray-800 hover:border-red-600 transition-all duration-200 hover:shadow-lg hover:shadow-red-900/20"
      onClick={onClick}
    >
      <div className={`relative ${compact ? 'aspect-[3/4]' : 'aspect-[3/4]'} bg-gray-800 overflow-hidden`}>
        {coverPhoto ? (
          <img
            src={coverPhoto.url}
            alt={profile.title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gray-800">
            <span className="text-4xl">👤</span>
          </div>
        )}

        {/* Badge género */}
        {profile.gender && GENDER_LABELS[profile.gender] && (
          <div className={`absolute top-1.5 left-1.5 ${GENDER_LABELS[profile.gender].color} rounded-full px-1.5 py-0.5`}>
            <span className="text-white text-[9px] font-bold">{GENDER_LABELS[profile.gender].label}</span>
          </div>
        )}

        {/* ROAM / Premium badge */}
        {profile.isRoaming && (
          <div className="absolute top-1.5 right-1.5 bg-yellow-500 rounded-full p-1 shadow-lg">
            <Zap className="w-2.5 h-2.5 text-gray-900" fill="currentColor" strokeWidth={0} />
          </div>
        )}
        {profile.isPremium && !profile.isRoaming && (
          <div className="absolute top-1.5 right-1.5 bg-amber-500 rounded-full p-1 shadow-lg">
            <Crown className="w-2.5 h-2.5 text-gray-900" />
          </div>
        )}

        {/* Online dot */}
        {profile.isOnline && (
          <div className="absolute bottom-10 right-1.5 w-2 h-2 bg-green-500 rounded-full border border-gray-900 shadow-lg" />
        )}

        {/* Info overlay */}
        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent p-2 pt-8">
          <p className="text-white font-bold text-xs leading-tight truncate">
            {profile.title}, {profile.age}
          </p>
          {profile.profileType === 'sexo_gratis' && profile.lookingFor && (
            <p className="text-emerald-300 text-[9px] font-semibold leading-tight line-clamp-2 mt-0.5">
              {truncateText(profile.lookingFor, 70)}
            </p>
          )}
          {profile.profileType === 'sexo_gratis' && (
            <p className="text-[8px] font-bold mt-0.5 text-sky-300">
              {profile.mobileLocationEnabled && profile.isOnline ? '📶 Móvil' : '📍 Fija'}
            </p>
          )}
          <div className="flex items-center gap-0.5 text-gray-300 text-[9px] mt-0.5">
            <MapPin className="w-2 h-2 flex-shrink-0" />
            <span className="truncate">{profile.city || 'España'}</span>
          </div>
          <p className={`text-[9px] mt-0.5 ${profile.isOnline ? 'text-green-400' : 'text-gray-400'}`}>
            {profile.isOnline ? 'En línea' : formatLastSeen(profile.lastSeenAt)}
          </p>
          {!compact && profile.lookingFor && (
            <p className="text-gray-400 text-[9px] mt-0.5 line-clamp-1">
              {profile.lookingFor.substring(0, 30)}{profile.lookingFor.length > 30 ? '…' : ''}
            </p>
          )}
        </div>
      </div>

      {/* Botones contacto */}
      {!compact && (profile.phone || profile.whatsapp || profile.acceptMessages) && (
        <div className="flex gap-1 p-1.5">
          {profile.phone && (
            <a
              href={`tel:${profile.phone}`}
              onClick={(e) => e.stopPropagation()}
              className="flex-1 flex items-center justify-center gap-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold py-1.5 rounded-lg transition-colors"
            >
              <Phone className="w-3 h-3" />
              <span className="hidden sm:inline">Llamar</span>
            </a>
          )}
          {profile.whatsapp && (
            <a
              href={
                getWhatsAppLink(
                  profile.whatsapp,
                  `Hola, he visto tu perfil en Caperucitas.com y quiero quedar contigo, ¿estás disponible?\n${typeof window !== 'undefined' ? window.location.origin : 'https://www.caperucitas.com'}/profile/${profile.id}`
                ) || '#'
              }
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="flex-1 flex items-center justify-center gap-1 bg-green-600 hover:bg-green-700 text-white text-xs font-bold py-1.5 rounded-lg transition-colors"
            >
              <MessageCircle className="w-3 h-3" />
              <span className="hidden sm:inline">WhatsApp</span>
            </a>
          )}
          {shouldShowMessageButton(profile) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                window.location.href = `/profile/${profile.id}`
              }}
              className="flex-1 flex items-center justify-center gap-1 bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold py-1.5 rounded-lg transition-colors"
            >
              <MessageCircle className="w-3 h-3" />
              <span className="hidden sm:inline">Mensaje</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}

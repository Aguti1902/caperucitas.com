import { api } from '@/services/api'

export type ContentCategory = 'hetero' | 'gay' | 'chica' | 'chico'

export const CONTENT_CATEGORIES: { id: ContentCategory; label: string; desc: string; badge: string; color: string }[] = [
  { id: 'hetero', label: 'HÉTEROS', desc: 'Parejas heterosexuales', badge: 'Hetero', color: 'bg-pink-600' },
  { id: 'gay', label: 'GAYS', desc: 'Parejas gays', badge: 'Gay', color: 'bg-green-600' },
  { id: 'chica', label: 'CHICAS', desc: 'Chica sola', badge: 'Chica', color: 'bg-rose-500' },
  { id: 'chico', label: 'CHICOS', desc: 'Chico solo', badge: 'Chico', color: 'bg-blue-600' },
]
export const categoryInfo = (c: string) => CONTENT_CATEGORIES.find((x) => x.id === c) || CONTENT_CATEGORIES[0]

export interface ContentProfileCard {
  id: string
  profileId: string
  alias: string
  age: number
  category: ContentCategory
  city: string | null
  photo: string | null
  isPremium: boolean
  acceptMessages: boolean
  phone: string | null
  whatsapp: string | null
  aboutMe: string | null
}

export interface ContentProfileDetail extends ContentProfileCard {
  photos: string[]
  services: string | null
  links: string[]
  languages: string[]
}

export interface MyContentProfile {
  id: string
  alias: string
  age: number
  category: ContentCategory
  aboutMe: string | null
  services: string | null
  links: string | null
  city: string | null
  phone: string | null
  whatsapp: string | null
  languages: string[]
  photos: string[]
  isPaused: boolean
}

export async function listContentProfiles(category?: ContentCategory): Promise<ContentProfileCard[]> {
  const { data } = await api.get('/content-profiles', { params: category ? { category } : {} })
  return data.profiles
}

export async function getContentProfile(id: string): Promise<ContentProfileDetail> {
  const { data } = await api.get(`/content-profiles/${id}`)
  return data.profile
}

export async function getMyContentProfile(): Promise<{ profile: MyContentProfile | null; isPremium: boolean; hasMainProfile: boolean }> {
  const { data } = await api.get('/content-profiles/me')
  return data
}

export async function saveMyContentProfile(body: Record<string, unknown>): Promise<MyContentProfile> {
  const { data } = await api.put('/content-profiles/me', body)
  return data.profile
}

export async function setMyContentPaused(paused: boolean) {
  const { data } = await api.post('/content-profiles/me/pause', { paused })
  return data
}

export async function uploadMyContentPhoto(file: File): Promise<MyContentProfile> {
  const fd = new FormData()
  fd.append('photo', file)
  const { data } = await api.post('/content-profiles/me/photos', fd)
  return data.profile
}

export async function deleteMyContentPhoto(url: string): Promise<MyContentProfile> {
  const { data } = await api.post('/content-profiles/me/photos/delete', { url })
  return data.profile
}

export async function setMyContentCover(url: string): Promise<MyContentProfile> {
  const { data } = await api.post('/content-profiles/me/photos/cover', { url })
  return data.profile
}

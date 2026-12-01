import { useEffect, useState } from 'react'
import axios from 'axios'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api'

let cachedUrl: string | null | undefined
let pending: Promise<string | null> | null = null

function loadTelegramUrl(): Promise<string | null> {
  if (cachedUrl !== undefined) return Promise.resolve(cachedUrl)
  if (!pending) {
    pending = axios
      .get(`${API_URL}/telegram/link`, { timeout: 8000 })
      .then((r) => (typeof r.data?.url === 'string' && r.data.url.startsWith('https://t.me/') ? r.data.url : null))
      .catch(() => null)
      .then((url) => {
        cachedUrl = url
        return url
      })
  }
  return pending
}

interface Props {
  /** Texto pequeño debajo del título */
  subtitle?: string
  className?: string
}

/**
 * Botón "Únete a nuestro Telegram". Solo aparece si el canal está configurado
 * en el servidor; si no, no muestra nada.
 */
export default function TelegramJoinButton({ subtitle, className = '' }: Props) {
  const [url, setUrl] = useState<string | null>(cachedUrl ?? null)

  useEffect(() => {
    let alive = true
    loadTelegramUrl().then((u) => {
      if (alive) setUrl(u)
    })
    return () => {
      alive = false
    }
  }, [])

  if (!url) return null

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`w-full active:scale-95 text-white font-black rounded-xl transition-all flex items-center justify-center gap-3 py-4 px-4 hover:brightness-110 ${className}`}
      style={{ backgroundColor: '#229ED9' }}
    >
      <svg viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6 flex-shrink-0" aria-hidden="true">
        <path d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z" />
      </svg>
      <span className="flex flex-col items-start leading-tight text-left">
        <span className="text-base">Únete a nuestro Telegram</span>
        {subtitle && <span className="text-xs font-medium opacity-90">{subtitle}</span>}
      </span>
    </a>
  )
}

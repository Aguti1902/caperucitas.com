import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App.tsx'
import './index.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})

// Si la web se publicó mientras alguien la tenía abierta, su pestaña intenta cargar
// partes de la versión anterior que ya no existen y la web deja de responder.
// En ese caso recargamos una vez para traer la versión nueva.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()
  try {
    const last = Number(sessionStorage.getItem('cap_reload_after_update') || 0)
    if (Date.now() - last < 30_000) return // evita bucles de recarga
    sessionStorage.setItem('cap_reload_after_update', String(Date.now()))
  } catch {
    /* sin almacenamiento: recargar igualmente */
  }
  window.location.reload()
})

// Configurar comportamiento del scroll
if ('scrollRestoration' in window.history) {
  window.history.scrollRestoration = 'manual' // Desactivar scroll automático del navegador
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </BrowserRouter>
  </React.StrictMode>,
)

// deploy Thu May  7 21:58:36 CEST 2026

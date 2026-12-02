import { useCallback, useEffect, useState } from 'react'
import { MapPin, RefreshCw, Users, PartyPopper, Ban, Check, X, AlertTriangle } from 'lucide-react'
import AdminLayout from '../components/admin/AdminLayout'
import {
  getCruisingOverview,
  banCruisingReport,
  unbanCruisingReport,
  dismissCruisingReport,
  type CruisingOverview,
} from '../services/admin.api'

const REASONS: Record<string, string> = {
  acoso: 'Acoso',
  menor: 'Posible menor',
  datos_personales: 'Datos personales',
  falso: 'Falso / suplantación',
  actividad_ilegal: 'Actividad ilegal',
  otro: 'Otro',
}

export default function AdminCruisingPage() {
  const [data, setData] = useState<CruisingOverview | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      setData(await getCruisingOverview())
      setError('')
    } catch (err: any) {
      setError(err?.response?.data?.error || 'No se pudo cargar Cruising')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(load, 60_000)
    return () => clearInterval(t)
  }, [load])

  const act = async (fn: () => Promise<unknown>, confirmMsg?: string) => {
    if (confirmMsg && !window.confirm(confirmMsg)) return
    try {
      await fn()
      await load()
    } catch (err: any) {
      setError(err?.response?.data?.error || 'No se pudo completar la acción')
    }
  }

  const pending = data?.reports.filter((r) => r.status === 'pending') || []

  return (
    <AdminLayout
      title="Cruising"
      subtitle="Conexiones en el mapa y denuncias"
      icon={<MapPin className="w-7 h-7 text-red-400" />}
      actions={
        <button onClick={() => { setLoading(true); load() }} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200 text-sm">
          <RefreshCw className="w-4 h-4" /> Actualizar
        </button>
      }
    >
      {error && (
        <div className="mb-6 rounded-xl border border-red-700 bg-red-900/20 p-4 text-red-300 text-sm flex gap-2">
          <AlertTriangle className="w-5 h-5" /> {error}
        </div>
      )}
      {loading && !data ? (
        <p className="text-gray-400">Cargando…</p>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            {[
              { label: 'Conectados ahora', value: data.online, Icon: Users },
              { label: 'Sex Parties activas', value: data.parties, Icon: PartyPopper },
              { label: 'Conexiones últimas 24 h', value: data.sessionsLast24h, Icon: MapPin },
              { label: 'Expulsados', value: data.bans, Icon: Ban },
            ].map(({ label, value, Icon }) => (
              <div key={label} className="rounded-2xl border border-gray-800 bg-gray-900 p-5">
                <Icon className="w-5 h-5 text-red-400 mb-2" />
                <p className="text-3xl font-black text-white">{value}</p>
                <p className="text-gray-400 text-sm">{label}</p>
              </div>
            ))}
          </div>

          <section className="rounded-2xl border border-gray-800 bg-gray-900 p-6">
            <h2 className="text-white font-bold text-lg mb-1">Denuncias</h2>
            <p className="text-gray-500 text-sm mb-4">
              {pending.length} pendientes. Expulsar bloquea ese dispositivo en Cruising y lo quita del mapa al momento.
            </p>
            {data.reports.length === 0 ? (
              <p className="text-gray-500 text-sm">No hay denuncias.</p>
            ) : (
              <ul className="divide-y divide-gray-800">
                {data.reports.map((r) => (
                  <li key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-white font-semibold">
                        {r.nickname || '—'}{' '}
                        <span className="text-xs font-normal text-gray-400">
                          · {REASONS[r.reason] || r.reason} · {new Date(r.createdAt).toLocaleString('es-ES')}
                          {r.totalReports > 1 ? ` · ${r.totalReports} denuncias` : ''}
                        </span>
                      </p>
                      {r.description && <p className="text-gray-400 text-sm truncate">“{r.description}”</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      {r.banned ? (
                        <>
                          <span className="text-xs px-2 py-1 rounded-full bg-red-900/50 text-red-300 border border-red-700">Expulsado</span>
                          <button onClick={() => act(() => unbanCruisingReport(r.id), '¿Readmitir a este usuario?')} className="text-xs px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200">
                            Readmitir
                          </button>
                        </>
                      ) : r.status === 'pending' ? (
                        <>
                          <button onClick={() => act(() => banCruisingReport(r.id), `¿Expulsar a ${r.nickname} de Cruising?`)} className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white">
                            <Ban className="w-3.5 h-3.5" /> Expulsar
                          </button>
                          <button onClick={() => act(() => dismissCruisingReport(r.id))} className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200">
                            <X className="w-3.5 h-3.5" /> Descartar
                          </button>
                        </>
                      ) : (
                        <span className="text-xs text-gray-500 flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" /> {r.status === 'dismissed' ? 'Descartada' : 'Resuelta'}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </AdminLayout>
  )
}

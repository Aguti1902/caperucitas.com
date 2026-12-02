import { AGE_COLORS, ROLE_COLORS, PARTY_COLOR } from '@/services/cruising.api'
import { markerSvg } from './CruisingMap'

const Dot = ({ color, half }: { color: string; half?: 'left' | 'right' }) => (
  <span
    className="inline-block w-4 h-4 rounded-full border border-gray-400 flex-shrink-0"
    style={{
      background:
        half === 'left'
          ? `linear-gradient(90deg, ${color} 50%, transparent 50%)`
          : half === 'right'
            ? `linear-gradient(90deg, transparent 50%, ${color} 50%)`
            : color,
    }}
  />
)

/** Leyenda de colores (usada en la página informativa y en el mapa). */
export default function CruisingLegend({ compact = false }: { compact?: boolean }) {
  const rows: { el: JSX.Element; label: string }[] = [
    { el: <Dot color={AGE_COLORS['18-40']} half="left" />, label: 'Blanco (izq.): 18–40 años' },
    { el: <Dot color={AGE_COLORS['41-99']} half="left" />, label: 'Negro (izq.): 41–99 años' },
    { el: <Dot color={ROLE_COLORS.activo} half="right" />, label: 'Rojo (dcha.): Activo' },
    { el: <Dot color={ROLE_COLORS.pasivo} half="right" />, label: 'Azul (dcha.): Pasivo' },
    { el: <Dot color={ROLE_COLORS.versatil} half="right" />, label: 'Verde (dcha.): Versátil' },
    { el: <Dot color={PARTY_COLOR} />, label: 'Naranja completo: Sex Party' },
  ]
  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      {!compact && (
        <div className="flex items-center gap-3 mb-3">
          <span dangerouslySetInnerHTML={{ __html: markerSvg({ ageBand: '18-40', role: 'activo', mode: 'individual' }, 40) }} />
          <span className="text-gray-300 text-sm">Ejemplo: 18–40 años (blanco) y activo (rojo)</span>
        </div>
      )}
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2 text-sm text-gray-200">
          {r.el}
          <span>{r.label}</span>
        </div>
      ))}
    </div>
  )
}

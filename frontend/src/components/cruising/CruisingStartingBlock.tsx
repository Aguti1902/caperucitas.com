import { Link } from 'react-router-dom'
import CruisingShareButton from './CruisingShareButton'

/** Bloque «¿Qué es el cruising? / ¡Estamos empezando!» con enlace a la info completa. */
export default function CruisingStartingBlock({ showMoreInfo = true }: { showMoreInfo?: boolean }) {
  return (
    <section className="rounded-2xl bg-gray-950/80 border border-emerald-800 p-5 space-y-4 text-left">
      <h2 className="text-2xl font-black text-orange-400 leading-tight">
        ¿QUÉ ES EL CRUISING? ¡VOLVAMOS A RECUPERAR SU ESENCIA! 🐺
      </h2>
      <div className="space-y-2 text-gray-200">
        <p className="text-lg font-black text-white">🚀 ¡Estamos empezando!</p>
        <p>
          Como esta nueva función de cruising acaba de empezar, todavía son pocas las personas que la conocen. Para ayudarnos a crecer y
          conseguir que cada vez haya más usuarios conectados y nuevas oportunidades de conocer gente, necesitamos tu ayuda.
        </p>
        <p>
          <strong className="text-white">📣 ¡Compártela con tus amigos!</strong> Cuantos más seamos, más activa será la comunidad y más podremos
          disfrutar de esta nueva experiencia.
        </p>
        <p className="font-semibold text-emerald-300">💚 ¡Gracias por formar parte de este comienzo!</p>
      </div>
      <CruisingShareButton />
      {showMoreInfo && (
        <Link
          to="/cruising/info"
          className="flex items-center justify-center w-full rounded-xl bg-orange-500 hover:bg-orange-400 text-gray-950 font-black py-3.5 px-4 transition-colors"
        >
          + INFO CRUISING
        </Link>
      )}
    </section>
  )
}

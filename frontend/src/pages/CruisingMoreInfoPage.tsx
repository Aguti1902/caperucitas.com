import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, MapPin } from 'lucide-react'
import StaticPageSeo from '@/components/common/StaticPageSeo'
import CruisingStartingBlock from '@/components/cruising/CruisingStartingBlock'
import CruisingShareButton from '@/components/cruising/CruisingShareButton'

const FOREST = '#14321f'

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-gray-950/70 border border-emerald-900 p-5 space-y-3">
      <h2 className="text-xl sm:text-2xl font-black text-orange-400 leading-tight">{title}</h2>
      <div className="space-y-3 text-gray-200 leading-relaxed">{children}</div>
    </section>
  )
}

/** + INFO CRUISING: texto completo del cliente. */
export default function CruisingMoreInfoPage() {
  const navigate = useNavigate()
  const enter = (
    <Link
      to="/cruising"
      className="flex items-center justify-center gap-2 w-full rounded-xl bg-red-600 hover:bg-red-500 text-white text-2xl font-black py-4 shadow-xl"
    >
      <MapPin className="w-6 h-6" /> ENTRAR EN CRUISING
    </Link>
  )

  return (
    <div className="min-h-screen text-white" style={{ backgroundColor: FOREST }}>
      <StaticPageSeo path="/cruising/info" />
      <div className="max-w-2xl mx-auto px-4 pt-4 pb-12 space-y-5">
        <button onClick={() => navigate(-1)} className="flex items-center gap-1 text-emerald-200/80 hover:text-white text-sm">
          <ArrowLeft className="w-4 h-4" /> Volver
        </button>

        <header className="text-center">
          <p className="text-xl font-black tracking-wide">CAPERUCITAS.COM</p>
          <h1 className="text-4xl font-black text-orange-400 tracking-wider">CRUISING</h1>
          <p className="text-emerald-200 font-semibold mt-1">Encuentros entre hombres gays al aire libre</p>
        </header>

        <CruisingStartingBlock showMoreInfo={false} />

        <Section title="🕰️ Antes de Grindr, SCRUFF y las aplicaciones, existía otra forma de conocer chicos: el cruising">
          <p>
            Hubo una época en la que no existían Internet, los smartphones ni las aplicaciones para ligar. Si un chico gay quería conocer a otro y
            tener un encuentro sexual espontáneo, muchas veces recurría al cruising.
          </p>
          <p>
            Bosques, playas, lavabos de supermercados, áreas de servicio de autopistas, aparcamientos y polígonos industriales se convertían en
            puntos de encuentro. Lugares que se hacían populares gracias al boca a boca y donde cada uno sabía dónde podía encontrar a otros chicos
            con las mismas inquietudes.
          </p>
          <p className="text-lg font-black text-white">🔥 ¿Y qué tenía de especial el cruising?</p>
          <p className="font-semibold text-emerald-200">El morbo de lo desconocido, la espontaneidad y la emoción de un encuentro sin complicaciones.</p>
          <p>
            No había que pasarse horas intercambiando fotografías, enviando vídeos, preguntando qué buscas o esperando respuestas que nunca llegaban.
            No había perfiles perfectos ni fotografías que después no se correspondían con la realidad.
          </p>
          <p>Era mucho más directo: conocer a alguien, sentir atracción y, si ambos querían, disfrutar de un encuentro.</p>
          <p>
            Muchos de los que vivimos aquella época recordamos esos momentos con nostalgia. Porque, seamos sinceros, ¿cuántas conversaciones
            interminables tenemos hoy en las aplicaciones que finalmente nunca terminan en un encuentro real? 🤔
          </p>
        </Section>

        <Section title="📱 El cruising no ha desaparecido, pero ha cambiado">
          <p>
            Con la llegada de Internet, los anuncios entre particulares y, después, con la aparición de las aplicaciones para ligar, la forma de
            conocer chicos cambió por completo.
          </p>
          <p>Aquellos puntos de encuentro que durante décadas habían sido populares fueron perdiendo protagonismo.</p>
          <p>
            Todavía existen páginas dedicadas al cruising, pero muchos de sus lugares y referencias están desactualizados o tienen poca actividad.
          </p>
          <p className="font-black text-white">Y entonces nos hicimos una pregunta: ¿por qué no recuperar aquella esencia y adaptarla a los tiempos actuales?</p>
        </Section>

        <Section title="🐺 ¡Nace CAPERUCITAS - CRUISING!">
          <p>
            Hemos creado una nueva forma de encontrar chicos que buscan encuentros casuales, sin fotografías, sin conversaciones interminables y sin
            complicaciones.
          </p>
          <p>Una plataforma pensada para quienes prefieren ir directamente al grano.</p>
        </Section>

        <Section title="⚙️ ¿Cómo funciona? ¡Es muy sencillo!">
          <p>
            Entra en <strong className="text-white">caperucitas.com</strong>, ve a la sección <strong className="text-white">«Sexo gratis»</strong> y
            pulsa <strong className="text-white">«Entra en la zona cruising gay»</strong>.
          </p>
          <p>Rellena un pequeño formulario con:</p>
          <ul className="space-y-1.5 list-none">
            <li>✏️ <strong className="text-white">Tu apodo:</strong> el nombre con el que quieres aparecer.</li>
            <li>🎂 <strong className="text-white">Tu rango de edad:</strong> de 18 a 40 años o de 41 a 99 años.</li>
            <li>🎭 <strong className="text-white">Tu rol:</strong> activo, pasivo, versátil o sex party.</li>
            <li>
              💬 <strong className="text-white">¿Qué buscas?:</strong> describe brevemente qué tipo de encuentro te interesa. Por ejemplo, un
              encuentro oral, sexo casual o una fiesta sexual en tu casa, piso o local.
            </li>
          </ul>
          <p className="font-black text-white">¡Y listo! ✅</p>
        </Section>

        <Section title="🗺️ Un mapa para encontrar chicos conectados">
          <p>
            Una vez dentro, aparecerá un mapa con un radio de acción de <strong className="text-white">20 kilómetros</strong> donde podrás consultar
            los chicos que estén conectados en ese momento.
          </p>
          <p>
            Al pulsar sobre un círculo de conectado, podrás consultar su información básica y la opción{' '}
            <strong className="text-white">CÓMO LLEGAR HASTA ÉL</strong>.
          </p>
          <p className="font-semibold text-emerald-200">Sin fotografías. Sin chats interminables. Sin redes sociales. Sin marear la perdiz.</p>
          <p className="text-xl font-black text-white">🎯 ¡DIRECTO AL GRANO!</p>
        </Section>

        <Section title="🔒 Tu seguridad es lo primero">
          <p>Sabemos que la privacidad es fundamental cuando hablamos de encuentros personales. Por eso, CAPERUCITAS - CRUISING incorpora medidas de protección:</p>
          <ul className="space-y-1.5 list-none">
            <li>📍 <strong className="text-white">Ubicación aproximada:</strong> tu posición no se muestra de forma exacta a otros usuarios.</li>
            <li>🤝 <strong className="text-white">Ubicación exacta con consentimiento:</strong> solo podrá compartirse cuando ambas partes lo autoricen.</li>
            <li>
              🚨 <strong className="text-white">Botón PÁNICO:</strong> si te encuentras en una situación incómoda o peligrosa, puedes pulsarlo para
              desaparecer inmediatamente del mapa y eliminar la información de «Cómo llegar» y la ubicación compartida.
            </li>
          </ul>
          <p>Porque disfrutar de un encuentro nunca debe significar renunciar a tu seguridad.</p>
          <p className="text-sm text-gray-400">
            Recuerda: los encuentros siempre entre adultos y con consentimiento, y respetando a los demás en los espacios públicos. En caso de
            emergencia, llama al 112.
          </p>
        </Section>

        <Section title="💪 ¡Ayúdanos a recuperar el cruising!">
          <p>
            Los años 60, 70, 80 y 90 forman parte de la historia del cruising. Después llegó Internet, los anuncios online y las aplicaciones
            móviles, que transformaron nuestra manera de relacionarnos.
          </p>
          <p>
            No queremos vivir anclados en el pasado. Queremos recuperar aquello que tenía de especial: la espontaneidad, el misterio, la emoción y
            las ganas de conocer a alguien sin tantas vueltas.
          </p>
          <p>Por eso hemos querido aportar nuestro granito de arena y crear un espacio diferente.</p>
          <p>
            Si conociste aquella época, sabes de lo que hablamos. Y si no la conociste, quizás ha llegado el momento de descubrir otra forma de
            conocer chicos.
          </p>
          <p>Comparte CAPERUCITAS - CRUISING con tus amigos, difunde la iniciativa y ayúdanos a que esta forma de conocer gente no desaparezca.</p>
        </Section>

        <div className="text-center space-y-1 py-2">
          <p className="text-2xl font-black text-orange-400">CAPERUCITAS - CRUISING</p>
          <p className="text-gray-200">Menos pantallas. Menos conversaciones interminables. Más encuentros reales.</p>
          <p className="font-black text-white">¡COMPARTE, CONECTA Y RECUPEREMOS LA ESENCIA DEL CRUISING! 🐺</p>
        </div>

        <CruisingShareButton />
        {enter}
      </div>
    </div>
  )
}

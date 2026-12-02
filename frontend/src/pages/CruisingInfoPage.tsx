import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { MapPin, ShieldCheck, Lock, AlertTriangle, Flag, Users } from 'lucide-react'
import BackNavBar from '@/components/common/BackNavBar'
import StaticPageSeo from '@/components/common/StaticPageSeo'
import CruisingLegend from '@/components/cruising/CruisingLegend'
import { getStats } from '@/services/cruising.api'

const STEPS: { title: string; text: string }[] = [
  {
    title: 'Activa Cruising',
    text: 'Entra en la sección, lee las condiciones, confirma que eres mayor de 18 años y autoriza la geolocalización si deseas continuar.',
  },
  {
    title: 'Completa tu ficha',
    text: 'Elige un apodo, tu rol y escribe una breve descripción de hasta 50 caracteres. También puedes seleccionar la modalidad Sex Party.',
  },
  {
    title: 'Aparece en el mapa',
    text: 'Cuando actives la conexión, otros usuarios podrán ver tu marcador aproximado si están dentro de un radio máximo de 20 km. Tú también verás a los demás usuarios conectados en ese radio.',
  },
  {
    title: 'Consulta los círculos',
    text: 'Cada círculo indica un intervalo de edad y un rol. Los círculos naranjas son Sex Parties activas. Pulsa un marcador para ver su información.',
  },
  {
    title: 'Cómo llegar',
    text: 'Puedes ir a la ubicación aproximada o solicitar compartir la ubicación exacta. La ubicación exacta solo se comparte si ambas personas lo aceptan.',
  },
  {
    title: 'Desconéctate cuando quieras',
    text: 'Al desconectarte o pulsar PÁNICO desapareces del mapa. También desapareces automáticamente después de 15 minutos sin actividad.',
  },
]

export default function CruisingInfoPage() {
  const navigate = useNavigate()
  const [online, setOnline] = useState<number | null>(null)

  useEffect(() => {
    getStats()
      .then((s) => setOnline(s.online))
      .catch(() => {})
  }, [])

  const enterButton = (
    <button
      onClick={() => navigate('/cruising/mapa')}
      className="w-full rounded-2xl bg-[#b91c3a] hover:bg-[#cc1f40] py-5 flex flex-col items-center gap-1 text-white shadow-xl"
    >
      <MapPin className="w-7 h-7" />
      <span className="text-2xl font-black">ENTRAR EN CRUISING</span>
      <span className="text-sm text-white/90">Solo hombres mayores de 18 años · Gratis</span>
    </button>
  )

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <StaticPageSeo path="/cruising" />
      <BackNavBar title="Cruising" backTo="/" />

      <div className="max-w-2xl mx-auto px-4 py-6 space-y-8">
        <header className="text-center">
          <p className="text-red-500 font-black tracking-widest text-sm">NUEVO</p>
          <h1 className="text-3xl sm:text-4xl font-black leading-tight mt-1">CRUISING · CONECTA CON HOMBRES CERCA DE TI</h1>
          <p className="text-gray-300 mt-3">
            Cruising de Caperucitas.com es un espacio para hombres adultos que quieren descubrir quién está conectado cerca de ellos en ese
            mismo momento. Funciona con un mapa interactivo, sin fotografías ni chat. Tú decides cuándo aparecer y cuándo desconectarte.
          </p>
          {online !== null && online > 0 && (
            <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-green-900/40 border border-green-700 px-4 py-1.5 text-green-300 text-sm font-semibold">
              <Users className="w-4 h-4" /> {online} {online === 1 ? 'hombre conectado' : 'hombres conectados'} ahora en España
            </p>
          )}
        </header>

        {enterButton}

        <nav className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm text-gray-400">
          <a href="#como-funciona" className="hover:text-white underline">Cómo funciona</a>
          <a href="#privacidad" className="hover:text-white underline">Privacidad</a>
          <a href="#normas" className="hover:text-white underline">Normas de uso</a>
          <a href="#seguridad" className="hover:text-white underline">Seguridad</a>
          <a href="#denunciar" className="hover:text-white underline">Denunciar un problema</a>
        </nav>

        <section id="como-funciona" className="scroll-mt-20">
          <h2 className="text-2xl font-black text-orange-400 mb-4">¿Cómo funciona?</h2>
          <ol className="space-y-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-xl bg-gray-900 border border-gray-800 p-4">
                <p className="font-bold">
                  {i + 1}. {s.title}
                </p>
                <p className="text-gray-300 text-sm mt-1">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section>
          <h2 className="text-2xl font-black text-orange-400 mb-4">¿Qué significan los colores?</h2>
          <div className="rounded-xl bg-gray-900 border border-gray-800 p-4">
            <CruisingLegend />
          </div>
        </section>

        <section id="privacidad" className="scroll-mt-20">
          <h2 className="text-2xl font-black text-orange-400 mb-3 flex items-center gap-2">
            <Lock className="w-6 h-6" /> Privacidad y ubicación
          </h2>
          <div className="text-gray-300 space-y-2 text-sm">
            <p>
              Tu ubicación visible en el mapa es <strong>aproximada</strong>: la desplazamos unos cientos de metros al azar. No se muestra
              públicamente tu posición GPS exacta.
            </p>
            <p>
              Si solicitas o recibes una petición para compartir la ubicación exacta, solo se habilitará después de que ambas personas acepten,
              durante 30 minutos como máximo. Puedes retirarla y desconectarte en cualquier momento.
            </p>
            <p>
              No pedimos fotos, ni nombre real, ni email. Tu fecha de nacimiento solo se usa para comprobar la edad y no se guarda. Al desconectarte
              borramos tu posición.
            </p>
            <p className="text-gray-400">
              Ten en cuenta que ninguna ubicación aproximada garantiza el anonimato total: si estás mucho tiempo en el mismo sitio, alguien cercano
              podría deducir la zona. Desconéctate cuando no quieras ser visto.
            </p>
          </div>
        </section>

        <section id="normas" className="scroll-mt-20">
          <h2 className="text-2xl font-black text-orange-400 mb-3">Normas de uso</h2>
          <ul className="text-gray-300 text-sm space-y-1.5 list-disc list-inside">
            <li>Solo para hombres mayores de 18 años.</li>
            <li>Sin fotos ni chat: no pongas teléfonos, emails, redes sociales ni enlaces en tu apodo o descripción.</li>
            <li>Las Sex Parties no pueden publicar la dirección exacta. Solo personas adultas y con consentimiento de todos.</li>
            <li>Prohibida cualquier actividad ilegal, la venta de sustancias y los servicios a cambio de dinero.</li>
            <li>Quien incumpla las normas será expulsado de Cruising.</li>
          </ul>
        </section>

        <section id="seguridad" className="scroll-mt-20">
          <h2 className="text-2xl font-black text-orange-400 mb-3 flex items-center gap-2">
            <ShieldCheck className="w-6 h-6" /> Seguridad
          </h2>
          <ul className="text-gray-300 text-sm space-y-1.5 list-disc list-inside">
            <li>No publiques datos personales ni información que permita identificar tu domicilio.</li>
            <li>No compartas tu ubicación exacta con personas en las que no confíes.</li>
            <li>Los encuentros deben ser voluntarios y consensuados. Si algo no te cuadra, vete.</li>
            <li>Queda en sitios donde te sientas seguro y avisa a alguien de confianza.</li>
            <li>
              Puedes desconectarte al instante con el botón <strong className="text-red-400">PÁNICO</strong>.
            </li>
            <li>Denuncia o bloquea cualquier comportamiento abusivo. En caso de emergencia, llama al 112.</li>
          </ul>
        </section>

        <section id="denunciar" className="scroll-mt-20">
          <h2 className="text-2xl font-black text-orange-400 mb-3 flex items-center gap-2">
            <Flag className="w-6 h-6" /> Denunciar un problema
          </h2>
          <p className="text-gray-300 text-sm">
            Dentro del mapa, pulsa el marcador del usuario y elige <strong>Denunciar</strong>. Dejarás de verlo al momento y el equipo de
            Caperucitas.com revisará el caso. Si es algo grave o urgente, llama al 112.
          </p>
        </section>

        <section className="rounded-xl bg-gray-900 border border-gray-800 p-4">
          <h2 className="text-lg font-black text-orange-400 mb-1">Gratuito</h2>
          <p className="text-gray-300 text-sm">
            Cruising es gratuito durante su lanzamiento. Caperucitas.com podrá incorporar espacios publicitarios para ayudar a financiar el
            mantenimiento. No se cobrará ninguna suscripción durante la fase inicial.
          </p>
        </section>

        {enterButton}

        <p className="text-center text-gray-500 text-xs flex items-center justify-center gap-1">
          <AlertTriangle className="w-3.5 h-3.5" /> Al entrar aceptas las <Link to="/normas" className="underline">normas</Link> y la{' '}
          <Link to="/privacidad" className="underline">política de privacidad</Link> de Caperucitas.com.
        </p>
      </div>
    </div>
  )
}

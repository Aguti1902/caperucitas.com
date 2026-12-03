import BackNavBar from '@/components/common/BackNavBar'
import StaticPageSeo from '@/components/common/StaticPageSeo'
import { Link } from 'react-router-dom'

/** Página de información de Venta de contenidos X. El cliente enviará el texto; de momento queda en blanco. */
export default function VentaContenidosInfoPage() {
  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <StaticPageSeo path="/venta-de-contenidos-x" />
      <BackNavBar title="Venta de contenidos" backTo="/" />
      <div className="max-w-2xl mx-auto px-4 py-10 text-center space-y-6">
        <h1 className="text-3xl font-black uppercase">Venta de contenidos X</h1>
        <p className="text-gray-400">Muy pronto encontrarás aquí toda la información.</p>
        <Link
          to="/contenido-x"
          className="inline-block rounded-xl bg-violet-300 hover:bg-violet-200 text-violet-950 font-black px-6 py-3"
        >
          Ver perfiles de venta de contenidos
        </Link>
      </div>
    </div>
  )
}

import { Link } from 'react-router-dom'

/** Botón blanco que lleva a la sección Venta de contenido X (se muestra en todos los perfiles). */
export default function ContentXCta({ className = '' }: { className?: string }) {
  return (
    <Link
      to="/contenido-x"
      className={`block w-full rounded-xl bg-white hover:bg-gray-100 text-gray-900 text-center font-black text-sm sm:text-base leading-snug px-4 py-3 shadow-lg transition-colors ${className}`}
    >
      ¿VENDES CONTENIDO X O HACES VIDEOLLAMADAS CALIENTES? ¿TIENES ONLYFANS?{' '}
      <span className="text-red-600">¡CLICA AQUÍ!</span>
    </Link>
  )
}

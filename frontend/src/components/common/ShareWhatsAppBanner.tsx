const SHARE_TEXT = `😍 ¡Mirad qué web he encontrado! ¡Es súper chula! Tiene un montón de funciones interesantes para conocer gente nueva, contactar y hacer amigos. 🥰 y es gratis!

¡Echadle un vistazo, seguro que os gusta! Y compartidla con vuestros amigos. ❤️

Entra en caperucitas.com`

/** Barra verde para que cada visitante comparta la web con sus contactos de WhatsApp (él elige a quién). */
export default function ShareWhatsAppBanner({ className = '' }: { className?: string }) {
  const href = `https://wa.me/?text=${encodeURIComponent(SHARE_TEXT)}`
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`flex items-center gap-3 w-full rounded-lg bg-[#2fb84d] hover:bg-[#29a544] text-white py-1.5 pl-2 pr-3 transition-colors ${className}`}
    >
      <span className="flex-shrink-0 w-9 h-9 rounded-full bg-[#25D366] border-2 border-white flex items-center justify-center">
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5" aria-hidden="true">
          <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.7.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35zM12.04 21.5h-.01a9.45 9.45 0 0 1-4.82-1.32l-.35-.21-3.58.94.96-3.49-.23-.36A9.45 9.45 0 1 1 12.04 21.5zm8.04-17.5A11.35 11.35 0 0 0 1.95 17.67L.34 23.5l5.97-1.57a11.33 11.33 0 0 0 5.42 1.38h.01A11.35 11.35 0 0 0 20.08 4z" />
        </svg>
      </span>
      <span className="flex-1 text-center font-semibold text-sm sm:text-base leading-tight">
        💗 ¡Comparte con tus amigos y apoya Caperucitas.com! 🐺
      </span>
    </a>
  )
}

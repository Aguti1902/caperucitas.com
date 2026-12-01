/**
 * ¿Mostrar el botón «Mensaje» (contacto privado por la web)?
 *
 * Regla del cliente: los perfiles PREMIUM que tienen activado teléfono y/o
 * WhatsApp reciben los contactos directamente, así que no se les muestra el
 * botón de mensaje privado. El resto (no Premium, o sin teléfono ni WhatsApp)
 * lo siguen viendo si aceptan mensajes.
 */
export function shouldShowMessageButton(profile: {
  acceptMessages?: boolean | null
  isPremium?: boolean | null
  phone?: string | null
  whatsapp?: string | null
}): boolean {
  if (!profile?.acceptMessages) return false
  const hasDirectContact = Boolean(profile.phone?.trim() || profile.whatsapp?.trim())
  if (profile.isPremium && hasDirectContact) return false
  return true
}

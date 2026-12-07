/** Texto que se envía al compartir Cruising por WhatsApp (del cliente). */
export const CRUISING_SHARE_TEXT = `🐺🔥 *¡EL CRUISING VUELVE A ESTAR DE MODA!*

¿Cansado de pasar horas en Grindr hablando y hablando sin llegar a ningún encuentro?

Llega *CAPERUCITAS - CRUISING*: sin fotos, sin chats interminables y sin complicaciones. Entra, crea tu perfil y descubre quién está conectado cerca de ti.

📍 Mapa de chicos conectados
🔞 Exclusivo para mayores de 18 años
🔒 Ubicación protegida y botón de pánico

¡Recuperemos la esencia del cruising! Comparte con tus amigos y corre la voz.

👉 https://caperucitas.com/cruising

*MENOS CHAT, MÁS ACCIÓN.* 🐺`

export const cruisingShareUrl = () => `https://wa.me/?text=${encodeURIComponent(CRUISING_SHARE_TEXT)}`

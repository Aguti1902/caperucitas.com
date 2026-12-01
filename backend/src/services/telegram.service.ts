/**
 * Promociones por canal de Telegram.
 *
 * Variables de entorno (Railway):
 *  - TELEGRAM_BOT_TOKEN   → token del bot que da @BotFather
 *  - TELEGRAM_CHANNEL_ID  → @nombre_del_canal (canal público) o -100xxxxxxxxxx (canal privado)
 *  - TELEGRAM_INVITE_URL  → (opcional) enlace para unirse; si el canal es público se deduce solo
 */
import prisma from '../lib/prisma';

const TELEGRAM_API = 'https://api.telegram.org';
export const CAPTION_MAX = 1024; // límite de Telegram para texto con imagen
export const TEXT_MAX = 4096; // límite de Telegram para texto solo

export function getBotToken(): string {
  return (process.env.TELEGRAM_BOT_TOKEN || '').trim();
}

export function getChannelId(): string {
  const raw = (process.env.TELEGRAM_CHANNEL_ID || '').trim();
  if (!raw) return '';
  // Aceptar "https://t.me/nombre" o "nombre" sin @
  const fromUrl = raw.match(/^https?:\/\/t\.me\/([A-Za-z0-9_]{4,})\/?$/);
  if (fromUrl) return `@${fromUrl[1]}`;
  if (/^-?\d+$/.test(raw) || raw.startsWith('@')) return raw;
  return `@${raw}`;
}

export function isTelegramConfigured(): boolean {
  return Boolean(getBotToken() && getChannelId());
}

/** Enlace público para unirse al canal (para la web). */
export function getInviteUrl(): string | null {
  const explicit = (process.env.TELEGRAM_INVITE_URL || '').trim();
  if (/^https:\/\/t\.me\//.test(explicit)) return explicit;
  const channel = getChannelId();
  if (channel.startsWith('@')) return `https://t.me/${channel.slice(1)}`;
  return null;
}

class TelegramError extends Error {
  constructor(message: string, public code?: number) {
    super(message);
  }
}

/** Traduce los errores habituales de Telegram a algo entendible. */
function friendlyError(description: string, code?: number): string {
  const d = description.toLowerCase();
  if (code === 401 || d.includes('unauthorized')) return 'La clave del bot (TELEGRAM_BOT_TOKEN) no es válida.';
  if (d.includes('chat not found')) return 'No se encuentra el canal. Revisa TELEGRAM_CHANNEL_ID y que el bot esté añadido al canal.';
  if (d.includes('not enough rights') || d.includes('need administrator rights') || d.includes('bot is not a member'))
    return 'El bot no es administrador del canal o no tiene permiso para publicar.';
  if (d.includes('caption is too long')) return `El texto es demasiado largo para ir con imagen (máximo ${CAPTION_MAX} caracteres).`;
  if (d.includes('message is too long')) return `El texto es demasiado largo (máximo ${TEXT_MAX} caracteres).`;
  if (d.includes('wrong http url') || d.includes('button_url_invalid')) return 'El enlace del botón no es válido.';
  if (d.includes('too many requests')) return 'Telegram pide esperar un poco antes de volver a publicar.';
  return `Telegram: ${description}`;
}

async function callTelegram<T = any>(method: string, body: Record<string, any> | FormData): Promise<T> {
  const token = getBotToken();
  if (!token) throw new TelegramError('Falta configurar TELEGRAM_BOT_TOKEN en Railway.');

  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const res = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, {
    method: 'POST',
    headers: isForm ? undefined : { 'Content-Type': 'application/json' },
    body: isForm ? (body as FormData) : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });

  let data: any;
  try {
    data = await res.json();
  } catch {
    throw new TelegramError(`Telegram respondió con un error (${res.status}).`, res.status);
  }
  if (!data?.ok) {
    throw new TelegramError(friendlyError(String(data?.description || 'error desconocido'), data?.error_code), data?.error_code);
  }
  return data.result as T;
}

export interface TelegramStatus {
  configured: boolean;
  connected: boolean;
  botUsername?: string;
  channelTitle?: string;
  channelUsername?: string;
  subscribers?: number;
  canPost?: boolean;
  inviteUrl: string | null;
  problem?: string;
}

export async function getTelegramStatus(): Promise<TelegramStatus> {
  const inviteUrl = getInviteUrl();
  if (!isTelegramConfigured()) {
    return {
      configured: false,
      connected: false,
      inviteUrl,
      problem: !getBotToken()
        ? 'Falta TELEGRAM_BOT_TOKEN en las variables de Railway.'
        : 'Falta TELEGRAM_CHANNEL_ID en las variables de Railway.',
    };
  }

  try {
    const me = await callTelegram<{ id: number; username: string }>('getMe', {});
    const chatId = getChannelId();
    const chat = await callTelegram<{ id: number; title?: string; username?: string; invite_link?: string }>('getChat', {
      chat_id: chatId,
    });
    const subscribers = await callTelegram<number>('getChatMemberCount', { chat_id: chatId }).catch(() => undefined);
    const member = await callTelegram<{ status: string; can_post_messages?: boolean }>('getChatMember', {
      chat_id: chatId,
      user_id: me.id,
    }).catch(() => null);

    const canPost = member?.status === 'creator' || (member?.status === 'administrator' && member.can_post_messages !== false);

    return {
      configured: true,
      connected: canPost,
      botUsername: me.username,
      channelTitle: chat.title,
      channelUsername: chat.username,
      subscribers,
      canPost,
      inviteUrl: inviteUrl || chat.invite_link || null,
      problem: canPost ? undefined : 'El bot no es administrador del canal o no tiene permiso para publicar.',
    };
  } catch (err: any) {
    return { configured: true, connected: false, inviteUrl, problem: err?.message || 'No se pudo conectar con Telegram.' };
  }
}

type PostRow = {
  id: string;
  text: string;
  imageData: Buffer | null;
  imageMime: string | null;
  buttonText: string | null;
  buttonUrl: string | null;
};

function buildReplyMarkup(post: PostRow) {
  if (!post.buttonText || !post.buttonUrl) return undefined;
  return { inline_keyboard: [[{ text: post.buttonText, url: post.buttonUrl }]] };
}

/** Publica una promoción en el canal. Devuelve el id del mensaje en Telegram. */
async function publishToChannel(post: PostRow): Promise<number> {
  const chatId = getChannelId();
  const replyMarkup = buildReplyMarkup(post);

  if (post.imageData && post.imageData.length > 0) {
    const form = new FormData();
    form.append('chat_id', chatId);
    if (post.text) form.append('caption', post.text);
    if (replyMarkup) form.append('reply_markup', JSON.stringify(replyMarkup));
    const mime = post.imageMime || 'image/jpeg';
    const ext = mime.split('/')[1] || 'jpg';
    form.append('photo', new Blob([new Uint8Array(post.imageData)], { type: mime }), `promo.${ext}`);
    const msg = await callTelegram<{ message_id: number }>('sendPhoto', form);
    return msg.message_id;
  }

  const msg = await callTelegram<{ message_id: number }>('sendMessage', {
    chat_id: chatId,
    text: post.text,
    reply_markup: replyMarkup,
    link_preview_options: { is_disabled: false },
  });
  return msg.message_id;
}

/** Envía una promoción ya "reservada" (status = sending) y guarda el resultado. */
async function sendClaimedPost(id: string): Promise<void> {
  const post = await prisma.telegramPost.findUnique({ where: { id } });
  if (!post) return;
  try {
    const messageId = await publishToChannel(post as unknown as PostRow);
    await prisma.telegramPost.update({
      where: { id },
      data: { status: 'sent', sentAt: new Date(), telegramMessageId: messageId, error: null },
    });
    console.log(`✅ Telegram: promoción ${id} publicada (mensaje ${messageId})`);
  } catch (err: any) {
    await prisma.telegramPost.update({
      where: { id },
      data: { status: 'failed', error: String(err?.message || err).slice(0, 500) },
    });
    console.warn(`⚠️ Telegram: promoción ${id} falló:`, err?.message);
  }
}

/**
 * Reserva de forma segura (aunque haya varias copias del servidor) las
 * promociones cuya hora ya ha llegado y las publica.
 */
export async function processDueTelegramPosts(onlyId?: string): Promise<void> {
  if (!isTelegramConfigured()) return;

  const claimed = onlyId
    ? await prisma.$queryRaw<{ id: string }[]>`
        UPDATE telegram_posts SET status = 'sending'
        WHERE id = ${onlyId} AND status = 'scheduled'
        RETURNING id`
    : await prisma.$queryRaw<{ id: string }[]>`
        UPDATE telegram_posts SET status = 'sending'
        WHERE id IN (
          SELECT id FROM telegram_posts
          WHERE status = 'scheduled' AND "scheduledAt" <= NOW()
          ORDER BY "scheduledAt" ASC
          LIMIT 10
          FOR UPDATE SKIP LOCKED
        )
        RETURNING id`;

  for (const { id } of claimed) {
    await sendClaimedPost(id);
  }
}

/** Si el servidor se reinició a mitad de un envío, no lo repetimos (podría duplicarse). */
export async function recoverStuckTelegramPosts(): Promise<void> {
  const stale = new Date(Date.now() - 10 * 60 * 1000);
  await prisma.telegramPost.updateMany({
    where: { status: 'sending', scheduledAt: { lt: stale } },
    data: {
      status: 'failed',
      error: 'El servidor se reinició durante el envío. Revisa el canal: puede que se publicara.',
    },
  });
}

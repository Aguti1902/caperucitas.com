import { Request, Response } from 'express';
import multer from 'multer';
import prisma from '../lib/prisma';
import {
  CAPTION_MAX,
  TEXT_MAX,
  getInviteUrl,
  getTelegramStatus,
  isTelegramConfigured,
  processDueTelegramPosts,
} from '../services/telegram.service';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export const telegramImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) cb(null, true);
    else cb(new Error('Solo se permiten imágenes JPG, PNG o WEBP'));
  },
});

const postSelect = {
  id: true,
  text: true,
  imageMime: true,
  buttonText: true,
  buttonUrl: true,
  status: true,
  scheduledAt: true,
  sentAt: true,
  error: true,
  telegramMessageId: true,
  createdAt: true,
} as const;

function serialize(post: any, channelUsername?: string | null) {
  return {
    ...post,
    hasImage: Boolean(post.imageMime),
    link:
      post.telegramMessageId && channelUsername
        ? `https://t.me/${channelUsername}/${post.telegramMessageId}`
        : null,
  };
}

function channelUsernameFromEnv(): string | null {
  const url = getInviteUrl();
  const m = url?.match(/^https:\/\/t\.me\/([A-Za-z0-9_]{4,})$/);
  return m ? m[1] : null;
}

/** Público: enlace para unirse al canal (la web lo usa para el botón). */
export async function getPublicTelegramLink(_req: Request, res: Response) {
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ url: getInviteUrl() });
}

export async function getStatus(_req: Request, res: Response) {
  try {
    res.json(await getTelegramStatus());
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'No se pudo comprobar Telegram' });
  }
}

export async function listPosts(_req: Request, res: Response) {
  try {
    const posts = await prisma.telegramPost.findMany({
      select: postSelect,
      orderBy: { scheduledAt: 'desc' },
      take: 100,
    });
    const username = channelUsernameFromEnv();
    res.json({ posts: posts.map((p) => serialize(p, username)) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'No se pudo cargar el historial' });
  }
}

export async function createPost(req: Request, res: Response) {
  try {
    if (!isTelegramConfigured()) {
      return res.status(400).json({ error: 'Telegram aún no está configurado. Revisa las variables en Railway.' });
    }

    const text = String(req.body.text || '').trim();
    const buttonText = String(req.body.buttonText || '').trim();
    const buttonUrl = String(req.body.buttonUrl || '').trim();
    const scheduledAtRaw = String(req.body.scheduledAt || '').trim();
    const file = (req as any).file as Express.Multer.File | undefined;

    if (!text && !file) return res.status(400).json({ error: 'Escribe un texto o añade una imagen.' });

    const limit = file ? CAPTION_MAX : TEXT_MAX;
    if (text.length > limit) {
      return res.status(400).json({
        error: file
          ? `Con imagen, el texto puede tener como máximo ${CAPTION_MAX} caracteres (ahora tiene ${text.length}).`
          : `El texto puede tener como máximo ${TEXT_MAX} caracteres (ahora tiene ${text.length}).`,
      });
    }

    if ((buttonText && !buttonUrl) || (!buttonText && buttonUrl)) {
      return res.status(400).json({ error: 'Para añadir un botón, rellena tanto el texto como el enlace.' });
    }
    if (buttonUrl) {
      try {
        const u = new URL(buttonUrl);
        if (u.protocol !== 'https:') throw new Error();
      } catch {
        return res.status(400).json({ error: 'El enlace del botón debe empezar por https://' });
      }
      if (buttonText.length > 60) return res.status(400).json({ error: 'El texto del botón es demasiado largo (máx. 60).' });
    }

    let scheduledAt = new Date();
    let sendNow = true;
    if (scheduledAtRaw) {
      const d = new Date(scheduledAtRaw);
      if (Number.isNaN(d.getTime())) return res.status(400).json({ error: 'La fecha programada no es válida.' });
      if (d.getTime() > Date.now() + 60_000) {
        scheduledAt = d;
        sendNow = false;
      }
    }

    const post = await prisma.telegramPost.create({
      data: {
        text,
        imageData: file ? file.buffer : null,
        imageMime: file ? file.mimetype : null,
        buttonText: buttonText || null,
        buttonUrl: buttonUrl || null,
        status: 'scheduled',
        scheduledAt,
      },
      select: { id: true },
    });

    if (sendNow) await processDueTelegramPosts(post.id);

    const saved = await prisma.telegramPost.findUnique({ where: { id: post.id }, select: postSelect });
    res.status(201).json({ post: serialize(saved, channelUsernameFromEnv()) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'No se pudo crear la promoción' });
  }
}

export async function cancelPost(req: Request, res: Response) {
  try {
    const result = await prisma.telegramPost.updateMany({
      where: { id: req.params.id, status: 'scheduled' },
      data: { status: 'cancelled' },
    });
    if (result.count === 0) return res.status(400).json({ error: 'Solo se pueden cancelar promociones programadas.' });
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'No se pudo cancelar' });
  }
}

export async function retryPost(req: Request, res: Response) {
  try {
    const result = await prisma.telegramPost.updateMany({
      where: { id: req.params.id, status: 'failed' },
      data: { status: 'scheduled', scheduledAt: new Date(), error: null },
    });
    if (result.count === 0) return res.status(400).json({ error: 'Solo se pueden reintentar promociones fallidas.' });
    await processDueTelegramPosts(req.params.id);
    const saved = await prisma.telegramPost.findUnique({ where: { id: req.params.id }, select: postSelect });
    res.json({ post: serialize(saved, channelUsernameFromEnv()) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'No se pudo reintentar' });
  }
}

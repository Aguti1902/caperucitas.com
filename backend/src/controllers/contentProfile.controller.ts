/**
 * Venta de contenido X: segundo perfil (opcional) de cada usuario.
 * - Un usuario solo puede tener uno. Puede tenerlo SIN perfil principal (solo venta de contenidos).
 * - El PREMIUM es el del perfil principal (no se paga dos veces); sin perfil principal,
 *   cuenta la promoción vigente o la suscripción de la cuenta.
 * - Teléfono/WhatsApp solo se muestran en público si el usuario es PREMIUM,
 *   igual que en el perfil principal.
 */
import { Request, Response } from 'express';
import multer from 'multer';
import { randomUUID } from 'crypto';
import prisma from '../lib/prisma';
import { AuthRequest } from '../middleware/auth.middleware';
import { isListingPremium } from '../utils/sexoGratis.utils';
import { ensureContentProfileSchema } from '../utils/content-profile-migrate.utils';
import { saveMediaBuffer, mediaPublicUrl, deleteMediaByUrl } from '../services/media-asset.service';

const MAX_PHOTOS = 7;
// hetero: parejas heterosexuales · gay: parejas gays · chica: chica sola · chico: chico solo
const CATEGORIES = ['hetero', 'gay', 'chica', 'chico'] as const;
const LANGUAGES = ['Español', 'Inglés', 'Catalán', 'Francés', 'Alemán', 'Italiano', 'Portugués', 'Árabe', 'Ruso'];

export const contentPhotoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'].includes(file.mimetype)) cb(null, true);
    else cb(new Error('Solo se permiten imágenes JPG, PNG o WEBP'));
  },
});

type MainProfile = {
  id: string;
  profileType: string | null;
  premiumUntil: Date | null;
  user: { subscription: { isActive: boolean | null } | null } | null;
};

async function loadMainProfiles(ids: string[]): Promise<Map<string, MainProfile>> {
  if (ids.length === 0) return new Map();
  const rows = (await prisma.profile.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      profileType: true,
      premiumUntil: true,
      user: { select: { subscription: { select: { isActive: true } } } },
    } as any,
  })) as unknown as MainProfile[];
  return new Map(rows.map((r) => [r.id, r]));
}

type UserInfo = { id: string; subscription: { isActive: boolean | null } | null };

async function loadUsers(ids: string[]): Promise<Map<string, UserInfo>> {
  if (ids.length === 0) return new Map();
  const rows = (await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, subscription: { select: { isActive: true } } } as any,
  })) as unknown as UserInfo[];
  return new Map(rows.map((r) => [r.id, r]));
}

function premiumFor(main: MainProfile | undefined, user: UserInfo | undefined): boolean {
  if (main) return isListingPremium(main as any);
  // Sin perfil principal: promoción vigente o suscripción de la cuenta
  return isListingPremium({ profileType: 'escort', premiumUntil: null, user: user ? { subscription: user.subscription } : null });
}

function toPublic(cp: any, main: MainProfile | undefined, full = false, user?: UserInfo) {
  const isPremium = premiumFor(main, user);
  const base = {
    id: cp.id,
    profileId: cp.profileId, // para «Mensaje»: llega a la bandeja del perfil principal
    alias: cp.alias,
    age: cp.age,
    category: cp.category,
    city: cp.city,
    photo: cp.photos?.[0] || null,
    isPremium,
    acceptMessages: Boolean(cp.profileId && main), // «Mensaje» llega al buzón del perfil principal
    phone: isPremium ? cp.phone || null : null,
    whatsapp: isPremium ? cp.whatsapp || null : null,
    aboutMe: full ? cp.aboutMe : (cp.aboutMe || '').slice(0, 140),
    updatedAt: cp.updatedAt,
  };
  if (!full) return base;
  return {
    ...base,
    photos: cp.photos || [],
    services: cp.services,
    links: parseLinks(cp.links),
    languages: cp.languages || [],
  };
}

function parseLinks(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/\s*[\n,]\s*/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => (/^https?:\/\//i.test(l) ? l : `https://${l}`))
    .filter((l) => {
      try {
        const u = new URL(l);
        return u.protocol === 'https:' || u.protocol === 'http:';
      } catch {
        return false;
      }
    })
    .slice(0, 8);
}

function cleanText(v: unknown, max: number): string | null {
  const s = typeof v === 'string' ? v.trim() : '';
  return s ? s.slice(0, max) : null;
}

/** Público: listado. ?category=hetero|gay */
export async function listContentProfiles(req: Request, res: Response) {
  try {
    await ensureContentProfileSchema();
    const category = String(req.query.category || '');
    const where: any = { isPaused: false, NOT: { photos: { isEmpty: true } } };
    if ((CATEGORIES as readonly string[]).includes(category)) where.category = category;

    const rows = await prisma.contentProfile.findMany({ where, orderBy: { updatedAt: 'desc' }, take: 300 });
    const mains = await loadMainProfiles(rows.map((r) => r.profileId).filter(Boolean) as string[]);
    const users = await loadUsers(rows.map((r) => r.userId));
    const list = rows
      .filter((r) => users.has(r.userId)) // si se borró la cuenta, no se muestra
      .map((r) => toPublic(r, r.profileId ? mains.get(r.profileId) : undefined, false, users.get(r.userId)));
    list.sort((a, b) => Number(b.isPremium) - Number(a.isPremium));
    res.json({ profiles: list });
  } catch (err) {
    console.error('Error listando contenido X:', err);
    res.status(500).json({ error: 'No se pudieron cargar los perfiles' });
  }
}

/** Público: detalle. */
export async function getContentProfile(req: Request, res: Response) {
  try {
    await ensureContentProfileSchema();
    const cp = await prisma.contentProfile.findUnique({ where: { id: req.params.id } });
    if (!cp || cp.isPaused) return res.status(404).json({ error: 'Perfil no encontrado' });
    const users = await loadUsers([cp.userId]);
    if (!users.has(cp.userId)) return res.status(404).json({ error: 'Perfil no encontrado' });
    const mains = await loadMainProfiles(cp.profileId ? [cp.profileId] : []);
    res.json({ profile: toPublic(cp, cp.profileId ? mains.get(cp.profileId) : undefined, true, users.get(cp.userId)) });
  } catch (err) {
    console.error('Error detalle contenido X:', err);
    res.status(500).json({ error: 'No se pudo cargar el perfil' });
  }
}

/** Propio: ver mi perfil de contenido (o null si aún no lo tiene). */
export async function getMyContentProfile(req: AuthRequest, res: Response) {
  try {
    await ensureContentProfileSchema();
    let cp = await prisma.contentProfile.findUnique({ where: { userId: req.userId! } });
    // Si creó el perfil principal después, enlazarlo (para compartir PREMIUM y recibir mensajes)
    if (cp && !cp.profileId && req.profileId) {
      cp = await prisma.contentProfile.update({ where: { id: cp.id }, data: { profileId: req.profileId } });
    }
    const mains = await loadMainProfiles(req.profileId ? [req.profileId] : []);
    const users = await loadUsers([req.userId!]);
    res.json({
      profile: cp,
      hasMainProfile: Boolean(req.profileId),
      isPremium: premiumFor(req.profileId ? mains.get(req.profileId) : undefined, users.get(req.userId!)),
    });
  } catch (err) {
    console.error('Error mi contenido X:', err);
    res.status(500).json({ error: 'No se pudo cargar tu perfil de contenido' });
  }
}

/** Propio: crear o actualizar. */
export async function saveMyContentProfile(req: AuthRequest, res: Response) {
  try {
    await ensureContentProfileSchema();
    const b = req.body || {};
    const alias = cleanText(b.alias, 20);
    const age = Number(b.age);
    const category = String(b.category || '');

    if (!alias) return res.status(400).json({ error: 'Pon un nombre o alias (máx. 20 caracteres).' });
    if (!Number.isInteger(age) || age < 18 || age > 99) {
      return res.status(400).json({ error: 'La edad debe estar entre 18 y 99 años.' });
    }
    if (!(CATEGORIES as readonly string[]).includes(category)) {
      return res.status(400).json({ error: 'Elige la categoría: Héteros, Gays, Chica o Chico.' });
    }
    if (b.confirmAdult !== true) {
      return res.status(400).json({ error: 'Debes confirmar que eres mayor de edad y que el contenido es tuyo.' });
    }

    const languages = Array.isArray(b.languages)
      ? b.languages.filter((l: unknown) => typeof l === 'string' && LANGUAGES.includes(l)).slice(0, LANGUAGES.length)
      : ['Español'];

    const data = {
      alias,
      age,
      category,
      aboutMe: cleanText(b.aboutMe, 2000),
      services: cleanText(b.services, 2000),
      links: cleanText(b.links, 1000),
      city: cleanText(b.city, 80),
      phone: cleanText(b.phone, 30),
      whatsapp: cleanText(b.whatsapp, 60),
      languages,
    };

    const existing = await prisma.contentProfile.findUnique({ where: { userId: req.userId! } });
    const saved = existing
      ? await prisma.contentProfile.update({
          where: { id: existing.id },
          data: { ...data, ...(req.profileId && !existing.profileId ? { profileId: req.profileId } : {}) },
        })
      : await prisma.contentProfile.create({
          data: { id: randomUUID(), userId: req.userId!, profileId: req.profileId ?? null, ...data },
        });

    res.json({ profile: saved });
  } catch (err) {
    console.error('Error guardando contenido X:', err);
    res.status(500).json({ error: 'No se pudo guardar tu perfil de contenido' });
  }
}

/** Propio: pausar / activar. */
export async function setMyContentPaused(req: AuthRequest, res: Response) {
  try {
    await ensureContentProfileSchema();
    const paused = req.body?.paused === true;
    const result = await prisma.contentProfile.updateMany({
      where: { userId: req.userId! },
      data: { isPaused: paused },
    });
    if (result.count === 0) return res.status(404).json({ error: 'Aún no tienes perfil de contenido' });
    res.json({ ok: true, isPaused: paused });
  } catch (err) {
    console.error('Error pausando contenido X:', err);
    res.status(500).json({ error: 'No se pudo cambiar el estado' });
  }
}

/** Propio: subir una foto. */
export async function uploadMyContentPhoto(req: AuthRequest, res: Response) {
  try {
    await ensureContentProfileSchema();
    const file = (req as any).file as Express.Multer.File | undefined;
    if (!file) return res.status(400).json({ error: 'No se ha recibido ninguna imagen' });

    const cp = await prisma.contentProfile.findUnique({ where: { userId: req.userId! } });
    if (!cp) return res.status(400).json({ error: 'Guarda primero los datos de tu perfil de contenido' });
    if (file.size === 0) return res.status(400).json({ error: 'La foto está vacía' });
    if ((cp.photos || []).length >= MAX_PHOTOS) {
      return res.status(400).json({ error: `Has llegado al máximo de ${MAX_PHOTOS} fotos` });
    }

    const saved = await saveMediaBuffer({ buffer: file.buffer, mimeType: file.mimetype });
    const url = mediaPublicUrl(req, saved.id);
    const updated = await prisma.contentProfile.update({
      where: { id: cp.id },
      data: { photos: [...(cp.photos || []), url] },
    });
    res.status(201).json({ profile: updated });
  } catch (err) {
    console.error('Error subiendo foto contenido X:', err);
    res.status(500).json({ error: 'No se pudo subir la foto' });
  }
}

/** Propio: borrar una foto (por su URL). */
export async function deleteMyContentPhoto(req: AuthRequest, res: Response) {
  try {
    await ensureContentProfileSchema();
    const url = String(req.body?.url || '');
    const cp = await prisma.contentProfile.findUnique({ where: { userId: req.userId! } });
    if (!cp || !(cp.photos || []).includes(url)) return res.status(404).json({ error: 'Foto no encontrada' });
    const updated = await prisma.contentProfile.update({
      where: { id: cp.id },
      data: { photos: cp.photos.filter((p) => p !== url) },
    });
    await deleteMediaByUrl(url).catch(() => {});
    res.json({ profile: updated });
  } catch (err) {
    console.error('Error borrando foto contenido X:', err);
    res.status(500).json({ error: 'No se pudo borrar la foto' });
  }
}

/** Propio: poner una foto como principal (la primera). */
export async function setMyContentCover(req: AuthRequest, res: Response) {
  try {
    await ensureContentProfileSchema();
    const url = String(req.body?.url || '');
    const cp = await prisma.contentProfile.findUnique({ where: { userId: req.userId! } });
    if (!cp || !(cp.photos || []).includes(url)) return res.status(404).json({ error: 'Foto no encontrada' });
    const updated = await prisma.contentProfile.update({
      where: { id: cp.id },
      data: { photos: [url, ...cp.photos.filter((p) => p !== url)] },
    });
    res.json({ profile: updated });
  } catch (err) {
    console.error('Error portada contenido X:', err);
    res.status(500).json({ error: 'No se pudo cambiar la foto principal' });
  }
}

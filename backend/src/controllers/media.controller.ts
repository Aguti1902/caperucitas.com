import { Request, Response } from 'express'
import prisma from '../lib/prisma'
import { ensureMediaAssetsSchema } from '../utils/media-assets-migrate.utils'
import { isHeic, toBrowserFriendlyImage } from '../utils/heic.utils'

/**
 * Tras convertir una foto, cambia su dirección (añade ?v=jpg) en los perfiles que la usan.
 * Así los navegadores que guardaron la versión HEIC (que no se veía) piden la nueva.
 */
export async function bustPhotoUrls(mediaId: string): Promise<void> {
  const suffix = `/api/media/${mediaId}`
  await prisma.$executeRawUnsafe(
    `UPDATE "Photo" SET url = url || '?v=jpg' WHERE url LIKE '%' || $1`,
    suffix
  )
  await prisma.$executeRawUnsafe(
    `UPDATE content_profiles
     SET photos = ARRAY(SELECT CASE WHEN p LIKE '%' || $1 THEN p || '?v=jpg' ELSE p END FROM unnest(photos) AS p)
     WHERE EXISTS (SELECT 1 FROM unnest(photos) AS p WHERE p LIKE '%' || $1)`,
    suffix
  ).catch(() => {})
}

/** Si la foto guardada es HEIC, la convierte a JPG, la guarda así y devuelve la versión buena. */
async function fixHeicIfNeeded(
  where: { column: 'id' | 'publicId'; value: string },
  row: { mimeType: string; data: Buffer }
): Promise<{ mimeType: string; data: Buffer }> {
  const data = Buffer.from(row.data)
  if (!isHeic(data, row.mimeType)) return { mimeType: row.mimeType, data }
  try {
    const fixed = await toBrowserFriendlyImage(data, row.mimeType)
    await prisma.$executeRawUnsafe(
      `UPDATE media_assets SET "mimeType" = $1, bytes = $2, data = $3 WHERE "${where.column}" = $4`,
      fixed.mimeType,
      fixed.buffer.length,
      fixed.buffer,
      where.value
    )
    if (where.column === 'id') await bustPhotoUrls(where.value).catch(() => {})
    return { mimeType: fixed.mimeType, data: fixed.buffer }
  } catch (err) {
    console.warn('⚠️ No se pudo convertir HEIC al servir:', (err as any)?.message)
    return { mimeType: row.mimeType, data }
  }
}

export const getMediaById = async (req: Request, res: Response) => {
  try {
    await ensureMediaAssetsSchema()
    const id = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '')
    if (!id) return res.status(400).json({ error: 'id inválido' })

    const rows = (await prisma.$queryRawUnsafe(
      `SELECT "mimeType", data FROM media_assets WHERE id = $1 LIMIT 1`,
      id
    )) as Array<{ mimeType: string; data: Buffer }>

    if (!rows[0]) return res.status(404).json({ error: 'Media no encontrada' })

    const media = await fixHeicIfNeeded({ column: 'id', value: id }, rows[0])
    res.setHeader('Content-Type', media.mimeType || 'image/jpeg')
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    res.send(media.data)
  } catch (error) {
    console.error('getMediaById:', error)
    res.status(500).json({ error: 'Error al servir media' })
  }
}

export const getMediaByPublicId = async (req: Request, res: Response) => {
  try {
    await ensureMediaAssetsSchema()
    // publicId puede venir URL-encoded con slashes: 9citas/profiles/xyz
    const raw = decodeURIComponent(String(req.params[0] || req.params.publicId || ''))
    const publicId = raw.replace(/\.\./g, '').slice(0, 300)
    if (!publicId) return res.status(400).json({ error: 'publicId inválido' })

    const rows = (await prisma.$queryRawUnsafe(
      `SELECT "mimeType", data FROM media_assets WHERE "publicId" = $1 LIMIT 1`,
      publicId
    )) as Array<{ mimeType: string; data: Buffer }>

    if (!rows[0]) return res.status(404).json({ error: 'Media no encontrada' })

    const media = await fixHeicIfNeeded({ column: 'publicId', value: publicId }, rows[0])
    res.setHeader('Content-Type', media.mimeType || 'image/jpeg')
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
    res.send(media.data)
  } catch (error) {
    console.error('getMediaByPublicId:', error)
    res.status(500).json({ error: 'Error al servir media' })
  }
}

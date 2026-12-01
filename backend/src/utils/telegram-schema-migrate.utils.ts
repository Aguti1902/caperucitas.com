import prisma from '../lib/prisma';

let schemaReady = false;

/** Crea la tabla de promociones de Telegram si no existe (no toca nada más). */
export async function ensureTelegramSchema(): Promise<void> {
  if (schemaReady) return;

  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS telegram_posts (
      id TEXT PRIMARY KEY,
      text TEXT NOT NULL,
      "imageData" BYTEA,
      "imageMime" TEXT,
      "buttonText" TEXT,
      "buttonUrl" TEXT,
      status TEXT NOT NULL DEFAULT 'scheduled',
      "scheduledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "sentAt" TIMESTAMP(3),
      error TEXT,
      "telegramMessageId" INTEGER,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  await prisma.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS "telegram_posts_status_scheduledAt_idx" ON telegram_posts(status, "scheduledAt");
  `);

  schemaReady = true;
}

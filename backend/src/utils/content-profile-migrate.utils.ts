import prisma from '../lib/prisma';

let ready = false;

/** Crea la tabla de perfiles de Venta de contenido X si no existe (no toca nada más). */
export async function ensureContentProfileSchema(): Promise<void> {
  if (ready) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS content_profiles (
      id TEXT PRIMARY KEY,
      "userId" TEXT NOT NULL,
      "profileId" TEXT,
      alias TEXT NOT NULL,
      age INTEGER NOT NULL,
      category TEXT NOT NULL,
      "aboutMe" TEXT,
      services TEXT,
      links TEXT,
      city TEXT,
      phone TEXT,
      whatsapp TEXT,
      languages TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
      photos TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
      "isPaused" BOOLEAN NOT NULL DEFAULT false,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL
    );
  `);
  await prisma.$executeRawUnsafe(
    `CREATE UNIQUE INDEX IF NOT EXISTS "content_profiles_userId_key" ON content_profiles("userId");`
  );
  await prisma.$executeRawUnsafe(
    `CREATE UNIQUE INDEX IF NOT EXISTS "content_profiles_profileId_key" ON content_profiles("profileId");`
  );
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "content_profiles_category_isPaused_idx" ON content_profiles(category, "isPaused");`
  );
  // Permite tener solo el perfil de contenido, sin perfil principal (no borra nada)
  await prisma.$executeRawUnsafe(`ALTER TABLE content_profiles ALTER COLUMN "profileId" DROP NOT NULL;`);
  ready = true;
}

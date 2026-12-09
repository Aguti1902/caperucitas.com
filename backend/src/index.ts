import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import { createServer } from 'http';
import { Server } from 'socket.io';
import * as fs from 'fs';
import * as path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cron from 'node-cron';
import { buildDatabaseUrl } from './lib/databaseUrl';

// Cargar variables de entorno ANTES de importar rutas/prisma
dotenv.config();
if (process.env.DATABASE_URL) {
  process.env.DATABASE_URL = buildDatabaseUrl(process.env.DATABASE_URL);
  console.log('🔒 DATABASE_URL configurada con pool limitado para Supabase');
}

// ========================================
// VALIDAR CONFIGURACIÓN CRÍTICA AL INICIO
// ========================================
console.log('\n🔍 ========================================');
console.log('🔍 VALIDANDO CONFIGURACIÓN DEL SERVIDOR');
console.log('🔍 ========================================');
console.log('📅 Última actualización: 2026-06-22 - WhatsApp integrado Baileys + Supabase');

// Validar variables de entorno críticas
const requiredEnvVars = {
  'DATABASE_URL': process.env.DATABASE_URL,
  'JWT_SECRET': process.env.JWT_SECRET,
  'RESEND_API_KEY': process.env.RESEND_API_KEY,
};

let hasErrors = false;

for (const [key, value] of Object.entries(requiredEnvVars)) {
  if (!value) {
    console.error(`❌ ${key} NO está configurado`);
    hasErrors = true;
  } else {
    // Ocultar valores sensibles en logs
    const displayValue = ['JWT_SECRET', 'RESEND_API_KEY', 'DATABASE_URL'].includes(key) 
      ? '***' 
      : value;
    console.log(`✅ ${key}: ${displayValue}`);
  }
}

// Opcional: SMTP (legacy, no requerido)
if (process.env.SMTP_HOST && process.env.SMTP_USER) {
  console.log(`ℹ️ SMTP_HOST: ${process.env.SMTP_HOST} (legacy, no se usa)`);
}

if (hasErrors) {
  console.error('\n❌ ========================================');
  console.error('❌ FALTAN VARIABLES DE ENTORNO CRÍTICAS');
  console.error('❌ Los emails NO se enviarán hasta que se configuren');
  console.error('❌ ========================================');
  console.error('\nConfigura RESEND_API_KEY en Railway');
  console.error('Obtén tu API key en: https://resend.com/api-keys\n');
} else {
  console.log('\n✅ ========================================');
  console.log('✅ TODAS LAS VARIABLES CRÍTICAS CONFIGURADAS');
  console.log('✅ ========================================\n');
}


// Importar rutas
import authRoutes from './routes/auth.routes';
import profileRoutes from './routes/profile.routes';
import photoRoutes from './routes/photo.routes';
import likeRoutes from './routes/like.routes';
import favoriteRoutes from './routes/favorite.routes';
import messageRoutes from './routes/message.routes';
import blockRoutes from './routes/block.routes';
import subscriptionRoutes from './routes/subscription.routes';
import roamRoutes from './routes/roam.routes';
import adminRoutes from './routes/admin.routes';
import contentProfileRoutes from './routes/contentProfile.routes';
import cruisingRoutes from './routes/cruising.routes';
import privatePhotoRoutes from './routes/privatePhoto.routes';
import reportRoutes from './routes/report.routes';
import paymentRoutes from './routes/payment.routes';
import seoRoutes from './routes/seo.routes';
import globalChatRoutes from './routes/globalChat.routes';
import mediaRoutes from './routes/media.routes';

// Importar servicios
import { setupSocketHandlers } from './services/socket.service';
import { setIO } from './services/socket.io';

const app = express();
/** Railway/Vercel envían X-Forwarded-For; obligatorio para rate-limit y IPs reales */
app.set('trust proxy', 1);
const httpServer = createServer(app);

// ============================================================
// SEGURIDAD: Rate limiting (definir antes de usarlo)
// ============================================================
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  // El chat global hace polling frecuente (presence + mensajes); no contar esas lecturas
  max: 2000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas peticiones. Inténtalo de nuevo en unos minutos.' },
  skip: (req) => {
    const p = (req.originalUrl || req.path || '').split('?')[0]
    // Lecturas / presencia del chat global (el postLimiter sigue limitando envíos)
    if (p.startsWith('/api/global-chat')) {
      if (req.method === 'GET') return true
      if (p === '/api/global-chat/presence' || p.endsWith('/presence')) return true
    }
    // Cruising tiene su propio límite (latido cada ~20 s por usuario)
    if (p.startsWith('/api/cruising')) return true
    return false
  },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 80,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos de autenticación. Espera 15 minutos.' },
  skip: (req) => {
    if (process.env.NODE_ENV === 'development') return true
    // No limitar verificación de email ni rutas de sesión (solo login/registro sensibles)
    const p = (req.originalUrl || req.path || '').split('?')[0]
    if (p.includes('/verify-email')) return true
    if (p.includes('/resend-verification')) return true
    if (p.endsWith('/refresh') || p.endsWith('/logout') || p.endsWith('/me')) return true
    return false
  },
});

// Configurar Socket.IO
// Obtener URLs del frontend desde variables de entorno o usar defaults
const frontendUrls = process.env.FRONTEND_URL 
  ? process.env.FRONTEND_URL.split(',').map(url => url.trim())
  : [
      'http://localhost:3000',
      'https://caperucitas.com',
      'https://www.caperucitas.com',
    ];

const io = new Server(httpServer, {
  cors: {
    origin: frontendUrls,
    credentials: true,
  },
});

// Configurar instancia global de Socket.IO
setIO(io);

// Middleware CORS — siempre incluir headers en respuestas (incl. errores 500)
const allowedOrigins: (string | RegExp)[] = [
  'http://localhost:3000',
  'https://caperucitas.com',
  'https://www.caperucitas.com',
  /^https:\/\/.*\.vercel\.app$/,
];

if (process.env.FRONTEND_URL) {
  const envOrigins = process.env.FRONTEND_URL.split(',').map((url) => url.trim()).filter(Boolean);
  allowedOrigins.push(...envOrigins);
  console.log('🌐 Orígenes CORS desde ENV:', envOrigins);
}

function isCorsOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  const listed = allowedOrigins.some((allowed) =>
    typeof allowed === 'string' ? origin === allowed : allowed.test(origin)
  );
  if (listed) return true;
  if (process.env.NODE_ENV === 'production') {
    return (
      origin.includes('vercel.app') ||
      origin.includes('caperucitas.com') ||
      origin.includes('9citas.com')
    );
  }
  return false;
}

function applyCorsHeaders(req: express.Request, res: express.Response): void {
  const origin = req.headers.origin;
  if (origin && isCorsOriginAllowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }
}

console.log('🌐 Configuración CORS activa');

app.use((req, res, next) => {
  applyCorsHeaders(req, res);
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, Origin');
    res.setHeader('Access-Control-Max-Age', '86400');
    return res.sendStatus(204);
  }
  next();
});

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || isCorsOriginAllowed(origin)) {
      callback(null, true);
    } else {
      console.warn(`⚠️  CORS bloqueado para: ${origin}`);
      callback(null, false);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin'],
  exposedHeaders: ['Content-Range', 'X-Content-Range'],
  preflightContinue: false,
  optionsSuccessStatus: 204,
}));

// ============================================================
// SEGURIDAD: Helmet y rate limiting — DESPUÉS de CORS
// ============================================================
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false,
}));
app.use(globalLimiter);

// IMPORTANTE: El webhook de Stripe necesita el body raw, así que lo configuramos antes
// Configurar express.raw para el webhook de Stripe
app.use('/api/payments/webhook', express.raw({ type: 'application/json' }));

// Middleware normal para el resto de rutas
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Servir archivos estáticos (uploads) — fotos de perfil/chat (Cloudinary deshabilitado)
for (const dir of ['uploads', 'uploads/profiles', 'uploads/chat']) {
  const full = path.join(process.cwd(), dir);
  if (!fs.existsSync(full)) fs.mkdirSync(full, { recursive: true });
}
app.use('/uploads', express.static(path.join(process.cwd(), 'uploads'), {
  maxAge: '7d',
  fallthrough: true,
}));

// Servir fotos de perfiles falsos (desarrollo y producción)
const fakePhotosPath = path.join(__dirname, '../fake-profiles-photos');
if (fs.existsSync(fakePhotosPath)) {
  app.use('/fake-photos', express.static(fakePhotosPath));
  console.log('✅ Servidor de fotos falsas activado en /fake-photos');
} else {
  console.warn('⚠️  Carpeta fake-profiles-photos no encontrada');
}

// Rutas
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/photos', photoRoutes);
app.use('/api/media', mediaRoutes);
app.use('/api/likes', likeRoutes);
app.use('/api/favorites', favoriteRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/blocks', blockRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/roam', roamRoutes);
app.use('/api/admin', adminRoutes);
app.get('/api/telegram/link', async (req, res, next) => {
  try {
    const { getPublicTelegramLink } = await import('./controllers/telegram.controller');
    await getPublicTelegramLink(req, res);
  } catch (err) {
    next(err);
  }
});
app.use('/api/content-profiles', contentProfileRoutes);
app.use('/api/cruising', cruisingRoutes);
app.use('/api/private-photos', privatePhotoRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/seo', seoRoutes);
app.use('/api/global-chat', globalChatRoutes);

// Ruta de health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    message: 'Caperucitas API is running',
    version: '2026-06-22-whatsapp-cost-0-035-fix',
  });
});

// Socket.IO handlers
setupSocketHandlers(io);

// Cron: recordatorio suscripción que expira en 3 días (se ejecuta cada día a las 9:00 AM)
cron.schedule('0 9 * * *', async () => {
  console.log('⏰ Cron: comprobando suscripciones próximas a expirar...');
  try {
    const { sendSubscriptionReminderEmail } = await import('./utils/email-resend.utils');
    const prisma = (await import('./lib/prisma')).default;
    const now = new Date();
    const in3days = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    const in4days = new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000);
    const expiringSubs = await prisma.subscription.findMany({
      where: {
        isActive: true,
        endDate: { gte: in3days, lt: in4days },
      },
      select: {
        endDate: true,
        userId: true,
      },
    });
    for (const sub of expiringSubs) {
      const user = await prisma.user.findUnique({ where: { id: sub.userId }, select: { email: true } });
      if (user?.email && sub.endDate) {
        await sendSubscriptionReminderEmail(user.email, sub.endDate);
        console.log(`📧 Recordatorio enviado a ${user.email}`);
      }
    }
    console.log(`✅ Cron terminado: ${expiringSubs.length} recordatorios enviados`);
  } catch (err) {
    console.error('❌ Error en cron de suscripciones:', err);
  }
});

// Cron: Sexo gratis — pausar caducados + avisar 7 días antes
cron.schedule('15 9 * * *', async () => {
  console.log('⏰ Cron: freemium Sexo gratis (caducidad / avisos)...');
  try {
    const { isFreeAllPremiumPeriod } = await import('./utils/sexoGratis.utils');
    if (isFreeAllPremiumPeriod()) {
      console.log('ℹ️ Promo FREE_ALL_PREMIUM activa — sin pausar ni avisar caducidad');
      return;
    }
    const prisma = (await import('./lib/prisma')).default;
    const { sendListingExpiryReminderEmail } = await import('./utils/email-resend.utils');
    const now = new Date();

    // Pausar anuncios caducados
    const paused = await prisma.profile.updateMany({
      where: {
        profileType: 'sexo_gratis',
        isPaused: false,
        listingExpiresAt: { lt: now },
      },
      data: { isPaused: true },
    });
    if (paused.count > 0) {
      console.log(`⏸️ Pausados ${paused.count} perfiles Sexo gratis caducados`);
    }

    // Aviso ~7 días antes
    const in7 = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const in8 = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);
    const expiring = await prisma.profile.findMany({
      where: {
        profileType: 'sexo_gratis',
        isPaused: false,
        listingExpiresAt: { gte: in7, lt: in8 },
      },
      include: { user: { select: { email: true } } },
    });

    for (const p of expiring) {
      if (p.user?.email && p.listingExpiresAt) {
        await sendListingExpiryReminderEmail(p.user.email, p.listingExpiresAt, p.title);
        console.log(`📧 Aviso caducidad Sexo gratis → ${p.user.email}`);
      }
    }
    console.log(`✅ Cron Sexo gratis: ${expiring.length} avisos`);
  } catch (err) {
    console.error('❌ Error cron Sexo gratis:', err);
  }
});

// Cron: inactividad — emails cada ~30 días; aviso ~7 días antes de 90; pausa solo si AUTO_PAUSE_INACTIVE=true
cron.schedule('30 9 * * *', async () => {
  console.log('⏰ Cron: inactividad perfiles...');
  try {
    const prisma = (await import('./lib/prisma')).default;
    const { sendInactivityReminderEmail } = await import('./utils/email-resend.utils');
    const {
      INACTIVITY_PAUSE_DAYS,
      INACTIVITY_WARNING_DAYS,
      INACTIVITY_EMAIL_EVERY_DAYS,
      AUTO_PAUSE_INACTIVE_ENABLED,
    } = await import('./utils/sexoGratis.utils');

    const now = new Date();
    const inactiveSince = new Date(
      now.getTime() - INACTIVITY_EMAIL_EVERY_DAYS * 24 * 60 * 60 * 1000
    );
    const warnSince = new Date(now.getTime() - INACTIVITY_WARNING_DAYS * 24 * 60 * 60 * 1000);
    const pauseSince = new Date(now.getTime() - INACTIVITY_PAUSE_DAYS * 24 * 60 * 60 * 1000);
    const emailCooldown = new Date(
      now.getTime() - (INACTIVITY_EMAIL_EVERY_DAYS - 1) * 24 * 60 * 60 * 1000
    );

    const candidates = await prisma.profile.findMany({
      where: {
        isPaused: false,
        lastSeenAt: { lt: inactiveSince },
      },
      include: { user: { select: { email: true } } },
      take: 300,
    });

    let sent = 0;
    for (const p of candidates as any[]) {
      if (!p.user?.email) continue;
      // Soft-deleted o email reciente: saltar (columnas vía raw si hace falta)
      try {
        const meta = (await prisma.$queryRawUnsafe(
          `SELECT "deletedAt", "lastInactivityEmailAt" FROM profiles WHERE id = $1`,
          p.id
        )) as Array<{ deletedAt: Date | null; lastInactivityEmailAt: Date | null }>;
        const row = meta[0];
        if (row?.deletedAt) continue;
        if (row?.lastInactivityEmailAt && new Date(row.lastInactivityEmailAt) >= emailCooldown) {
          continue;
        }
      } catch {
        /* columnas no migradas aún */
      }

      const daysInactive = Math.max(
        1,
        Math.floor((now.getTime() - new Date(p.lastSeenAt).getTime()) / (24 * 60 * 60 * 1000))
      );
      const warningNearPause = new Date(p.lastSeenAt).getTime() <= warnSince.getTime();
      try {
        await sendInactivityReminderEmail(p.user.email, p.title, daysInactive, warningNearPause);
        try {
          await prisma.$executeRawUnsafe(
            `UPDATE profiles SET "lastInactivityEmailAt" = NOW() WHERE id = $1`,
            p.id
          );
        } catch {
          /* ignore */
        }
        sent++;
      } catch (e) {
        console.warn(`⚠️ Email inactividad falló (${p.id}):`, e);
      }
    }

    if (AUTO_PAUSE_INACTIVE_ENABLED) {
      const paused = await prisma.profile.updateMany({
        where: {
          isPaused: false,
          lastSeenAt: { lt: pauseSince },
        },
        data: { isPaused: true },
      });
      if (paused.count > 0) {
        console.log(`⏸️ Pausados por inactividad (${INACTIVITY_PAUSE_DAYS}d): ${paused.count}`);
      }
    } else {
      console.log('ℹ️ AUTO_PAUSE_INACTIVE desactivado — solo emails de aviso');
    }

    console.log(`✅ Cron inactividad: ${sent} emails`);
  } catch (err) {
    console.error('❌ Error cron inactividad:', err);
  }
});

// Cron: marcar offline perfiles con lastSeen antiguo (sesión colgada)
cron.schedule('*/15 * * * *', async () => {
  try {
    const prisma = (await import('./lib/prisma')).default;
    const stale = new Date(Date.now() - 20 * 60 * 1000);
    await prisma.profile.updateMany({
      where: { isOnline: true, lastSeenAt: { lt: stale } },
      data: { isOnline: false },
    });
  } catch (err) {
    console.error('❌ Error cron stale online:', err);
  }
});

// Cron: reanudar campañas WhatsApp pausadas por límite diario (00:05 UTC)
cron.schedule('5 0 * * *', async () => {
  console.log('⏰ Cron: reanudando campañas WhatsApp pausadas por límite diario...');
  try {
    const { resumeDailyPausedCampaigns } = await import('./services/whatsapp-campaign.service');
    await resumeDailyPausedCampaigns();
  } catch (err) {
    console.error('❌ Error cron WhatsApp daily resume:', err);
  }
});

// Cron: publicar promociones de Telegram programadas (cada minuto)
cron.schedule('* * * * *', async () => {
  try {
    const { processDueTelegramPosts } = await import('./services/telegram.service');
    await processDueTelegramPosts();
  } catch (err) {
    console.error('❌ Error cron Telegram:', err);
  }
});

// Cron: Cruising — caducar conexiones sin actividad (15 min) y permisos vencidos
cron.schedule('* * * * *', async () => {
  try {
    const { expireCruising } = await import('./services/cruising.service');
    await expireCruising();
  } catch (err) {
    console.error('❌ Error cron Cruising:', err);
  }
});

// Cron SEO diario (06:15 UTC): cobertura ciudades + IndexNow + informe
cron.schedule('15 6 * * *', async () => {
  console.log('⏰ Cron: SEO diario…');
  try {
    const { runSeoDailyJob } = await import('./services/seo-daily.service');
    await runSeoDailyJob();
  } catch (err) {
    console.error('❌ Error cron SEO diario:', err);
  }
});

// Manejo de errores global — siempre con headers CORS
app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Error:', err);
  applyCorsHeaders(req, res);
  const status = err.status || (err.message === 'Not allowed by CORS' ? 403 : 500);
  res.status(status).json({
    error: err.message || 'Error interno del servidor',
  });
});

// Iniciar servidor — migrar esquema WhatsApp ANTES de aceptar peticiones
const PORT = process.env.PORT || 4000;

async function runPrismaDbPush(retries = 3): Promise<void> {
  const backendDir = path.join(__dirname, '..');
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await execFileAsync('npx', ['prisma', 'db', 'push', '--skip-generate'], {
        cwd: backendDir,
        timeout: 120_000,
      });
      console.log('✅ prisma db push OK');
      return;
    } catch (err: any) {
      const msg = err?.stderr || err?.message || err;
      console.warn(`⚠️ prisma db push intento ${attempt}/${retries}:`, msg);
      if (attempt < retries) await new Promise((r) => setTimeout(r, 5000 * attempt));
    }
  }
}

async function bootstrap() {
  try {
    const { ensureProfileSchema } = await import('./utils/profile-schema-migrate.utils');
    await ensureProfileSchema();
  } catch (err: any) {
    console.warn('⚠️ Profile schema al arrancar:', err?.message);
  }

  try {
    const { ensureGlobalChatSchema } = await import('./utils/global-chat-migrate.utils');
    await ensureGlobalChatSchema();
    console.log('✅ Global chat schema listo');
  } catch (err: any) {
    console.warn('⚠️ Global chat schema al arrancar:', err?.message);
  }

  try {
    const { ensureTelegramSchema } = await import('./utils/telegram-schema-migrate.utils');
    await ensureTelegramSchema();
    const { recoverStuckTelegramPosts } = await import('./services/telegram.service');
    await recoverStuckTelegramPosts();
    console.log('✅ Telegram schema listo');
  } catch (err: any) {
    console.warn('⚠️ Telegram schema al arrancar:', err?.message);
  }

  // Fotos HEIC del perfil «Gohez» ya convertidas a JPG el 09/12/2026: cambiar su dirección
  // para que los navegadores que guardaron la versión vieja descarguen la buena (no se repite).
  try {
    const { bustPhotoUrls } = await import('./controllers/media.controller');
    for (const id of ['69308b82-6490-4fba-a3d6-b8e3f83dcd5a', '22884f26-09f5-4b20-a6aa-bfb2a30415ae']) await bustPhotoUrls(id);
  } catch (err: any) {
    console.warn('⚠️ Ajuste de fotos HEIC:', err?.message);
  }

  try {
    const { ensureCruisingSchema } = await import('./utils/cruising-migrate.utils');
    await ensureCruisingSchema();
    console.log('✅ Cruising schema listo');
  } catch (err: any) {
    console.warn('⚠️ Cruising schema al arrancar:', err?.message);
  }

  try {
    const { ensureContentProfileSchema } = await import('./utils/content-profile-migrate.utils');
    await ensureContentProfileSchema();
    console.log('✅ Contenido X schema listo');
  } catch (err: any) {
    console.warn('⚠️ Contenido X schema al arrancar:', err?.message);
  }

  try {
    const { ensureWhatsAppSchema } = await import('./utils/whatsapp-schema-migrate.utils');
    await ensureWhatsAppSchema();
    await runPrismaDbPush();
    console.log('✅ WhatsApp schema listo antes de arrancar');

    const { clearWhatsAppMessageHistory } = await import('./utils/whatsapp-db.utils');
    const prismaClient = (await import('./lib/prisma')).default;
    try {
      const sentCount = await prismaClient.whatsAppMessageLog.count({ where: { status: 'sent' } });
      if (sentCount > 0 && sentCount <= 50) {
        const deleted = await clearWhatsAppMessageHistory();
        console.log(`✅ WhatsApp: reseteados ${deleted} mensajes de prueba al arrancar (tenías ${sentCount} usados)`);
      }
    } catch {
      /* tablas recién creadas */
    }
  } catch (err: any) {
    console.warn('⚠️ WhatsApp schema al arrancar:', err?.message);
  }

  httpServer.listen(PORT, () => {
    console.log(`🚀 Servidor corriendo en http://localhost:${PORT}`);
    console.log(`📡 WebSocket disponible en ws://localhost:${PORT}`);

    import('./services/whatsapp.service').then(({ getWhatsAppProvider, getDefaultInstanceName, isWhatsAppConfigured }) => {
      console.log(`📱 WhatsApp provider: ${getWhatsAppProvider()} | instancia: ${getDefaultInstanceName()} | configurado: ${isWhatsAppConfigured()}`);
    }).catch(() => {});

    setTimeout(() => {
      import('./services/whatsapp-baileys.service')
        .then(({ restoreBuiltinSessions }) => restoreBuiltinSessions())
        .catch((err) => console.warn('WhatsApp restore:', err?.message));

      setTimeout(() => {
        import('./services/whatsapp-campaign.service')
          .then(({ recoverInterruptedCampaigns }) => recoverInterruptedCampaigns())
          .catch((err) => console.warn('WhatsApp campaigns recover:', err?.message));
      }, 12000);
    }, 5000);
  });
}

bootstrap().catch((err) => {
  console.error('Error fatal al arrancar:', err);
  process.exit(1);
});

// Exportar io para usarlo en otros módulos si es necesario
export { io };


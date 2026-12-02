import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import * as c from '../controllers/cruising.controller';

const router = Router();

// Límite general por red para frenar a quien intente consultar el mapa en bucle
const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas peticiones, espera un momento.' },
});

router.get('/stats', c.stats);
router.post('/activate', limiter, c.activate);
router.post('/sync', limiter, c.sync);
router.post('/disconnect', c.disconnect); // PÁNICO: sin límite, siempre debe funcionar
router.post('/exact/request', limiter, c.requestExact);
router.post('/exact/respond', limiter, c.respondExact);
router.post('/exact/revoke', c.revokeExact);
router.post('/block', limiter, c.block);
router.post('/report', limiter, c.report);

export default router;

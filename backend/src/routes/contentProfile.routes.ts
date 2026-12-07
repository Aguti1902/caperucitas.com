import { Router, RequestHandler } from 'express';
import { authenticateToken } from '../middleware/auth.middleware';
import * as c from '../controllers/contentProfile.controller';

const router = Router();

const photoUpload: RequestHandler = (req, res, next) => {
  c.contentPhotoUpload.single('photo')(req, res, (err: any) => {
    if (err) {
      const msg = err?.code === 'LIMIT_FILE_SIZE' ? 'La foto pesa demasiado (máximo 5 MB).' : err?.message || 'Imagen no válida';
      return res.status(400).json({ error: msg });
    }
    next();
  });
};

// Propios (requieren sesión; el perfil principal es opcional)
router.get('/me', authenticateToken, c.getMyContentProfile);
router.put('/me', authenticateToken, c.saveMyContentProfile);
router.post('/me/pause', authenticateToken, c.setMyContentPaused);
router.post('/me/photos', authenticateToken, photoUpload, c.uploadMyContentPhoto);
router.post('/me/photos/delete', authenticateToken, c.deleteMyContentPhoto);
router.post('/me/photos/cover', authenticateToken, c.setMyContentCover);

// Públicos
router.get('/', c.listContentProfiles);
router.get('/:id', c.getContentProfile);

export default router;

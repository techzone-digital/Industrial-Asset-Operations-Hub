import { Router } from 'express';
import { getMeController, loginController } from '../controllers/auth.controller';
import { authenticate } from '../middleware/auth.middleware';

const router = Router();

router.post('/login', loginController);
router.get('/me', authenticate, getMeController);

export default router;


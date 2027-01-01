import { UserRole } from '@prisma/client';
import { Router } from 'express';
import {
  createAssetController,
  deleteAssetController,
  getAssetByIdController,
  listAssetsController,
  updateAssetController,
} from '../controllers/asset.controller';
import { authenticate, requireRole } from '../middleware/auth.middleware';

const router = Router();

router.use(authenticate);

router.get('/', listAssetsController);
router.get('/:id', getAssetByIdController);
router.post('/', requireRole(UserRole.ADMIN), createAssetController);
router.patch('/:id', requireRole(UserRole.ADMIN), updateAssetController);
router.delete('/:id', requireRole(UserRole.ADMIN), deleteAssetController);

export default router;


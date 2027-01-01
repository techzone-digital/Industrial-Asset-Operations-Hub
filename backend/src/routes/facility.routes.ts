import { UserRole } from '@prisma/client';
import { Router } from 'express';
import {
  createFacilityController,
  deleteFacilityController,
  getFacilityByIdController,
  listFacilitiesController,
  updateFacilityController,
} from '../controllers/facility.controller';
import { authenticate, requireRole } from '../middleware/auth.middleware';

const router = Router();

router.use(authenticate);

router.get('/', listFacilitiesController);
router.get('/:id', getFacilityByIdController);
router.post('/', requireRole(UserRole.ADMIN), createFacilityController);
router.patch('/:id', requireRole(UserRole.ADMIN), updateFacilityController);
router.delete('/:id', requireRole(UserRole.ADMIN), deleteFacilityController);

export default router;


import { Router } from 'express';
import {
  getHistoricalTelemetryController,
  getRecentTelemetryController,
  ingestTelemetryController,
} from '../controllers/telemetry.controller';
import { authenticate } from '../middleware/auth.middleware';

const router = Router();

router.use(authenticate);

router.post('/', ingestTelemetryController);
router.get('/recent', getRecentTelemetryController);
router.get('/history', getHistoricalTelemetryController);

export default router;


import express, { NextFunction, Request, Response } from 'express';
import { errorHandler } from './middleware/error.middleware';
import authRoutes from './routes/auth.routes';
import facilityRoutes from './routes/facility.routes';
import assetRoutes from './routes/asset.routes';
import telemetryRoutes from './routes/telemetry.routes';
import { AppError } from './utils/AppError';

const app = express();

app.use(express.json());

app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: 'Industrial Asset Operations Hub API is running',
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/facilities', facilityRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/telemetry', telemetryRoutes);

app.use((_req: Request, _res: Response, next: NextFunction) => {
  next(new AppError('Route not found', 404));
});

app.use(errorHandler);

export default app;

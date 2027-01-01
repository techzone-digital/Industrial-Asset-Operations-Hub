import { NextFunction, Request, Response } from 'express';
import * as telemetryService from '../services/telemetry.service';
import { AppError } from '../utils/AppError';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const validateUuid = (value: unknown, fieldName: string): string => {
  if (typeof value !== 'string' || !UUID_REGEX.test(value)) {
    throw new AppError(`Invalid ${fieldName}`, 400);
  }
  return value;
};

const validateFiniteNumber = (value: unknown, fieldName: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new AppError(`${fieldName} must be a finite number`, 400);
  }
  return value;
};

const validateDate = (value: unknown, fieldName: string): Date => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError(`Invalid ${fieldName}`, 400);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new AppError(`Invalid ${fieldName}`, 400);
  }
  return parsed;
};

export const ingestTelemetryController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    const {
      assetId,
      temperature,
      vibration,
      pressure,
      recordedAt,
      idempotencyKey,
    } = req.body as Record<string, unknown>;

    const input: telemetryService.IngestTelemetryInput = {
      assetId: validateUuid(assetId, 'assetId'),
      temperature: validateFiniteNumber(temperature, 'temperature'),
      vibration: validateFiniteNumber(vibration, 'vibration'),
      recordedAt:
        recordedAt !== undefined
          ? validateDate(recordedAt, 'recordedAt')
          : new Date(),
    };

    if (pressure !== undefined) {
      input.pressure =
        pressure === null ? null : validateFiniteNumber(pressure, 'pressure');
    }

    if (idempotencyKey !== undefined) {
      if (typeof idempotencyKey !== 'string' || idempotencyKey.trim().length === 0) {
        throw new AppError('idempotencyKey must be a non-empty string', 400);
      }
      input.idempotencyKey = idempotencyKey.trim();
    }

    const record = await telemetryService.ingestTelemetry(
      req.user.organizationId,
      input,
    );

    res.status(201).json({
      success: true,
      data: record,
    });
  } catch (err) {
    next(err);
  }
};

export const getRecentTelemetryController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    const filters: telemetryService.RecentTelemetryFilters = {
      limit: 50,
    };

    if (req.query.assetId !== undefined) {
      filters.assetId = validateUuid(req.query.assetId, 'assetId');
    }

    if (req.query.limit !== undefined) {
      const rawLimit = Number(req.query.limit);
      if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 100) {
        throw new AppError('limit must be an integer between 1 and 100', 400);
      }
      filters.limit = rawLimit;
    }

    const records = await telemetryService.getRecentTelemetry(
      req.user.organizationId,
      filters,
    );

    res.status(200).json({
      success: true,
      data: records,
    });
  } catch (err) {
    next(err);
  }
};

export const getHistoricalTelemetryController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    const filters: telemetryService.HistoricalTelemetryFilters = {};

    if (req.query.assetId !== undefined) {
      filters.assetId = validateUuid(req.query.assetId, 'assetId');
    }

    if (req.query.from !== undefined) {
      filters.from = validateDate(req.query.from, 'from');
    }

    if (req.query.to !== undefined) {
      filters.to = validateDate(req.query.to, 'to');
    }

    if (filters.from && filters.to && filters.from > filters.to) {
      throw new AppError('from date must not be after to date', 400);
    }

    const records = await telemetryService.getHistoricalTelemetry(
      req.user.organizationId,
      filters,
    );

    res.status(200).json({
      success: true,
      data: records,
    });
  } catch (err) {
    next(err);
  }
};


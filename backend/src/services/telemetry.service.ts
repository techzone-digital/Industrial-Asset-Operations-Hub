import { Prisma, Telemetry } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/AppError';

export interface SerializedTelemetry {
  id: string;
  organizationId: string;
  assetId: string;
  idempotencyKey: string | null;
  recordedAt: Date;
  temperature: number;
  vibration: number;
  pressure: number | null;
  isAbnormal: boolean;
  createdAt: Date;
}

export interface IngestTelemetryInput {
  assetId: string;
  recordedAt: Date;
  temperature: number;
  vibration: number;
  pressure?: number | null;
  idempotencyKey?: string;
}

export interface RecentTelemetryFilters {
  assetId?: string;
  limit?: number;
}

export interface HistoricalTelemetryFilters {
  assetId?: string;
  from?: Date;
  to?: Date;
}

const serializeTelemetry = (record: Telemetry): SerializedTelemetry => ({
  ...record,
  id: record.id.toString(),
});

export const ingestTelemetry = async (
  organizationId: string,
  input: IngestTelemetryInput,
): Promise<SerializedTelemetry> => {
  const asset = await prisma.asset.findFirst({
    where: {
      id: input.assetId,
      organizationId,
    },
    select: {
      id: true,
      maxTemperature: true,
      maxVibration: true,
    },
  });

  if (!asset) {
    throw new AppError('Asset not found', 404);
  }

  const isAbnormal =
    (asset.maxTemperature !== null && input.temperature > asset.maxTemperature) ||
    (asset.maxVibration !== null && input.vibration > asset.maxVibration);

  try {
    const created = await prisma.telemetry.create({
      data: {
        organizationId,
        assetId: input.assetId,
        recordedAt: input.recordedAt,
        temperature: input.temperature,
        vibration: input.vibration,
        ...(input.pressure !== undefined ? { pressure: input.pressure } : {}),
        ...(input.idempotencyKey !== undefined
          ? { idempotencyKey: input.idempotencyKey }
          : {}),
        isAbnormal,
      },
    });

    return serializeTelemetry(created);
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002' &&
      input.idempotencyKey !== undefined
    ) {
      const existing = await prisma.telemetry.findFirst({
        where: {
          organizationId,
          assetId: input.assetId,
          idempotencyKey: input.idempotencyKey,
        },
      });

      if (existing) {
        return serializeTelemetry(existing);
      }
    }

    throw err;
  }
};

export const getRecentTelemetry = async (
  organizationId: string,
  filters: RecentTelemetryFilters = {},
): Promise<SerializedTelemetry[]> => {
  const records = await prisma.telemetry.findMany({
    where: {
      organizationId,
      ...(filters.assetId ? { assetId: filters.assetId } : {}),
    },
    orderBy: { recordedAt: 'desc' },
    ...(filters.limit !== undefined ? { take: filters.limit } : {}),
  });

  return records.map(serializeTelemetry);
};

export const getHistoricalTelemetry = async (
  organizationId: string,
  filters: HistoricalTelemetryFilters = {},
): Promise<SerializedTelemetry[]> => {
  const recordedAtFilter: Prisma.DateTimeFilter = {};
  if (filters.from !== undefined) {
    recordedAtFilter.gte = filters.from;
  }
  if (filters.to !== undefined) {
    recordedAtFilter.lte = filters.to;
  }

  const records = await prisma.telemetry.findMany({
    where: {
      organizationId,
      ...(filters.assetId ? { assetId: filters.assetId } : {}),
      ...(filters.from !== undefined || filters.to !== undefined
        ? { recordedAt: recordedAtFilter }
        : {}),
    },
    orderBy: { recordedAt: 'asc' },
  });

  return records.map(serializeTelemetry);
};


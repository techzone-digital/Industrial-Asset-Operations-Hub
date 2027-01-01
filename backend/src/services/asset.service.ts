import { Asset, AssetStatus, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/AppError';

export interface ListAssetsFilters {
  facilityId?: string;
  status?: AssetStatus;
}

export interface CreateAssetInput {
  facilityId: string;
  name: string;
  type: string;
  serialNumber: string;
  status?: AssetStatus;
  maxTemperature?: number;
  maxVibration?: number;
}

export interface UpdateAssetInput {
  facilityId?: string;
  name?: string;
  type?: string;
  serialNumber?: string;
  status?: AssetStatus;
  maxTemperature?: number | null;
  maxVibration?: number | null;
}

const verifyFacilityOwnership = async (
  organizationId: string,
  facilityId: string,
): Promise<void> => {
  const facility = await prisma.facility.findFirst({
    where: {
      id: facilityId,
      organizationId,
    },
    select: { id: true },
  });

  if (!facility) {
    throw new AppError('Facility not found', 404);
  }
};

export const listAssets = async (
  organizationId: string,
  filters: ListAssetsFilters,
): Promise<Asset[]> => {
  return prisma.asset.findMany({
    where: {
      organizationId,
      ...(filters.facilityId ? { facilityId: filters.facilityId } : {}),
      ...(filters.status ? { status: filters.status } : {}),
    },
    orderBy: { createdAt: 'desc' },
  });
};

export const getAssetById = async (
  organizationId: string,
  id: string,
): Promise<Asset> => {
  const asset = await prisma.asset.findFirst({
    where: { id, organizationId },
  });

  if (!asset) {
    throw new AppError('Asset not found', 404);
  }

  return asset;
};

export const createAsset = async (
  organizationId: string,
  input: CreateAssetInput,
): Promise<Asset> => {
  await verifyFacilityOwnership(organizationId, input.facilityId);

  try {
    return await prisma.asset.create({
      data: {
        organizationId,
        facilityId: input.facilityId,
        name: input.name,
        type: input.type,
        serialNumber: input.serialNumber,
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.maxTemperature !== undefined
          ? { maxTemperature: input.maxTemperature }
          : {}),
        ...(input.maxVibration !== undefined
          ? { maxVibration: input.maxVibration }
          : {}),
      },
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      throw new AppError('Asset with this serial number already exists', 409);
    }
    throw err;
  }
};

export const updateAsset = async (
  organizationId: string,
  id: string,
  input: UpdateAssetInput,
): Promise<Asset> => {
  const existing = await prisma.asset.findFirst({
    where: { id, organizationId },
  });

  if (!existing) {
    throw new AppError('Asset not found', 404);
  }

  if (input.facilityId !== undefined) {
    await verifyFacilityOwnership(organizationId, input.facilityId);
  }

  try {
    return await prisma.asset.update({
      where: {
        organizationId_id: {
          organizationId,
          id,
        },
      },
      data: {
        ...(input.facilityId !== undefined ? { facilityId: input.facilityId } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.serialNumber !== undefined
          ? { serialNumber: input.serialNumber }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.maxTemperature !== undefined
          ? { maxTemperature: input.maxTemperature }
          : {}),
        ...(input.maxVibration !== undefined
          ? { maxVibration: input.maxVibration }
          : {}),
      },
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      throw new AppError('Asset with this serial number already exists', 409);
    }
    throw err;
  }
};

export const deleteAsset = async (
  organizationId: string,
  id: string,
): Promise<void> => {
  const existing = await prisma.asset.findFirst({
    where: { id, organizationId },
  });

  if (!existing) {
    throw new AppError('Asset not found', 404);
  }

  const [telemetryCount, issueCount] = await Promise.all([
    prisma.telemetry.count({
      where: {
        organizationId,
        assetId: id,
      },
    }),
    prisma.maintenanceIssue.count({
      where: {
        organizationId,
        assetId: id,
      },
    }),
  ]);

  if (telemetryCount > 0 || issueCount > 0) {
    throw new AppError(
      'Cannot delete asset with existing telemetry or maintenance issues',
      409,
    );
  }

  await prisma.asset.delete({
    where: {
      organizationId_id: {
        organizationId,
        id,
      },
    },
  });
};


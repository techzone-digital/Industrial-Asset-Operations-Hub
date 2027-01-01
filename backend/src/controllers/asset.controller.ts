import { AssetStatus } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import * as assetService from '../services/asset.service';
import { AppError } from '../utils/AppError';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const VALID_ASSET_STATUSES = new Set<string>(Object.values(AssetStatus));

const validateUuid = (value: unknown, fieldName: string): string => {
  if (typeof value !== 'string' || !UUID_REGEX.test(value)) {
    throw new AppError(`Invalid ${fieldName}`, 400);
  }
  return value;
};

const validateNonEmptyString = (value: unknown, fieldName: string): string => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AppError(`${fieldName} is required and must be a non-empty string`, 400);
  }
  return value.trim();
};

const validateAssetStatus = (value: unknown): AssetStatus => {
  if (typeof value !== 'string' || !VALID_ASSET_STATUSES.has(value)) {
    throw new AppError('Invalid asset status', 400);
  }
  return value as AssetStatus;
};

const validateFiniteNumber = (value: unknown, fieldName: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new AppError(`${fieldName} must be a finite number`, 400);
  }
  return value;
};

export const listAssetsController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    const filters: assetService.ListAssetsFilters = {};

    if (req.query.facilityId !== undefined) {
      filters.facilityId = validateUuid(req.query.facilityId, 'facilityId');
    }

    if (req.query.status !== undefined) {
      filters.status = validateAssetStatus(req.query.status);
    }

    const assets = await assetService.listAssets(req.user.organizationId, filters);
    res.status(200).json({
      success: true,
      data: assets,
    });
  } catch (err) {
    next(err);
  }
};

export const getAssetByIdController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    const id = validateUuid(req.params.id, 'asset id');
    const asset = await assetService.getAssetById(req.user.organizationId, id);

    res.status(200).json({
      success: true,
      data: asset,
    });
  } catch (err) {
    next(err);
  }
};

export const createAssetController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    const {
      facilityId,
      name,
      type,
      serialNumber,
      status,
      maxTemperature,
      maxVibration,
    } = req.body as Record<string, unknown>;

    const validatedInput: assetService.CreateAssetInput = {
      facilityId: validateUuid(facilityId, 'facilityId'),
      name: validateNonEmptyString(name, 'name'),
      type: validateNonEmptyString(type, 'type'),
      serialNumber: validateNonEmptyString(serialNumber, 'serialNumber'),
    };

    if (status !== undefined) {
      validatedInput.status = validateAssetStatus(status);
    }

    if (maxTemperature !== undefined) {
      validatedInput.maxTemperature = validateFiniteNumber(
        maxTemperature,
        'maxTemperature',
      );
    }

    if (maxVibration !== undefined) {
      validatedInput.maxVibration = validateFiniteNumber(
        maxVibration,
        'maxVibration',
      );
    }

    const asset = await assetService.createAsset(
      req.user.organizationId,
      validatedInput,
    );

    res.status(201).json({
      success: true,
      data: asset,
    });
  } catch (err) {
    next(err);
  }
};

export const updateAssetController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    const id = validateUuid(req.params.id, 'asset id');
    const {
      facilityId,
      name,
      type,
      serialNumber,
      status,
      maxTemperature,
      maxVibration,
    } = req.body as Record<string, unknown>;

    if (
      facilityId === undefined &&
      name === undefined &&
      type === undefined &&
      serialNumber === undefined &&
      status === undefined &&
      maxTemperature === undefined &&
      maxVibration === undefined
    ) {
      throw new AppError('At least one updatable field must be provided', 400);
    }

    const updateData: assetService.UpdateAssetInput = {};

    if (facilityId !== undefined) {
      updateData.facilityId = validateUuid(facilityId, 'facilityId');
    }

    if (name !== undefined) {
      updateData.name = validateNonEmptyString(name, 'name');
    }

    if (type !== undefined) {
      updateData.type = validateNonEmptyString(type, 'type');
    }

    if (serialNumber !== undefined) {
      updateData.serialNumber = validateNonEmptyString(serialNumber, 'serialNumber');
    }

    if (status !== undefined) {
      updateData.status = validateAssetStatus(status);
    }

    if (maxTemperature !== undefined) {
      updateData.maxTemperature =
        maxTemperature === null
          ? null
          : validateFiniteNumber(maxTemperature, 'maxTemperature');
    }

    if (maxVibration !== undefined) {
      updateData.maxVibration =
        maxVibration === null
          ? null
          : validateFiniteNumber(maxVibration, 'maxVibration');
    }

    const asset = await assetService.updateAsset(
      req.user.organizationId,
      id,
      updateData,
    );

    res.status(200).json({
      success: true,
      data: asset,
    });
  } catch (err) {
    next(err);
  }
};

export const deleteAssetController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    const id = validateUuid(req.params.id, 'asset id');
    await assetService.deleteAsset(req.user.organizationId, id);

    res.status(200).json({
      success: true,
      message: 'Asset deleted successfully',
    });
  } catch (err) {
    next(err);
  }
};


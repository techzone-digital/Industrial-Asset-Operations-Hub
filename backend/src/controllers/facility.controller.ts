import { NextFunction, Request, Response } from 'express';
import * as facilityService from '../services/facility.service';
import { AppError } from '../utils/AppError';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const validateUuid = (value: unknown, fieldName: string): string => {
  if (typeof value !== 'string' || !UUID_REGEX.test(value)) {
    throw new AppError(`Invalid ${fieldName}`, 400);
  }
  return value;
};

export const listFacilitiesController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    const facilities = await facilityService.listFacilities(req.user.organizationId);
    res.status(200).json({
      success: true,
      data: facilities,
    });
  } catch (err) {
    next(err);
  }
};

export const getFacilityByIdController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    const id = validateUuid(req.params.id, 'facility id');
    const facility = await facilityService.getFacilityById(
      req.user.organizationId,
      id,
    );

    res.status(200).json({
      success: true,
      data: facility,
    });
  } catch (err) {
    next(err);
  }
};

export const createFacilityController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    const { name, location } = req.body as { name?: unknown; location?: unknown };

    if (typeof name !== 'string' || name.trim().length === 0) {
      throw new AppError('Facility name is required and must be a non-empty string', 400);
    }

    if (location !== undefined && typeof location !== 'string') {
      throw new AppError('Facility location must be a string', 400);
    }

    const facility = await facilityService.createFacility(req.user.organizationId, {
      name: name.trim(),
      location: location !== undefined ? location.trim() : undefined,
    });

    res.status(201).json({
      success: true,
      data: facility,
    });
  } catch (err) {
    next(err);
  }
};

export const updateFacilityController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    const id = validateUuid(req.params.id, 'facility id');
    const { name, location } = req.body as { name?: unknown; location?: unknown };

    if (name === undefined && location === undefined) {
      throw new AppError('At least one field (name or location) must be provided', 400);
    }

    const updateData: facilityService.UpdateFacilityInput = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length === 0) {
        throw new AppError('Facility name must be a non-empty string', 400);
      }
      updateData.name = name.trim();
    }

    if (location !== undefined) {
      if (location !== null && typeof location !== 'string') {
        throw new AppError('Facility location must be a string or null', 400);
      }
      updateData.location = location === null ? null : location.trim();
    }

    const facility = await facilityService.updateFacility(
      req.user.organizationId,
      id,
      updateData,
    );

    res.status(200).json({
      success: true,
      data: facility,
    });
  } catch (err) {
    next(err);
  }
};

export const deleteFacilityController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    if (!req.user) {
      throw new AppError('Authentication required', 401);
    }

    const id = validateUuid(req.params.id, 'facility id');
    await facilityService.deleteFacility(req.user.organizationId, id);

    res.status(200).json({
      success: true,
      message: 'Facility deleted successfully',
    });
  } catch (err) {
    next(err);
  }
};


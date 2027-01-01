import { Facility } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/AppError';

export interface CreateFacilityInput {
  name: string;
  location?: string;
}

export interface UpdateFacilityInput {
  name?: string;
  location?: string | null;
}

export const listFacilities = async (organizationId: string): Promise<Facility[]> => {
  return prisma.facility.findMany({
    where: { organizationId },
    orderBy: { createdAt: 'desc' },
  });
};

export const getFacilityById = async (
  organizationId: string,
  id: string,
): Promise<Facility> => {
  const facility = await prisma.facility.findFirst({
    where: { id, organizationId },
  });

  if (!facility) {
    throw new AppError('Facility not found', 404);
  }

  return facility;
};

export const createFacility = async (
  organizationId: string,
  input: CreateFacilityInput,
): Promise<Facility> => {
  return prisma.facility.create({
    data: {
      organizationId,
      name: input.name,
      location: input.location,
    },
  });
};

export const updateFacility = async (
  organizationId: string,
  id: string,
  input: UpdateFacilityInput,
): Promise<Facility> => {
  const existing = await prisma.facility.findFirst({
    where: { id, organizationId },
  });

  if (!existing) {
    throw new AppError('Facility not found', 404);
  }

  return prisma.facility.update({
    where: {
      organizationId_id: {
        organizationId,
        id,
      },
    },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.location !== undefined ? { location: input.location } : {}),
    },
  });
};

export const deleteFacility = async (
  organizationId: string,
  id: string,
): Promise<void> => {
  const existing = await prisma.facility.findFirst({
    where: { id, organizationId },
  });

  if (!existing) {
    throw new AppError('Facility not found', 404);
  }

  const assetCount = await prisma.asset.count({
    where: {
      organizationId,
      facilityId: id,
    },
  });

  if (assetCount > 0) {
    throw new AppError('Cannot delete facility with existing assets', 409);
  }

  await prisma.facility.delete({
    where: {
      organizationId_id: {
        organizationId,
        id,
      },
    },
  });
};


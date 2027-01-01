import { AssetStatus, PrismaClient, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const DEMO_PASSWORD = 'Demo@123';

interface SeedAssetInput {
  name: string;
  type: string;
  serialNumber: string;
  status: AssetStatus;
  maxTemperature: number;
  maxVibration: number;
}

interface SeedOrgInput {
  name: string;
  slug: string;
  adminEmail: string;
  adminName: string;
  operatorEmail: string;
  operatorName: string;
  facilityName: string;
  facilityLocation: string;
  assets: SeedAssetInput[];
}

const SEED_ORGS: SeedOrgInput[] = [
  {
    name: 'Organization A',
    slug: 'org-a',
    adminEmail: 'admin@org-a.com',
    adminName: 'Org A Admin',
    operatorEmail: 'operator@org-a.com',
    operatorName: 'Org A Operator',
    facilityName: 'Plant Alpha',
    facilityLocation: 'Houston, TX',
    assets: [
      {
        name: 'Primary Centrifugal Pump',
        type: 'Centrifugal Pump',
        serialNumber: 'ORGA-PUMP-001',
        status: AssetStatus.OPERATIONAL,
        maxTemperature: 85.0,
        maxVibration: 4.5,
      },
      {
        name: 'High-Pressure Compressor',
        type: 'Rotary Compressor',
        serialNumber: 'ORGA-COMP-002',
        status: AssetStatus.OPERATIONAL,
        maxTemperature: 95.0,
        maxVibration: 5.0,
      },
    ],
  },
  {
    name: 'Organization B',
    slug: 'org-b',
    adminEmail: 'admin@org-b.com',
    adminName: 'Org B Admin',
    operatorEmail: 'operator@org-b.com',
    operatorName: 'Org B Operator',
    facilityName: 'Plant Beta',
    facilityLocation: 'Detroit, MI',
    assets: [
      {
        name: 'Hydraulic Press Unit',
        type: 'Hydraulic Press',
        serialNumber: 'ORGB-PRESS-001',
        status: AssetStatus.OPERATIONAL,
        maxTemperature: 80.0,
        maxVibration: 3.8,
      },
      {
        name: 'Industrial Cooling Chiller',
        type: 'Chiller Unit',
        serialNumber: 'ORGB-CHILL-002',
        status: AssetStatus.OPERATIONAL,
        maxTemperature: 70.0,
        maxVibration: 3.2,
      },
    ],
  },
];

async function findOrCreateFacility(
  organizationId: string,
  name: string,
  location: string,
) {
  const existing = await prisma.facility.findFirst({
    where: { organizationId, name },
  });

  if (existing) {
    return existing;
  }

  return prisma.facility.create({
    data: {
      organizationId,
      name,
      location,
    },
  });
}

async function main() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  for (const orgData of SEED_ORGS) {
    const org = await prisma.organization.upsert({
      where: { slug: orgData.slug },
      update: { name: orgData.name },
      create: {
        name: orgData.name,
        slug: orgData.slug,
      },
    });

    await prisma.user.upsert({
      where: { email: orgData.adminEmail },
      update: {
        name: orgData.adminName,
        role: UserRole.ADMIN,
        organizationId: org.id,
      },
      create: {
        organizationId: org.id,
        email: orgData.adminEmail,
        passwordHash,
        name: orgData.adminName,
        role: UserRole.ADMIN,
      },
    });

    await prisma.user.upsert({
      where: { email: orgData.operatorEmail },
      update: {
        name: orgData.operatorName,
        role: UserRole.OPERATOR,
        organizationId: org.id,
      },
      create: {
        organizationId: org.id,
        email: orgData.operatorEmail,
        passwordHash,
        name: orgData.operatorName,
        role: UserRole.OPERATOR,
      },
    });

    const facility = await findOrCreateFacility(
      org.id,
      orgData.facilityName,
      orgData.facilityLocation,
    );

    for (const assetData of orgData.assets) {
      await prisma.asset.upsert({
        where: {
          organizationId_serialNumber: {
            organizationId: org.id,
            serialNumber: assetData.serialNumber,
          },
        },
        update: {
          name: assetData.name,
          type: assetData.type,
          facilityId: facility.id,
          status: assetData.status,
          maxTemperature: assetData.maxTemperature,
          maxVibration: assetData.maxVibration,
        },
        create: {
          organizationId: org.id,
          facilityId: facility.id,
          name: assetData.name,
          type: assetData.type,
          serialNumber: assetData.serialNumber,
          status: assetData.status,
          maxTemperature: assetData.maxTemperature,
          maxVibration: assetData.maxVibration,
        },
      });
    }
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });


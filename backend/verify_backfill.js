const { prisma } = require('./dist/config/prisma');

const EXPECTED_TOTAL = 2692;
const EXPECTED_PER_ASSET = 673;
const EXPECTED_STEP_MS = 15 * 60 * 1000;
const EXPECTED_RANGE_MS = 7 * 24 * 60 * 60 * 1000;

(async () => {
  const results = [];
  const assert = (name, cond, detail) => {
    results.push({ name, pass: !!cond, detail });
    if (!cond) console.error('FAIL:', name, detail);
    else console.log('PASS:', name, detail ?? '');
  };

  try {
    const assets = await prisma.asset.findMany({
      include: { organization: { select: { id: true, slug: true } } },
      orderBy: { serialNumber: 'asc' },
    });

    const records = await prisma.telemetry.findMany({
      where: {
        idempotencyKey: { startsWith: 'backfill-' },
      },
      orderBy: { recordedAt: 'asc' },
      select: {
        id: true,
        organizationId: true,
        assetId: true,
        idempotencyKey: true,
        recordedAt: true,
      },
    });

    // 1. Total backfill records: expected 2,692
    assert(
      '1. Total backfill records === 2692',
      records.length === EXPECTED_TOTAL,
      `(actual: ${records.length})`,
    );

    // 7. No duplicate idempotency keys exist
    const keys = records.map((r) => r.idempotencyKey);
    const uniqueKeys = new Set(keys);
    assert(
      '7. No duplicate idempotency keys',
      uniqueKeys.size === records.length,
      `(unique: ${uniqueKeys.size} / total: ${records.length})`,
    );

    const byAsset = new Map();
    for (const r of records) {
      if (!byAsset.has(r.assetId)) byAsset.set(r.assetId, []);
      byAsset.get(r.assetId).push(r);
    }

    // 2, 3, 4, 5, 6, 8 per asset
    for (const asset of assets) {
      const assetRecords = byAsset.get(asset.id) || [];
      const prefix = `[${asset.organization.slug} | ${asset.name}]`;

      assert(
        `2. ${prefix} has 673 backfill records`,
        assetRecords.length === EXPECTED_PER_ASSET,
        `(actual: ${assetRecords.length})`,
      );

      const allMatchOrgAndAsset = assetRecords.every(
        (r) => r.organizationId === asset.organizationId && r.assetId === asset.id,
      );
      assert(
        `3 & 8. ${prefix} records belong only to its org and asset`,
        allMatchOrgAndAsset,
      );

      const distinctTimestamps = new Set(
        assetRecords.map((r) => r.recordedAt.getTime()),
      );
      assert(
        `4. ${prefix} has 673 distinct recordedAt timestamps`,
        distinctTimestamps.size === EXPECTED_PER_ASSET,
        `(distinct: ${distinctTimestamps.size})`,
      );

      let spacingOk = assetRecords.length === EXPECTED_PER_ASSET;
      for (let i = 1; i < assetRecords.length; i++) {
        const diff =
          assetRecords[i].recordedAt.getTime() -
          assetRecords[i - 1].recordedAt.getTime();
        if (diff !== EXPECTED_STEP_MS) {
          spacingOk = false;
          break;
        }
      }
      assert(
        `5. ${prefix} consecutive timestamps are 15 minutes apart`,
        spacingOk,
      );

      if (assetRecords.length >= 2) {
        const first = assetRecords[0].recordedAt;
        const last = assetRecords[assetRecords.length - 1].recordedAt;
        const spanMs = last.getTime() - first.getTime();
        assert(
          `6. ${prefix} covers 7 days`,
          spanMs === EXPECTED_RANGE_MS,
          `(${first.toISOString()} -> ${last.toISOString()})`,
        );
      } else {
        assert(`6. ${prefix} covers 7 days`, false, '(insufficient records)');
      }
    }

    const failed = results.filter((r) => !r.pass).length;
    console.log(
      `\nSUMMARY: TOTAL=${results.length}, PASSED=${results.length - failed}, FAILED=${failed}`,
    );
    if (failed > 0) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
})();


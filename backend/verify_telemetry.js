const http = require('http');
const app = require('./dist/app').default;
const { prisma } = require('./dist/config/prisma');

function request(server, method, path, token, body) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const data = body !== undefined ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers: {
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
          ...(data !== null
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(data),
              }
            : {}),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(raw) });
          } catch {
            resolve({ status: res.statusCode, body: raw });
          }
        });
      },
    );
    req.on('error', reject);
    if (data !== null) req.write(data);
    req.end();
  });
}

(async () => {
  const server = app.listen(0);
  const runPrefix = 'verify-telemetry-' + Date.now() + '-';

  try {
    const login = async (email) => {
      const r = await request(server, 'POST', '/api/auth/login', null, {
        email,
        password: 'Demo@123',
      });
      if (r.status !== 200 || !r.body?.success || !r.body?.data?.token) {
        throw new Error('Login failed for ' + email);
      }
      return r.body.data.token;
    };

    const results = [];
    const assert = (name, cond, detail) => {
      results.push({ name, pass: !!cond, detail });
      if (!cond) console.error('FAIL:', name, detail);
      else console.log('PASS:', name);
    };

    // 1 & 2. Org A Admin & Org B Admin login
    const orgAAdmin = await login('admin@org-a.com');
    assert('1. Org A Admin login', typeof orgAAdmin === 'string', 'ok');

    const orgBAdmin = await login('admin@org-b.com');
    assert('2. Org B Admin login', typeof orgBAdmin === 'string', 'ok');

    // Fetch seeded Org A asset (read-only)
    const orgAAssetsRes = await request(server, 'GET', '/api/assets', orgAAdmin);
    if (orgAAssetsRes.status !== 200 || !orgAAssetsRes.body?.data?.length) {
      throw new Error('No seeded Org A assets found');
    }
    const orgAAssetId = orgAAssetsRes.body.data[0].id;

    // 16. Unauthenticated requests -> 401
    const unauthPost = await request(server, 'POST', '/api/telemetry', null, {
      assetId: orgAAssetId,
      temperature: 50,
      vibration: 1.5,
    });
    const unauthRecent = await request(server, 'GET', '/api/telemetry/recent', null);
    const unauthHist = await request(server, 'GET', '/api/telemetry/history', null);
    assert(
      '16. Unauthenticated requests -> 401',
      unauthPost.status === 401 &&
        unauthRecent.status === 401 &&
        unauthHist.status === 401,
      { post: unauthPost.status, recent: unauthRecent.status, hist: unauthHist.status },
    );

    // 3. Org A POST valid telemetry for own asset -> 201
    const key1 = runPrefix + '1';
    const t1Time = new Date(Date.now() - 60000).toISOString();
    const postValid = await request(server, 'POST', '/api/telemetry', orgAAdmin, {
      assetId: orgAAssetId,
      temperature: 72.5,
      vibration: 2.1,
      pressure: 101.3,
      recordedAt: t1Time,
      idempotencyKey: key1,
    });
    assert(
      '3. Org A POST valid telemetry -> 201',
      postValid.status === 201 &&
        postValid.body?.success === true &&
        postValid.body?.data?.assetId === orgAAssetId,
      postValid.status,
    );

    // 15. BigInt telemetry ID returned as string
    assert(
      '15. BigInt telemetry ID returned as string',
      typeof postValid.body?.data?.id === 'string' &&
        /^\d+$/.test(postValid.body.data.id),
      typeof postValid.body?.data?.id,
    );

    // 4. Org B cannot POST telemetry for Org A asset -> 404
    const crossPost = await request(server, 'POST', '/api/telemetry', orgBAdmin, {
      assetId: orgAAssetId,
      temperature: 60,
      vibration: 1.0,
      idempotencyKey: runPrefix + 'cross',
    });
    assert(
      '4. Org B POST telemetry for Org A asset -> 404',
      crossPost.status === 404,
      crossPost.status,
    );

    // 5. Missing assetId -> 400
    const missingAsset = await request(server, 'POST', '/api/telemetry', orgAAdmin, {
      temperature: 60,
      vibration: 1.0,
    });
    assert('5. Missing assetId -> 400', missingAsset.status === 400, missingAsset.status);

    // 6. Invalid UUID -> 400
    const badUuid = await request(server, 'POST', '/api/telemetry', orgAAdmin, {
      assetId: 'not-a-uuid',
      temperature: 60,
      vibration: 1.0,
    });
    assert('6. Invalid UUID -> 400', badUuid.status === 400, badUuid.status);

    // 7. Numeric strings, NaN/Infinity-equivalent (null/string) rejected -> 400
    const numString = await request(server, 'POST', '/api/telemetry', orgAAdmin, {
      assetId: orgAAssetId,
      temperature: '72.5',
      vibration: 1.0,
    });
    const nanEquiv = await request(server, 'POST', '/api/telemetry', orgAAdmin, {
      assetId: orgAAdmin ? orgAAssetId : '',
      temperature: null,
      vibration: 1.0,
    });
    const infEquiv = await request(server, 'POST', '/api/telemetry', orgAAdmin, {
      assetId: orgAAssetId,
      temperature: 60,
      vibration: 'Infinity',
    });
    assert(
      '7. Numeric strings / invalid numbers rejected -> 400',
      numString.status === 400 && nanEquiv.status === 400 && infEquiv.status === 400,
      { numString: numString.status, nanEquiv: nanEquiv.status, infEquiv: infEquiv.status },
    );

    // 8. Invalid recordedAt -> 400
    const badDate = await request(server, 'POST', '/api/telemetry', orgAAdmin, {
      assetId: orgAAssetId,
      temperature: 60,
      vibration: 1.0,
      recordedAt: 'not-a-date',
    });
    assert('8. Invalid recordedAt -> 400', badDate.status === 400, badDate.status);

    // 9. Empty idempotencyKey -> 400
    const emptyKey = await request(server, 'POST', '/api/telemetry', orgAAdmin, {
      assetId: orgAAssetId,
      temperature: 60,
      vibration: 1.0,
      idempotencyKey: '   ',
    });
    assert('9. Empty idempotencyKey -> 400', emptyKey.status === 400, emptyKey.status);

    // 14. Duplicate idempotencyKey returns existing record without creating duplicate
    const dupPost = await request(server, 'POST', '/api/telemetry', orgAAdmin, {
      assetId: orgAAssetId,
      temperature: 99.9,
      vibration: 9.9,
      recordedAt: t1Time,
      idempotencyKey: key1,
    });
    assert(
      '14. Duplicate idempotencyKey returns existing record',
      dupPost.status === 201 &&
        dupPost.body?.data?.id === postValid.body?.data?.id &&
        dupPost.body?.data?.temperature === 72.5,
      { status: dupPost.status, id: dupPost.body?.data?.id },
    );

    // 10. Recent telemetry returns only authenticated org's records
    const recentOrgB = await request(server, 'GET', '/api/telemetry/recent', orgBAdmin);
    const leakedToB = (recentOrgB.body?.data || []).some(
      (r) => r.id === postValid.body?.data?.id,
    );
    assert(
      '10. Recent telemetry isolated by organization',
      recentOrgB.status === 200 && !leakedToB,
      recentOrgB.status,
    );

    // 11. Recent limit defaults to 50 and rejects 0, negative, decimal, >100
    const recentDefault = await request(
      server,
      'GET',
      '/api/telemetry/recent?assetId=' + orgAAssetId,
      orgAAdmin,
    );
    const lim0 = await request(server, 'GET', '/api/telemetry/recent?limit=0', orgAAdmin);
    const limNeg = await request(server, 'GET', '/api/telemetry/recent?limit=-1', orgAAdmin);
    const limDec = await request(server, 'GET', '/api/telemetry/recent?limit=1.5', orgAAdmin);
    const lim101 = await request(server, 'GET', '/api/telemetry/recent?limit=101', orgAAdmin);
    assert(
      '11. Recent limit validation (default <=50, reject 0/-1/1.5/101)',
      recentDefault.status === 200 &&
        recentDefault.body.data.length <= 50 &&
        lim0.status === 400 &&
        limNeg.status === 400 &&
        limDec.status === 400 &&
        lim101.status === 400,
      {
        def: recentDefault.status,
        lim0: lim0.status,
        limNeg: limNeg.status,
        limDec: limDec.status,
        lim101: lim101.status,
      },
    );

    // 12. Historical telemetry returns records within requested date range
    const fromIso = new Date(Date.now() - 120000).toISOString();
    const toIso = new Date(Date.now() + 60000).toISOString();
    const histRes = await request(
      server,
      'GET',
      `/api/telemetry/history?assetId=${orgAAssetId}&from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`,
      orgAAdmin,
    );
    const foundInHist = (histRes.body?.data || []).some(
      (r) => r.id === postValid.body?.data?.id,
    );
    assert(
      '12. Historical telemetry returns records in range',
      histRes.status === 200 && foundInHist,
      histRes.status,
    );

    // 13. Invalid history dates and from > to -> 400
    const badHistDate = await request(
      server,
      'GET',
      '/api/telemetry/history?from=invalid-date',
      orgAAdmin,
    );
    const invertedHist = await request(
      server,
      'GET',
      `/api/telemetry/history?from=${encodeURIComponent(toIso)}&to=${encodeURIComponent(fromIso)}`,
      orgAAdmin,
    );
    assert(
      '13. Invalid history dates and from > to -> 400',
      badHistDate.status === 400 && invertedHist.status === 400,
      { badHistDate: badHistDate.status, invertedHist: invertedHist.status },
    );

    const failed = results.filter((r) => !r.pass).length;
    console.log('TOTAL:', results.length, 'PASSED:', results.length - failed, 'FAILED:', failed);
    if (failed > 0) process.exitCode = 1;
  } finally {
    await prisma.telemetry
      .deleteMany({
        where: {
          idempotencyKey: { startsWith: runPrefix },
        },
      })
      .catch(() => {});
    await prisma.$disconnect().catch(() => {});
    server.close();
  }
})();


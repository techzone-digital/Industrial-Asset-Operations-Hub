const http = require('http');
const app = require('./dist/app').default;

function request(server, method, path, token, body) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const data = body ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers: {
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
          ...(data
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
    if (data) req.write(data);
    req.end();
  });
}

(async () => {
  const server = app.listen(0);
  let orgAAdmin = null;
  let testFacId = null;
  let testAssetId = null;

  try {
    const login = async (email) => {
      const r = await request(server, 'POST', '/api/auth/login', null, {
        email,
        password: 'Demo@123',
      });
      if (r.status !== 200 || !r.body?.success || !r.body?.data?.token) {
        throw new Error('Login failed for ' + email + ': ' + JSON.stringify(r));
      }
      return r.body.data.token;
    };

    orgAAdmin = await login('admin@org-a.com');
    const orgAOp = await login('operator@org-a.com');
    const orgBAdmin = await login('admin@org-b.com');

    const results = [];
    const assert = (name, cond, detail) => {
      results.push({ name, pass: !!cond, detail });
      if (!cond) console.error('FAIL:', name, detail);
      else console.log('PASS:', name);
    };

    // 1. Operator read access
    const opFacList = await request(server, 'GET', '/api/facilities', orgAOp);
    assert(
      'Operator GET /api/facilities',
      opFacList.status === 200 &&
        opFacList.body?.success === true &&
        Array.isArray(opFacList.body?.data),
      opFacList.status,
    );
    const opAssetList = await request(server, 'GET', '/api/assets', orgAOp);
    assert(
      'Operator GET /api/assets',
      opAssetList.status === 200 &&
        opAssetList.body?.success === true &&
        Array.isArray(opAssetList.body?.data),
      opAssetList.status,
    );

    // 2. Operator write access -> 403
    const opCreateFac = await request(server, 'POST', '/api/facilities', orgAOp, {
      name: 'Blocked',
    });
    assert(
      'Operator POST /api/facilities -> 403',
      opCreateFac.status === 403 &&
        opCreateFac.body?.success === false &&
        opCreateFac.body?.statusCode === 403,
      opCreateFac.status,
    );
    const opCreateAsset = await request(server, 'POST', '/api/assets', orgAOp, {
      facilityId: opFacList.body.data[0].id,
      name: 'X',
      type: 'T',
      serialNumber: 'SN-X',
    });
    assert(
      'Operator POST /api/assets -> 403',
      opCreateAsset.status === 403 &&
        opCreateAsset.body?.success === false &&
        opCreateAsset.body?.statusCode === 403,
      opCreateAsset.status,
    );

    // 3. Admin CRUD Facilities
    const cFac = await request(server, 'POST', '/api/facilities', orgAAdmin, {
      name: 'Test Facility',
      location: 'Zone 9',
    });
    assert(
      'Admin POST /api/facilities -> 201',
      cFac.status === 201 &&
        cFac.body?.success === true &&
        cFac.body?.data?.name === 'Test Facility',
      cFac.status,
    );
    testFacId = cFac.body?.data?.id ?? null;

    const gFac = await request(
      server,
      'GET',
      '/api/facilities/' + testFacId,
      orgAAdmin,
    );
    assert(
      'Admin GET /api/facilities/:id -> 200',
      gFac.status === 200 &&
        gFac.body?.success === true &&
        gFac.body?.data?.id === testFacId,
      gFac.status,
    );

    const uFac = await request(
      server,
      'PATCH',
      '/api/facilities/' + testFacId,
      orgAAdmin,
      { name: 'Test Facility Updated' },
    );
    assert(
      'Admin PATCH /api/facilities/:id -> 200',
      uFac.status === 200 &&
        uFac.body?.success === true &&
        uFac.body?.data?.name === 'Test Facility Updated',
      uFac.status,
    );

    // 4. Org B cannot read, update, delete Org A facility -> 404
    const bReadFac = await request(
      server,
      'GET',
      '/api/facilities/' + testFacId,
      orgBAdmin,
    );
    assert(
      'Org B GET Org A facility -> 404',
      bReadFac.status === 404 &&
        bReadFac.body?.success === false &&
        bReadFac.body?.statusCode === 404,
      bReadFac.status,
    );
    const bUpdFac = await request(
      server,
      'PATCH',
      '/api/facilities/' + testFacId,
      orgBAdmin,
      { name: 'Hack' },
    );
    assert(
      'Org B PATCH Org A facility -> 404',
      bUpdFac.status === 404 &&
        bUpdFac.body?.success === false &&
        bUpdFac.body?.statusCode === 404,
      bUpdFac.status,
    );
    const bDelFac = await request(
      server,
      'DELETE',
      '/api/facilities/' + testFacId,
      orgBAdmin,
    );
    assert(
      'Org B DELETE Org A facility -> 404',
      bDelFac.status === 404 &&
        bDelFac.body?.success === false &&
        bDelFac.body?.statusCode === 404,
      bDelFac.status,
    );

    // 5. Admin CRUD Assets
    const sn = 'TEST-SN-' + Date.now();
    const cAsset = await request(server, 'POST', '/api/assets', orgAAdmin, {
      facilityId: testFacId,
      name: 'Test Pump',
      type: 'Pump',
      serialNumber: sn,
      status: 'OPERATIONAL',
      maxTemperature: 85.5,
      maxVibration: 4.2,
    });
    assert(
      'Admin POST /api/assets -> 201',
      cAsset.status === 201 &&
        cAsset.body?.success === true &&
        cAsset.body?.data?.serialNumber === sn,
      cAsset.status,
    );
    testAssetId = cAsset.body?.data?.id ?? null;

    // 6. Duplicate serial number -> 409
    const dupAsset = await request(server, 'POST', '/api/assets', orgAAdmin, {
      facilityId: testFacId,
      name: 'Dup Pump',
      type: 'Pump',
      serialNumber: sn,
    });
    assert(
      'Duplicate serialNumber -> 409',
      dupAsset.status === 409 &&
        dupAsset.body?.success === false &&
        dupAsset.body?.statusCode === 409,
      dupAsset.status,
    );

    // 7. Cross-tenant facility assignment -> 404
    const bFacList = await request(server, 'GET', '/api/facilities', orgBAdmin);
    const bFacId = bFacList.body.data[0].id;
    const crossFacAsset = await request(server, 'POST', '/api/assets', orgAAdmin, {
      facilityId: bFacId,
      name: 'Cross',
      type: 'Pump',
      serialNumber: sn + '-2',
    });
    assert(
      'Cross-tenant facility assignment -> 404',
      crossFacAsset.status === 404 &&
        crossFacAsset.body?.success === false &&
        crossFacAsset.body?.statusCode === 404,
      crossFacAsset.status,
    );

    // 8. Org B cannot read, update, delete Org A asset -> 404
    const bReadAsset = await request(
      server,
      'GET',
      '/api/assets/' + testAssetId,
      orgBAdmin,
    );
    assert(
      'Org B GET Org A asset -> 404',
      bReadAsset.status === 404 &&
        bReadAsset.body?.success === false &&
        bReadAsset.body?.statusCode === 404,
      bReadAsset.status,
    );
    const bUpdAsset = await request(
      server,
      'PATCH',
      '/api/assets/' + testAssetId,
      orgBAdmin,
      { name: 'Hack' },
    );
    assert(
      'Org B PATCH Org A asset -> 404',
      bUpdAsset.status === 404 &&
        bUpdAsset.body?.success === false &&
        bUpdAsset.body?.statusCode === 404,
      bUpdAsset.status,
    );
    const bDelAsset = await request(
      server,
      'DELETE',
      '/api/assets/' + testAssetId,
      orgBAdmin,
    );
    assert(
      'Org B DELETE Org A asset -> 404',
      bDelAsset.status === 404 &&
        bDelAsset.body?.success === false &&
        bDelAsset.body?.statusCode === 404,
      bDelAsset.status,
    );

    // 9. Delete facility with existing asset -> 409
    const delFacWithAsset = await request(
      server,
      'DELETE',
      '/api/facilities/' + testFacId,
      orgAAdmin,
    );
    assert(
      'DELETE facility with assets -> 409',
      delFacWithAsset.status === 409 &&
        delFacWithAsset.body?.success === false &&
        delFacWithAsset.body?.statusCode === 409,
      delFacWithAsset.status,
    );

    // 10. Update & Delete test asset, then delete test facility
    const uAsset = await request(
      server,
      'PATCH',
      '/api/assets/' + testAssetId,
      orgAAdmin,
      { status: 'MAINTENANCE' },
    );
    assert(
      'Admin PATCH /api/assets/:id -> 200',
      uAsset.status === 200 &&
        uAsset.body?.success === true &&
        uAsset.body?.data?.status === 'MAINTENANCE',
      uAsset.status,
    );

    const dAsset = await request(
      server,
      'DELETE',
      '/api/assets/' + testAssetId,
      orgAAdmin,
    );
    assert(
      'Admin DELETE /api/assets/:id -> 200',
      dAsset.status === 200 &&
        dAsset.body?.success === true &&
        dAsset.body?.message === 'Asset deleted successfully',
      dAsset.status,
    );
    if (dAsset.status === 200) testAssetId = null;

    const dFac = await request(
      server,
      'DELETE',
      '/api/facilities/' + testFacId,
      orgAAdmin,
    );
    assert(
      'Admin DELETE /api/facilities/:id -> 200',
      dFac.status === 200 &&
        dFac.body?.success === true &&
        dFac.body?.message === 'Facility deleted successfully',
      dFac.status,
    );
    if (dFac.status === 200) testFacId = null;

    const failed = results.filter((r) => !r.pass).length;
    console.log(
      'TOTAL:',
      results.length,
      'PASSED:',
      results.length - failed,
      'FAILED:',
      failed,
    );
    if (failed > 0) process.exitCode = 1;
  } finally {
    if (orgAAdmin && testAssetId) {
      await request(server, 'DELETE', '/api/assets/' + testAssetId, orgAAdmin).catch(
        () => {},
      );
    }
    if (orgAAdmin && testFacId) {
      await request(server, 'DELETE', '/api/facilities/' + testFacId, orgAAdmin).catch(
        () => {},
      );
    }
    server.close();
  }
})();


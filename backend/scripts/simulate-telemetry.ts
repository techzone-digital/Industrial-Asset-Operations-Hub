import 'dotenv/config';

interface AssetRecord {
  id: string;
  name: string;
  type: string;
  maxTemperature: number | null;
  maxVibration: number | null;
}

interface OrgSession {
  label: string;
  email: string;
  password: string;
  token: string;
  assets: AssetRecord[];
}

interface TelemetryPayload {
  assetId: string;
  temperature: number;
  vibration: number;
  pressure: number;
  recordedAt: string;
  idempotencyKey: string;
}

const API_URL = (process.env.SIMULATOR_API_URL || 'http://localhost:5000/api').replace(
  /\/+$/,
  '',
);

const parsePositiveInt = (raw: string | undefined, fallback: number, name: string): number => {
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return parsed;
};

const INTERVAL_MS = parsePositiveInt(
  process.env.SIMULATOR_INTERVAL_MS,
  5000,
  'SIMULATOR_INTERVAL_MS',
);
const MAX_TICKS =
  process.env.SIMULATOR_MAX_TICKS !== undefined
    ? parsePositiveInt(process.env.SIMULATOR_MAX_TICKS, 0, 'SIMULATOR_MAX_TICKS')
    : null;

const BACKFILL_DAYS = 7;
const BACKFILL_STEP_MINUTES = 15;

const round2 = (n: number): number => Math.round(n * 100) / 100;

const randomBetween = (min: number, max: number): number =>
  round2(min + Math.random() * (max - min));

async function requestJson<T>(
  method: string,
  path: string,
  token?: string,
  body?: unknown,
): Promise<{ status: number; data: T | null }> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data: T | null = null;
  try {
    data = (await res.json()) as T;
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

async function loginOrg(email: string, password: string): Promise<string> {
  const res = await requestJson<{ success: boolean; data?: { token?: string } }>(
    'POST',
    '/auth/login',
    undefined,
    { email, password },
  );

  if (res.status !== 200 || !res.data?.success || !res.data.data?.token) {
    throw new Error(`Authentication failed for ${email} (HTTP ${res.status})`);
  }

  return res.data.data.token;
}

async function fetchOrgAssets(token: string, label: string): Promise<AssetRecord[]> {
  const res = await requestJson<{ success: boolean; data?: AssetRecord[] }>(
    'GET',
    '/assets',
    token,
  );

  if (res.status !== 200 || !res.data?.success || !Array.isArray(res.data.data)) {
    throw new Error(`Failed to fetch assets for ${label} (HTTP ${res.status})`);
  }

  return res.data.data;
}

async function initSessions(): Promise<OrgSession[]> {
  const orgConfigs = [
    { label: 'Org A', email: 'admin@org-a.com', password: process.env.DEMO_PASSWORD || 'Demo@123' },
    { label: 'Org B', email: 'admin@org-b.com', password: process.env.DEMO_PASSWORD || 'Demo@123' },
  ];

  const sessions: OrgSession[] = [];
  for (const cfg of orgConfigs) {
    const token = await loginOrg(cfg.email, cfg.password);
    const assets = await fetchOrgAssets(token, cfg.label);
    if (assets.length === 0) {
      throw new Error(`No assets found for ${cfg.label}`);
    }
    sessions.push({ ...cfg, token, assets });
    console.log(`[init] ${cfg.label}: authenticated, discovered ${assets.length} assets`);
  }

  return sessions;
}

function buildReading(
  asset: AssetRecord,
  recordedAt: Date,
  idempotencyKey: string,
  forceSpike = false,
): TelemetryPayload {
  const isSpike = forceSpike || Math.random() < 0.15;
  const maxTemp = asset.maxTemperature ?? 85;
  const maxVib = asset.maxVibration ?? 4.5;

  const temperature = isSpike
    ? randomBetween(maxTemp + 3, maxTemp + 18)
    : randomBetween(Math.max(25, maxTemp - 25), maxTemp - 3);

  const vibration = isSpike
    ? randomBetween(maxVib + 0.5, maxVib + 2.5)
    : randomBetween(0.4, Math.max(1.0, maxVib - 0.5));

  const pressure = randomBetween(95, 130);

  return {
    assetId: asset.id,
    temperature,
    vibration,
    pressure,
    recordedAt: recordedAt.toISOString(),
    idempotencyKey,
  };
}

async function postTelemetryWithRetry(
  session: OrgSession,
  payload: TelemetryPayload,
): Promise<number> {
  let res = await requestJson('POST', '/telemetry', session.token, payload);

  if (res.status === 401) {
    session.token = await loginOrg(session.email, session.password);
    res = await requestJson('POST', '/telemetry', session.token, payload);
  }

  return res.status;
}

async function runBackfill(sessions: OrgSession[]): Promise<void> {
  const totalSteps = (BACKFILL_DAYS * 24 * 60) / BACKFILL_STEP_MINUTES;
  const stepMs = BACKFILL_STEP_MINUTES * 60 * 1000;
  const now = Math.floor(Date.now() / stepMs) * stepMs;
  const startMs = now - totalSteps * stepMs;

  let submitted = 0;
  let accepted = 0;
  let failed = 0;

  console.log(
    `[backfill] Starting ${BACKFILL_DAYS}-day backfill (${totalSteps} points per asset, ${BACKFILL_STEP_MINUTES}m interval)...`,
  );

  for (const session of sessions) {
    for (const asset of session.assets) {
      let assetCount = 0;
      for (let i = 0; i <= totalSteps; i++) {
        const ts = startMs + i * stepMs;
        const recordedAt = new Date(ts);
        const idempotencyKey = `backfill-${asset.id}-${ts}`;
        const payload = buildReading(asset, recordedAt, idempotencyKey, i % 25 === 0);

        submitted++;
        try {
          const status = await postTelemetryWithRetry(session, payload);
          if (status === 200 || status === 201) {
            accepted++;
            assetCount++;
          } else {
            failed++;
          }
        } catch {
          failed++;
        }

        if (assetCount > 0 && assetCount % 200 === 0) {
          console.log(`[backfill] ${session.label} / ${asset.name}: ${assetCount}/${totalSteps + 1}`);
        }
      }
      console.log(`[backfill] Completed ${session.label} / ${asset.name} (${assetCount} records)`);
    }
  }

  console.log(
    `[backfill] Done. Submitted: ${submitted}, Accepted: ${accepted}, Failed: ${failed}`,
  );
  if (failed > 0) {
    process.exitCode = 1;
  }
}

async function runContinuous(sessions: OrgSession[]): Promise<void> {
  let running = true;
  let tick = 0;
  let lastPayloadByAsset = new Map<string, { session: OrgSession; payload: TelemetryPayload }>();

  const shutdown = (signal: string) => {
    if (!running) return;
    running = false;
    console.log(`\n[simulator] Received ${signal}, shutting down gracefully...`);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  console.log(
    `[simulator] Starting continuous mode (interval=${INTERVAL_MS}ms${
      MAX_TICKS !== null ? `, maxTicks=${MAX_TICKS}` : ''
    })`,
  );

  while (running) {
    tick++;
    for (const session of sessions) {
      for (const asset of session.assets) {
        if (!running) break;

        const now = new Date();
        const idempotencyKey = `sim-${asset.id}-${now.getTime()}-${tick}`;
        const payload = buildReading(asset, now, idempotencyKey);

        try {
          const status = await postTelemetryWithRetry(session, payload);
          console.log(
            `[tick ${tick}] ${session.label} | ${asset.name} | T=${payload.temperature} V=${payload.vibration} P=${payload.pressure} -> HTTP ${status}`,
          );
          lastPayloadByAsset.set(asset.id, { session, payload });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.error(`[tick ${tick}] ${session.label} | ${asset.name} -> ERROR: ${msg}`);
        }
      }
    }

    // Occasionally simulate a retried/duplicate payload
    if (running && lastPayloadByAsset.size > 0 && Math.random() < 0.15) {
      const entries = Array.from(lastPayloadByAsset.values());
      const pick = entries[Math.floor(Math.random() * entries.length)];
      try {
        const status = await postTelemetryWithRetry(pick.session, pick.payload);
        console.log(
          `[retry-sim] ${pick.session.label} | ${pick.payload.assetId} | key=${pick.payload.idempotencyKey} -> HTTP ${status}`,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[retry-sim] ERROR: ${msg}`);
      }
    }

    if (MAX_TICKS !== null && tick >= MAX_TICKS) {
      console.log(`[simulator] Reached SIMULATOR_MAX_TICKS (${MAX_TICKS}), stopping.`);
      break;
    }

    if (running) {
      await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
    }
  }
}

(async () => {
  try {
    const sessions = await initSessions();
    const isBackfill =
      process.argv.includes('--backfill') ||
      process.env.npm_config_backfill === 'true';

    if (isBackfill) {
      await runBackfill(sessions);
    } else {
      await runContinuous(sessions);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[simulator] Fatal error:', msg);
    process.exitCode = 1;
  }
})();


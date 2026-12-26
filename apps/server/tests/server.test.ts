import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Miniflare } from 'miniflare';
import {
  CLOUD_KEYWORD_LANG_GROUPS,
  createDefaultConfig,
  DEFAULT_CLOUD_KEYWORDS,
  evaluateTweet,
  HIGH_FOLLOWER_PROTECT_THRESHOLD,
  isCloudKeywordLangGroup,
  type BlockReasonTag,
  type CrowdBlockSnapshot,
  type ExtractedTweet,
  type KeywordRuleItem,
} from '@keepxclean/shared';
import {
  computeReporterNetHash,
  isDuplicateColumnError,
  normalizeIpToNetworkBucket,
  splitIntoSurrogateSafeChunks,
} from '../src/index';

interface TestEnvOverrides {
  dbBinding?: 'DB' | 'EMPTY_DB' | 'PRE0004_DB' | 'NULLABLE_LANG_DB';
  noR2?: boolean;
  MIN_SNAPSHOT_BLOCK_COUNT?: string;
  MIN_SNAPSHOT_DISTINCT_ASNS?: string;
  MAX_VOTES_PER_ASN?: string;
  NETWORK_HASH_SALT?: string;
  SITE_DOMAIN?: string;
  IP_REPORT_LIMIT_PER_HOUR?: string;
  IP_BATCH_LIMIT_PER_HOUR?: string;
  D1_SNAPSHOT_CHUNK_SIZE?: string;
  cfAsn?: number;
}

interface EsbuildLike {
  build: (options: Record<string, unknown>) => Promise<{
    outputFiles: Array<{ text: string }>;
  }>;
}

const SERVER_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);

const TEST_WORKER_WRAPPER_SOURCE = `
import { app, pruneExpiredRateLimits } from './src/index.ts';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const rawOverrides = request.headers.get('x-test-env');
    const overrides = rawOverrides ? JSON.parse(rawOverrides) : {};
    const dbBinding = overrides.dbBinding || 'DB';
    const selectedDb = env[dbBinding] ?? env.DB;

    const effectiveEnv = {
      DB: selectedDb,
      ...(overrides.noR2 ? {} : { SNAPSHOT_BUCKET: env.SNAPSHOT_BUCKET }),
      MIN_SNAPSHOT_BLOCK_COUNT: overrides.MIN_SNAPSHOT_BLOCK_COUNT ?? '2',
      ...(overrides.MIN_SNAPSHOT_DISTINCT_ASNS
        ? { MIN_SNAPSHOT_DISTINCT_ASNS: overrides.MIN_SNAPSHOT_DISTINCT_ASNS }
        : {}),
      ...(overrides.MAX_VOTES_PER_ASN
        ? { MAX_VOTES_PER_ASN: overrides.MAX_VOTES_PER_ASN }
        : {}),
      ...(overrides.NETWORK_HASH_SALT
        ? { NETWORK_HASH_SALT: overrides.NETWORK_HASH_SALT }
        : {}),
      ...(overrides.SITE_DOMAIN ? { SITE_DOMAIN: overrides.SITE_DOMAIN } : {}),
      ...(overrides.IP_REPORT_LIMIT_PER_HOUR
        ? { IP_REPORT_LIMIT_PER_HOUR: overrides.IP_REPORT_LIMIT_PER_HOUR }
        : {}),
      ...(overrides.IP_BATCH_LIMIT_PER_HOUR
        ? { IP_BATCH_LIMIT_PER_HOUR: overrides.IP_BATCH_LIMIT_PER_HOUR }
        : {}),
      ...(overrides.D1_SNAPSHOT_CHUNK_SIZE
        ? { D1_SNAPSHOT_CHUNK_SIZE: overrides.D1_SNAPSHOT_CHUNK_SIZE }
        : {}),
    };

    if (url.pathname === '/__test/prune' && request.method === 'POST') {
      const payload = await request.json();
      const pruned = await pruneExpiredRateLimits(effectiveEnv.DB, payload.now);
      return Response.json({ pruned });
    }

    const forwardHeaders = new Headers(request.headers);
    forwardHeaders.delete('x-test-env');
    const forwardedRequest = new Request(request.url, {
      method: request.method,
      headers: forwardHeaders,
      body:
        request.method === 'GET' || request.method === 'HEAD'
          ? undefined
          : request.body,
    });
    if (typeof overrides.cfAsn === 'number') {
      Object.defineProperty(forwardedRequest, 'cf', {
        value: { asn: overrides.cfAsn },
        configurable: true,
      });
    }

    return app.fetch(forwardedRequest, effectiveEnv);
  },
};
`;

async function bundleWorkerForTest(): Promise<string> {
  const serverRequire = createRequire(path.join(SERVER_DIR, 'package.json'));
  const wranglerPkgPath = serverRequire.resolve('wrangler/package.json');
  const esbuild = createRequire(wranglerPkgPath)('esbuild') as EsbuildLike;

  const built = await esbuild.build({
    stdin: {
      contents: TEST_WORKER_WRAPPER_SOURCE,
      resolveDir: SERVER_DIR,
      sourcefile: '__test_worker_entry.ts',
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    mainFields: ['module', 'main'],
    conditions: ['workerd', 'worker', 'browser', 'import'],
    write: false,
  });

  const output = built.outputFiles[0]?.text;
  if (!output) {
    throw new Error('Failed to bundle server worker for Miniflare tests.');
  }
  return output;
}

let mf: Miniflare;
let db: D1Database;
let pre0004Db: D1Database;
let nullableLangDb: D1Database;

beforeAll(async () => {
  const bundledScript = await bundleWorkerForTest();
  mf = new Miniflare({
    modules: true,
    script: bundledScript,
    compatibilityDate: '2025-02-01',
    d1Databases: ['DB', 'EMPTY_DB', 'PRE0004_DB', 'NULLABLE_LANG_DB'],
    r2Buckets: ['SNAPSHOT_BUCKET'],
  });
  db = (await mf.getD1Database('DB')) as unknown as D1Database;
  pre0004Db = (await mf.getD1Database('PRE0004_DB')) as unknown as D1Database;
  nullableLangDb = (await mf.getD1Database(
    'NULLABLE_LANG_DB'
  )) as unknown as D1Database;
}, 30_000);

afterAll(async () => {
  await mf?.dispose();
});

async function requestWorker(
  pathname: string,
  init: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  } = {},
  overrides?: TestEnvOverrides
) {
  const headers = new Headers(init.headers);
  if (overrides) {
    headers.set('x-test-env', JSON.stringify(overrides));
  }
  return mf.dispatchFetch(`http://localhost${pathname}`, {
    method: init.method ?? 'GET',
    headers,
    ...(init.body !== undefined ? { body: init.body } : {}),
  });
}

async function post(
  pathname: string,
  body: unknown,
  overrides?: TestEnvOverrides
) {
  const response = await requestWorker(
    pathname,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    overrides
  );
  expect(response.status).toBe(200);
  return response.json() as Promise<Record<string, unknown>>;
}

describe('D1 transactional community reporting', () => {
  it('does not count young accounts and deduplicates reports', async () => {
    const young = await post('/v1/blocks/report', {
      targetUid: '888001',
      reporterUidHash: 'young_reporter',
      reporterAccountAgeDays: 5,
    });
    expect(young.countedPublicly).toBe(false);

    const body = {
      targetUid: '888001',
      reporterUidHash: 'reporter_1',
      reporterAccountAgeDays: 365,
      tag: 'nsfw',
    };
    const first = await requestWorker('/v1/blocks/report', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '203.0.113.1',
      },
      body: JSON.stringify(body),
    });
    expect(first.status).toBe(200);
    expect(((await first.json()) as Record<string, unknown>).blockCount).toBe(1);

    const dup = await requestWorker('/v1/blocks/report', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '203.0.113.1',
      },
      body: JSON.stringify(body),
    });
    expect(dup.status).toBe(200);
    expect(((await dup.json()) as Record<string, unknown>).isNewVote).toBe(
      false
    );

    // Same IP with a forged second reporterUidHash must NOT inflate consensus
    const sameIpSybil = await requestWorker('/v1/blocks/report', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '203.0.113.1',
      },
      body: JSON.stringify({ ...body, reporterUidHash: 'reporter_sybil_same_ip' }),
    });
    expect(sameIpSybil.status).toBe(200);
    expect(await sameIpSybil.json()).toMatchObject({
      ok: true,
      countedPublicly: false,
      isNewVote: false,
      reason: 'network_already_voted',
      blockCount: 1,
    });

    // Independent reporter from a distinct network DOES reach consensus
    const secondRes = await requestWorker('/v1/blocks/report', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '203.0.113.2',
      },
      body: JSON.stringify({ ...body, reporterUidHash: 'reporter_2' }),
    });
    expect(secondRes.status).toBe(200);
    const second = (await secondRes.json()) as Record<string, unknown>;
    expect(second.blockCount).toBe(2);

    const response = await requestWorker('/v1/snapshot.json?fresh=1');
    expect(response.status).toBe(200);
    const snapshot = (await response.json()) as {
      counts: Record<string, { c: number; t: string }>;
    };
    expect(snapshot.counts['888001']).toEqual({ c: 2, t: 'nsfw' });
  });

  it('keeps aggregates correct under concurrent duplicates, reason changes and repeated retracts', async () => {
    const body = {
      targetUid: '888002',
      reporterUidHash: 'concurrent_reporter',
      reporterAccountAgeDays: 365,
      tag: 'spam',
    };
    await Promise.all(
      Array.from({ length: 8 }, () => post('/v1/blocks/report', body))
    );

    const changed = await post('/v1/blocks/report', { ...body, tag: 'scam' });
    expect(changed.blockCount).toBe(1);
    expect(changed.dominantTag).toBe('scam');

    const row = await db
      .prepare(
        'SELECT spam_count, scam_count FROM account_reputation WHERE target_uid = ?'
      )
      .bind('888002')
      .first();
    expect(row).toMatchObject({ spam_count: 0, scam_count: 1 });

    await Promise.all([
      post('/v1/blocks/unreport', body),
      post('/v1/blocks/unreport', body),
    ]);

    expect(
      await db
        .prepare(
          'SELECT block_count, scam_count FROM account_reputation WHERE target_uid = ?'
        )
        .bind('888002')
        .first()
    ).toMatchObject({ block_count: 0, scam_count: 0 });
  });

  it('makes batch retries idempotent in real D1 storage', async () => {
    const body = {
      targetUids: Array.from({ length: 70 }, (_, i) => String(900000 + i)),
      reporterUidHash: 'batch_reporter',
      reporterAccountAgeDays: 100,
    };
    expect((await post('/v1/blocks/batch-import', body)).importedCount).toBe(
      70
    );
    expect((await post('/v1/blocks/batch-import', body)).importedCount).toBe(0);

    const row = await db
      .prepare(
        'SELECT SUM(block_count) AS total FROM account_reputation WHERE target_uid >= ?'
      )
      .bind('900000')
      .first();
    expect(row).toMatchObject({ total: 70 });
  });

  it('enforces rate limits on batch-import and serves cached R2 snapshot when fresh rebuild quota is exceeded', async () => {
    const headers = {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': '203.0.113.77',
    };
    for (let i = 0; i < 30; i++) {
      const res = await requestWorker('/v1/blocks/batch-import', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          targetUids: ['990001'],
          reporterUidHash: 'ratelimited_batch_actor',
          reporterAccountAgeDays: 120,
        }),
      });
      expect(res.status).toBe(200);
    }

    const blocked = await requestWorker('/v1/blocks/batch-import', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        targetUids: ['990002'],
        reporterUidHash: 'ratelimited_batch_actor',
        reporterAccountAgeDays: 120,
      }),
    });
    expect(blocked.status).toBe(429);

    // Ensure R2 has an initial snapshot, then exhaust fresh rebuild quota (12/hr) for an IP
    const seed = await requestWorker('/v1/snapshot.json?fresh=1', {
      headers: { 'CF-Connecting-IP': '203.0.113.88' },
    });
    expect(seed.status).toBe(200);
    const seedBody = (await seed.json()) as { updatedAt: string };
    expect(typeof seedBody.updatedAt).toBe('string');

    let lastFreshUpdatedAt = seedBody.updatedAt;
    let cachedResponsesAfterQuota = 0;
    for (let i = 0; i < 15; i++) {
      const snap = await requestWorker('/v1/snapshot.json?fresh=1', {
        headers: { 'CF-Connecting-IP': '203.0.113.88' },
      });
      expect(snap.status).toBe(200);
      const body = (await snap.json()) as { updatedAt: string };
      const cacheControl = snap.headers.get('cache-control');
      if (cacheControl === 'public, max-age=60, s-maxage=300') {
        expect(cachedResponsesAfterQuota).toBe(0);
        lastFreshUpdatedAt = body.updatedAt;
      } else {
        expect(cacheControl).toBe('public, max-age=300, s-maxage=600');
        expect(body.updatedAt).toBe(lastFreshUpdatedAt);
        cachedResponsesAfterQuota += 1;
      }
    }
    expect(cachedResponsesAfterQuota).toBeGreaterThanOrEqual(3);
  });

  it.each(['{', '{}'])(
    'rebuilds unreadable or incomplete R2 snapshots (%s)',
    async (payload) => {
      const bucket = await mf.getR2Bucket('SNAPSHOT_BUCKET');
      await bucket.put('v1/snapshot.json', payload);
      const response = await requestWorker('/v1/snapshot.json');
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        version: 1,
        counts: expect.any(Object),
      });
      const saved = await bucket.get('v1/snapshot.json');
      expect(await saved?.json()).toMatchObject({ version: 1 });
    }
  );
  it('compiles and serves cached snapshots from D1 snapshot_cache when R2 is not bound', async () => {
    const d1OnlyOverrides: TestEnvOverrides = {
      noR2: true,
      MIN_SNAPSHOT_BLOCK_COUNT: '2',
    };
    const built = await requestWorker(
      '/v1/snapshot.json?fresh=1',
      { headers: { 'CF-Connecting-IP': '203.0.113.99' } },
      d1OnlyOverrides
    );
    expect(built.status).toBe(200);

    const cached = await requestWorker('/v1/snapshot.json', {}, d1OnlyOverrides);
    expect(cached.status).toBe(200);
    const body = (await cached.json()) as { version: number; domain: string };
    expect(body.version).toBe(1);
    expect(body.domain).toBe('keepxclean.com');
  });

  it('merges D1 cloud_keywords emergency pauses and only_in_replies hotfixes with built-in packs', async () => {
    await db.batch([
      // 1. Emergency pause on a built-in rule -> preserved with enabled: false
      db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at)
           VALUES (?, ?, 1, ?, 0, 10000, 'paused builtin', 0, ?)`
        )
        .bind(
          'cloud-nsfw-bio-1',
          '(onlyfans\\.com)',
          JSON.stringify(['bio', 'url']),
          Date.now()
        ),
      // 2. Active server hotfix with only_in_replies = 1 -> appended with onlyInReplies: true
      db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at)
           VALUES (?, ?, 0, ?, 1, 5000, 'hotfix reply spam', 1, ?)`
        )
        .bind(
          'hotfix-reply-spam-1',
          'claim-scam-link.xyz',
          JSON.stringify(['text', 'url']),
          Date.now()
        ),
      // 3. Disabled non-built-in hotfix -> omitted from snapshot
      db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at)
           VALUES (?, ?, 0, ?, 0, NULL, 'retired hotfix', 0, ?)`
        )
        .bind(
          'hotfix-retired-2',
          'old-retired-spam',
          JSON.stringify(['text']),
          Date.now()
        ),
    ]);

    try {
      const res = await requestWorker('/v1/snapshot.json?fresh=1', {
        headers: { 'CF-Connecting-IP': '198.51.100.77' },
      });
      expect(res.status).toBe(200);
      const snap = (await res.json()) as {
        cloudKeywords: Array<{
          id: string;
          enabled: boolean;
          onlyInReplies?: boolean;
          maxFollowersExempt?: number;
        }>;
      };

      const pausedBuiltin = snap.cloudKeywords.find(
        (k) => k.id === 'cloud-nsfw-bio-1'
      );
      expect(pausedBuiltin).toBeDefined();
      expect(pausedBuiltin?.enabled).toBe(false);

      // Unmentioned built-in rules remain present and enabled
      const untouchedBuiltin = snap.cloudKeywords.find(
        (k) => k.id === 'cloud-cliche-trivia-1'
      );
      expect(untouchedBuiltin).toBeDefined();
      expect(untouchedBuiltin?.enabled).toBe(true);

      // Active hotfix preserves onlyInReplies: true
      const hotfix = snap.cloudKeywords.find(
        (k) => k.id === 'hotfix-reply-spam-1'
      );
      expect(hotfix).toBeDefined();
      expect(hotfix?.enabled).toBe(true);
      expect(hotfix?.onlyInReplies).toBe(true);
      expect(hotfix?.maxFollowersExempt).toBe(5000);

      // Disabled non-built-in hotfix is omitted
      expect(
        snap.cloudKeywords.some((k) => k.id === 'hotfix-retired-2')
      ).toBe(false);
    } finally {
      await db
        .prepare(
          "DELETE FROM cloud_keywords WHERE id IN ('cloud-nsfw-bio-1', 'hotfix-reply-spam-1', 'hotfix-retired-2')"
        )
        .run();
    }
  });

  it('blocks rotating reporterUidHash Sybil floods from a single IP via pure-IP rate limits', async () => {
    const strictOverrides: TestEnvOverrides = {
      IP_REPORT_LIMIT_PER_HOUR: '3',
      IP_BATCH_LIMIT_PER_HOUR: '2',
    };

    const reportIp = '198.51.100.201';
    for (let i = 0; i < 3; i++) {
      const res = await requestWorker(
        '/v1/blocks/report',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Connecting-IP': reportIp,
          },
          body: JSON.stringify({
            targetUid: '770001',
            reporterUidHash: `rotating_hash_${i}_aaaa`,
            reporterAccountAgeDays: 100,
          }),
        },
        strictOverrides
      );
      expect(res.status).toBe(200);
    }

    const blockedReport = await requestWorker(
      '/v1/blocks/report',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': reportIp,
        },
        body: JSON.stringify({
          targetUid: '770001',
          reporterUidHash: 'rotating_hash_3_bbbb',
          reporterAccountAgeDays: 100,
        }),
      },
      strictOverrides
    );
    expect(blockedReport.status).toBe(429);

    const batchIp = '198.51.100.202';
    for (let i = 0; i < 2; i++) {
      const res = await requestWorker(
        '/v1/blocks/batch-import',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Connecting-IP': batchIp,
          },
          body: JSON.stringify({
            targetUids: ['770002'],
            reporterUidHash: `rotating_batch_${i}_aaaa`,
            reporterAccountAgeDays: 100,
          }),
        },
        strictOverrides
      );
      expect(res.status).toBe(200);
    }

    const blockedBatch = await requestWorker(
      '/v1/blocks/batch-import',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': batchIp,
        },
        body: JSON.stringify({
          targetUids: ['770002'],
          reporterUidHash: 'rotating_batch_2_cccc',
          reporterAccountAgeDays: 100,
        }),
      },
      strictOverrides
    );
    expect(blockedBatch.status).toBe(429);
  });

  it('prevents ?fresh=1&min=1 query params from lowering threshold or poisoning shared snapshot cache', async () => {
    await post('/v1/blocks/report', {
      targetUid: '770099',
      reporterUidHash: 'single_vote_reporter',
      reporterAccountAgeDays: 200,
      tag: 'spam',
    });

    const poisonedAttempt = await requestWorker('/v1/snapshot.json?fresh=1&min=1', {
      headers: { 'CF-Connecting-IP': '198.51.100.205' },
    });
    expect(poisonedAttempt.status).toBe(200);
    const snap = (await poisonedAttempt.json()) as {
      counts: Record<string, { c: number }>;
    };
    expect(snap.counts['770099']).toBeUndefined();

    const cachedAfter = await requestWorker('/v1/snapshot.json');
    const cachedSnap = (await cachedAfter.json()) as {
      counts: Record<string, { c: number }>;
    };
    expect(cachedSnap.counts['770099']).toBeUndefined();
  });

  it('chunks large snapshots across D1 snapshot_cache rows and reassembles cleanly', async () => {
    const chunkedOverrides: TestEnvOverrides = {
      noR2: true,
      MIN_SNAPSHOT_BLOCK_COUNT: '2',
      D1_SNAPSHOT_CHUNK_SIZE: '500',
    };
    const builtRes = await requestWorker(
      '/v1/snapshot.json?fresh=1',
      { headers: { 'CF-Connecting-IP': '198.51.100.210' } },
      chunkedOverrides
    );
    expect(builtRes.status).toBe(200);
    const builtSnap = (await builtRes.json()) as {
      version: number;
      counts: Record<string, { c: number }>;
      cloudKeywords: unknown[];
    };

    const parts = await db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM snapshot_cache WHERE cache_key LIKE 'v1/snapshot.json:part:%'"
      )
      .first<{ cnt: number }>();
    expect(Number(parts?.cnt ?? 0)).toBeGreaterThan(2);

    const cachedRes = await requestWorker('/v1/snapshot.json', {}, chunkedOverrides);
    expect(cachedRes.status).toBe(200);
    const cachedSnap = (await cachedRes.json()) as typeof builtSnap;
    expect(cachedSnap.version).toBe(builtSnap.version);
    expect(cachedSnap.counts).toEqual(builtSnap.counts);
    expect(cachedSnap.cloudKeywords).toEqual(builtSnap.cloudKeywords);
  });

  it('excludes retracted zero-vote accounts from /v1/stats and prunes expired rate_limits rows', async () => {
    // 888002 was reported and fully retracted in an earlier test (block_count = 0)
    const zeroRows = await db
      .prepare(
        'SELECT COUNT(*) AS cnt FROM account_reputation WHERE block_count = 0'
      )
      .first<{ cnt: number }>();
    expect(Number(zeroRows?.cnt ?? 0)).toBeGreaterThanOrEqual(1);

    const activeRows = await db
      .prepare(
        'SELECT COUNT(*) AS cnt FROM account_reputation WHERE block_count >= 1'
      )
      .first<{ cnt: number }>();

    const statsRes = await requestWorker('/v1/stats');
    expect(statsRes.status).toBe(200);
    const stats = (await statsRes.json()) as { totalFlaggedAccounts: number };
    expect(stats.totalFlaggedAccounts).toBe(Number(activeRows?.cnt ?? 0));

    const now = Date.now();
    await db.batch([
      db
        .prepare(
          'INSERT OR REPLACE INTO rate_limits (actor_key, window_start, request_count) VALUES (?, ?, 5)'
        )
        .bind('expired_actor_key', now - 3 * 3600_000),
      db
        .prepare(
          'INSERT OR REPLACE INTO rate_limits (actor_key, window_start, request_count) VALUES (?, ?, 2)'
        )
        .bind('fresh_actor_key', now - 10_000),
    ]);

    const pruneRes = await requestWorker('/__test/prune', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ now }),
    });
    expect(pruneRes.status).toBe(200);
    const { pruned } = (await pruneRes.json()) as { pruned: number };
    expect(pruned).toBeGreaterThanOrEqual(1);

    const expiredRow = await db
      .prepare('SELECT actor_key FROM rate_limits WHERE actor_key = ?')
      .bind('expired_actor_key')
      .first();
    const freshRow = await db
      .prepare('SELECT actor_key FROM rate_limits WHERE actor_key = ?')
      .bind('fresh_actor_key')
      .first();
    expect(expiredRow).toBeNull();
    expect(freshRow).toEqual({ actor_key: 'fresh_actor_key' });
  });
});

describe('D1 0004 lang_group snapshot passthrough, upgrade safety & security invariants', () => {
  it('serves all 45 built-in cloud keywords across all 10 langGroups when cloud_keywords is empty', async () => {
    const res = await requestWorker(
      '/v1/snapshot.json?fresh=1',
      { headers: { 'CF-Connecting-IP': '198.51.100.220' } },
      { dbBinding: 'EMPTY_DB', noR2: true }
    );
    expect(res.status).toBe(200);
    const snap = (await res.json()) as { cloudKeywords: KeywordRuleItem[] };
    expect(snap.cloudKeywords).toHaveLength(DEFAULT_CLOUD_KEYWORDS.length);
    expect(snap.cloudKeywords).toHaveLength(45);

    const presentGroups = new Set<string>();
    for (const item of snap.cloudKeywords) {
      expect(isCloudKeywordLangGroup(item.langGroup)).toBe(true);
      if (item.langGroup) {
        presentGroups.add(item.langGroup);
      }
    }
    for (const group of CLOUD_KEYWORD_LANG_GROUPS) {
      expect(presentGroups.has(group)).toBe(true);
    }
  });

  it('preserves built-in langGroup/packCategory, passes through remote langGroups, and falls back invalid values to universal', async () => {
    const now = Date.now();
    const testIds = [
      'cloud-cliche-trivia-1',
      'cloud-cliche-aislop-en-1',
      'cloud-nsfw-bio-2',
      'hotfix-ja-1',
      'hotfix-ru-1',
      'hotfix-es-1',
      'hotfix-universal-1',
      'hotfix-bad-lang-xx',
      'hotfix-bad-lang-empty',
      'hotfix-bad-lang-case',
      'hotfix-bad-lang-proto',
      'hotfix-disabled-de-1',
    ];

    await db.batch([
      // Built-in 'zh' active row with D1 default 'universal' -> must retain 'zh' & packCategory
      db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, 1, ?, 0, NULL, 'db override active zh', 1, ?, 'universal')`
        )
        .bind('cloud-cliche-trivia-1', 'dummy', JSON.stringify(['text']), now),
      // Built-in 'en' active row with D1 default 'universal' -> must retain 'en' & packCategory
      db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, 1, ?, 0, NULL, 'db override active en', 1, ?, 'universal')`
        )
        .bind(
          'cloud-cliche-aislop-en-1',
          'dummy',
          JSON.stringify(['text']),
          now
        ),
      // Built-in 'zh' paused row with D1 default 'universal' -> enabled=false AND retain 'zh' & packCategory
      db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, 1, ?, 0, NULL, 'paused builtin zh', 0, ?, 'universal')`
        )
        .bind('cloud-nsfw-bio-2', 'dummy', JSON.stringify(['bio']), now),
      // Remote-only valid langGroups
      db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, 0, ?, 1, 5000, 'ja spam', 1, ?, 'ja')`
        )
        .bind('hotfix-ja-1', '副業アカウント誘導', JSON.stringify(['text']), now),
      db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, 0, ?, 0, NULL, 'ru spam', 1, ?, 'ru')`
        )
        .bind('hotfix-ru-1', 'крипто раздача', JSON.stringify(['text', 'bio']), now),
      db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, 1, ?, 0, 1000, 'es spam', 1, ?, 'es')`
        )
        .bind('hotfix-es-1', '(sorteo\\s+cripto)', JSON.stringify(['text', 'url']), now),
      db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, 0, ?, 0, NULL, 'universal spam', 1, ?, 'universal')`
        )
        .bind(
          'hotfix-universal-1',
          'airdrop-phish.example',
          JSON.stringify(['invalid_scope', 'url', 'url']),
          now
        ),
      // Remote-only invalid langGroups -> must fallback to 'universal'
      db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, 0, ?, 0, NULL, 'unknown lang', 1, ?, 'xx')`
        )
        .bind('hotfix-bad-lang-xx', 'bad-lang-xx', JSON.stringify(['text']), now),
      db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, 0, ?, 0, NULL, 'empty lang', 1, ?, '')`
        )
        .bind(
          'hotfix-bad-lang-empty',
          'bad-lang-empty',
          JSON.stringify(['text']),
          now
        ),
      db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, 0, ?, 0, NULL, 'uppercase lang', 1, ?, 'JA')`
        )
        .bind(
          'hotfix-bad-lang-case',
          'bad-lang-case',
          JSON.stringify(['text']),
          now
        ),
      db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, 0, ?, 0, NULL, 'proto lang', 1, ?, '__proto__')`
        )
        .bind(
          'hotfix-bad-lang-proto',
          'bad-lang-proto',
          JSON.stringify(['not_valid']),
          now
        ),
      // Disabled remote-only hotfix -> omitted
      db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, 0, ?, 0, NULL, 'disabled de', 0, ?, 'de')`
        )
        .bind(
          'hotfix-disabled-de-1',
          'disabled-de-pattern',
          JSON.stringify(['text']),
          now
        ),
    ]);

    try {
      const res = await requestWorker('/v1/snapshot.json?fresh=1', {
        headers: { 'CF-Connecting-IP': '198.51.100.221' },
      });
      expect(res.status).toBe(200);
      const snap = (await res.json()) as { cloudKeywords: KeywordRuleItem[] };
      const byId = new Map(snap.cloudKeywords.map((item) => [item.id, item]));

      // Built-in preservation (active & paused)
      expect(byId.get('cloud-cliche-trivia-1')).toMatchObject({
        enabled: true,
        langGroup: 'zh',
        packCategory: 'cliche',
      });
      expect(byId.get('cloud-cliche-aislop-en-1')).toMatchObject({
        enabled: true,
        langGroup: 'en',
        packCategory: 'cliche',
      });
      expect(byId.get('cloud-nsfw-bio-2')).toMatchObject({
        enabled: false,
        langGroup: 'zh',
        packCategory: 'nsfw',
      });

      // Remote-only valid langGroups + scope filtering/dedup
      expect(byId.get('hotfix-ja-1')).toMatchObject({
        enabled: true,
        langGroup: 'ja',
        onlyInReplies: true,
        maxFollowersExempt: 5000,
      });
      expect(byId.get('hotfix-ru-1')).toMatchObject({
        enabled: true,
        langGroup: 'ru',
        scopes: ['text', 'bio'],
      });
      expect(byId.get('hotfix-es-1')).toMatchObject({
        enabled: true,
        langGroup: 'es',
        isRegex: true,
        maxFollowersExempt: 1000,
      });
      expect(byId.get('hotfix-universal-1')).toMatchObject({
        enabled: true,
        langGroup: 'universal',
        scopes: ['url'],
      });

      // Invalid lang_group fallback to 'universal' + invalid scopes fallback to ['text', 'bio']
      expect(byId.get('hotfix-bad-lang-xx')?.langGroup).toBe('universal');
      expect(byId.get('hotfix-bad-lang-empty')?.langGroup).toBe('universal');
      expect(byId.get('hotfix-bad-lang-case')?.langGroup).toBe('universal');
      expect(byId.get('hotfix-bad-lang-proto')).toMatchObject({
        langGroup: 'universal',
        scopes: ['text', 'bio'],
      });

      // Disabled remote-only hotfix omitted
      expect(byId.has('hotfix-disabled-de-1')).toBe(false);
    } finally {
      const placeholders = testIds.map(() => '?').join(', ');
      await db
        .prepare(`DELETE FROM cloud_keywords WHERE id IN (${placeholders})`)
        .bind(...testIds)
        .run();
    }
  });

  it('falls back to universal when a legacy nullable lang_group column contains SQL NULL', async () => {
    await nullableLangDb
      .prepare(
        `CREATE TABLE cloud_keywords (
          id TEXT PRIMARY KEY,
          pattern TEXT NOT NULL,
          is_regex INTEGER NOT NULL DEFAULT 1,
          scopes TEXT NOT NULL,
          only_in_replies INTEGER NOT NULL DEFAULT 0,
          max_followers_exempt INTEGER DEFAULT NULL,
          note TEXT,
          enabled INTEGER NOT NULL DEFAULT 1,
          updated_at INTEGER NOT NULL,
          lang_group TEXT
        )`
      )
      .run();

    await nullableLangDb
      .prepare(
        `INSERT INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
         VALUES ('hotfix-null-lang-1', 'null-lang-pattern', 0, '["text"]', 0, NULL, 'null lang', 1, ?, NULL)`
      )
      .bind(Date.now())
      .run();

    const res = await requestWorker(
      '/v1/snapshot.json?fresh=1',
      { headers: { 'CF-Connecting-IP': '198.51.100.222' } },
      { dbBinding: 'NULLABLE_LANG_DB', noR2: true }
    );
    expect(res.status).toBe(200);
    const snap = (await res.json()) as { cloudKeywords: KeywordRuleItem[] };
    const nullLangRow = snap.cloudKeywords.find(
      (item) => item.id === 'hotfix-null-lang-1'
    );
    expect(nullLangRow).toBeDefined();
    expect(nullLangRow?.langGroup).toBe('universal');
  });

  it('upgrades a pre-0004 database cleanly under concurrent cold-start requests', async () => {
    // Seed PRE0004_DB with exact pre-0004 schema (9 columns, NO lang_group column)
    await pre0004Db
      .prepare(
        `CREATE TABLE cloud_keywords (
          id TEXT PRIMARY KEY,
          pattern TEXT NOT NULL,
          is_regex INTEGER NOT NULL DEFAULT 1,
          scopes TEXT NOT NULL,
          only_in_replies INTEGER NOT NULL DEFAULT 0,
          max_followers_exempt INTEGER DEFAULT NULL,
          note TEXT,
          enabled INTEGER NOT NULL DEFAULT 1,
          updated_at INTEGER NOT NULL
        )`
      )
      .run();

    const now = Date.now();
    await pre0004Db.batch([
      pre0004Db
        .prepare(
          `INSERT INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at)
           VALUES ('cloud-cliche-hottake-1', 'dummy', 1, '["text"]', 0, NULL, 'paused pre-0004', 0, ?)`
        )
        .bind(now),
      pre0004Db
        .prepare(
          `INSERT INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at)
           VALUES ('cloud-cliche-aislop-en-1', 'dummy', 1, '["text"]', 0, NULL, 'active pre-0004 en', 1, ?)`
        )
        .bind(now),
      pre0004Db
        .prepare(
          `INSERT INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at)
           VALUES ('hotfix-pre0004-1', 'legacy-scam.example', 0, '["text","url"]', 1, NULL, 'pre-0004 hotfix', 1, ?)`
        )
        .bind(now),
    ]);

    const pre0004Overrides: TestEnvOverrides = {
      dbBinding: 'PRE0004_DB',
      noR2: true,
    };

    // Fire concurrent cold-start requests so ensureSchema() Promise coalescing is exercised live
    const responses = await Promise.all([
      requestWorker(
        '/v1/snapshot.json?fresh=1',
        { headers: { 'CF-Connecting-IP': '198.51.100.223' } },
        pre0004Overrides
      ),
      requestWorker(
        '/v1/snapshot.json?fresh=1',
        { headers: { 'CF-Connecting-IP': '198.51.100.224' } },
        pre0004Overrides
      ),
      requestWorker(
        '/v1/snapshot.json?fresh=1',
        { headers: { 'CF-Connecting-IP': '198.51.100.225' } },
        pre0004Overrides
      ),
    ]);

    for (const res of responses) {
      expect(res.status).toBe(200);
    }

    const tableInfo = await pre0004Db
      .prepare('PRAGMA table_info(cloud_keywords)')
      .all<{ name: string; notnull: number; dflt_value: string | null }>();
    const langCol = (tableInfo.results ?? []).find(
      (col) => col.name === 'lang_group'
    );
    expect(langCol).toBeDefined();
    expect(langCol?.notnull).toBe(1);
    expect(langCol?.dflt_value).toBe("'universal'");

    const snap = (await responses[0].json()) as {
      cloudKeywords: KeywordRuleItem[];
    };
    const byId = new Map(snap.cloudKeywords.map((item) => [item.id, item]));

    expect(byId.get('cloud-cliche-hottake-1')).toMatchObject({
      enabled: false,
      langGroup: 'zh',
      packCategory: 'cliche',
    });
    expect(byId.get('cloud-cliche-aislop-en-1')).toMatchObject({
      enabled: true,
      langGroup: 'en',
      packCategory: 'cliche',
    });
    expect(byId.get('hotfix-pre0004-1')).toMatchObject({
      enabled: true,
      langGroup: 'universal',
      onlyInReplies: true,
    });
  });

  it('exposes zero public HTTP admin endpoints and preserves root endpoint inventory', async () => {
    const adminChecks = await Promise.all([
      requestWorker('/admin/cloud-keywords', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }),
      requestWorker('/v1/cloud-keywords', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }),
      requestWorker('/v1/cloud-keywords', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }),
      requestWorker('/v1/cloud-keywords', {
        method: 'DELETE',
      }),
    ]);

    for (const res of adminChecks) {
      expect(res.status).toBe(404);
    }

    const rootRes = await requestWorker('/');
    expect(rootRes.status).toBe(200);
    const rootBody = (await rootRes.json()) as {
      endpoints: Record<string, string>;
    };
    expect(Object.keys(rootBody.endpoints)).toEqual([
      'snapshot',
      'report',
      'unreport',
      'batchImport',
      'stats',
    ]);
  });

  it('preserves UTF-16 surrogate pairs when chunking snapshots in D1 across exact emoji boundaries', async () => {
    const emojiHotfixId = 'hotfix-emoji-surrogate-1';
    const emojiHotfixPattern = '(?:🔥|🚀|💰|🔞)\\s*(?:airdrop|giveaway)\\s*🚨';
    await db
      .prepare(
        `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
         VALUES (?, ?, 1, '["text","bio"]', 0, NULL, 'emoji surrogate test', 1, ?, 'universal')`
      )
      .bind(emojiHotfixId, emojiHotfixPattern, Date.now())
      .run();

    try {
      // Discover exact UTF-16 indices of 🚨 in built-in cloud-cliche-breaking-1 and 🔥 in remote hotfix
      const baselineRes = await requestWorker(
        '/v1/snapshot.json?fresh=1',
        { headers: { 'CF-Connecting-IP': '198.51.100.230' } },
        { noR2: true, D1_SNAPSHOT_CHUNK_SIZE: '512000' }
      );
      expect(baselineRes.status).toBe(200);
      const baselineSnap = (await baselineRes.json()) as {
        updatedAt: string;
        cloudKeywords: KeywordRuleItem[];
      };
      const baselineSerialized = JSON.stringify(baselineSnap);
      const breakingEmojiIdx = baselineSerialized.indexOf('\uD83D\uDEA8');
      const hotfixEmojiIdx = baselineSerialized.indexOf('\uD83D\uDD25');
      expect(breakingEmojiIdx).toBeGreaterThan(0);
      expect(hotfixEmojiIdx).toBeGreaterThan(breakingEmojiIdx);

      const assertLosslessCutAt = async (
        cutBoundary: number,
        ip: string,
        expectedSurrogateStart: number,
        targetEmoji: string
      ) => {
        const overrides: TestEnvOverrides = {
          noR2: true,
          D1_SNAPSHOT_CHUNK_SIZE: String(cutBoundary),
        };
        const builtRes = await requestWorker(
          '/v1/snapshot.json?fresh=1',
          { headers: { 'CF-Connecting-IP': ip } },
          overrides
        );
        expect(builtRes.status).toBe(200);
        const builtSnap = (await builtRes.json()) as {
          updatedAt: string;
          cloudKeywords: KeywordRuleItem[];
        };
        expect(JSON.stringify(builtSnap).indexOf(targetEmoji)).toBe(
          expectedSurrogateStart
        );

        // Inspect raw stored D1 chunks to ensure zero replacement chars and zero split surrogates
        const rawParts = await db
          .prepare(
            "SELECT cache_key, payload FROM snapshot_cache WHERE cache_key LIKE 'v1/snapshot.json:part:%' ORDER BY cache_key ASC"
          )
          .all<{ cache_key: string; payload: string }>();
        const chunks = rawParts.results ?? [];
        expect(chunks.length).toBeGreaterThan(1);
        for (const chunk of chunks) {
          expect(chunk.payload).not.toContain('\uFFFD');
          const lastCode = chunk.payload.charCodeAt(chunk.payload.length - 1);
          const firstCode = chunk.payload.charCodeAt(0);
          expect(lastCode >= 0xd800 && lastCode <= 0xdbff).toBe(false);
          expect(firstCode >= 0xdc00 && firstCode <= 0xdfff).toBe(false);
        }

        // Read back via cached D1 snapshot path
        const cachedRes = await requestWorker('/v1/snapshot.json', {}, overrides);
        expect(cachedRes.status).toBe(200);
        expect(cachedRes.headers.get('cache-control')).toBe(
          'public, max-age=300, s-maxage=600'
        );
        const cachedSnap = (await cachedRes.json()) as typeof builtSnap;
        expect(cachedSnap.updatedAt).toBe(builtSnap.updatedAt);
        expect(cachedSnap.cloudKeywords).toEqual(builtSnap.cloudKeywords);
        expect(JSON.stringify(cachedSnap)).not.toContain('\uFFFD');

        const breakingRule = cachedSnap.cloudKeywords.find(
          (k) => k.id === 'cloud-cliche-breaking-1'
        );
        const builtBreaking = builtSnap.cloudKeywords.find(
          (k) => k.id === 'cloud-cliche-breaking-1'
        );
        expect(breakingRule?.pattern).toBe(builtBreaking?.pattern);
        expect(breakingRule?.pattern).toContain('🚨');

        const emojiHotfix = cachedSnap.cloudKeywords.find(
          (k) => k.id === emojiHotfixId
        );
        expect(emojiHotfix?.pattern).toBe(emojiHotfixPattern);
      };

      // Cut #1: exact surrogate boundary inside 🚨 of built-in cloud-cliche-breaking-1
      await assertLosslessCutAt(
        breakingEmojiIdx + 1,
        '198.51.100.231',
        breakingEmojiIdx,
        '\uD83D\uDEA8'
      );

      // Cut #2: exact surrogate boundary inside 🔥 of remote emoji hotfix
      await assertLosslessCutAt(
        hotfixEmojiIdx + 1,
        '198.51.100.232',
        hotfixEmojiIdx,
        '\uD83D\uDD25'
      );
    } finally {
      await db
        .prepare('DELETE FROM cloud_keywords WHERE id = ?')
        .bind(emojiHotfixId)
        .run();
    }
  });

  it('handles surrogate-safe chunking edge cases and cross-realm duplicate column errors', () => {
    expect(splitIntoSurrogateSafeChunks('', 4)).toEqual([]);
    expect(splitIntoSurrogateSafeChunks('a🚨b', 10)).toEqual(['a🚨b']);
    expect(splitIntoSurrogateSafeChunks('a🚨b', 2)).toEqual(['a', '🚨', 'b']);
    expect(splitIntoSurrogateSafeChunks('a🚨🔥b', 1)).toEqual([
      'a',
      '🚨',
      '🔥',
      'b',
    ]);
    expect(splitIntoSurrogateSafeChunks('🚨🔥🚀', 3)).toEqual([
      '🚨',
      '🔥',
      '🚀',
    ]);
    expect(splitIntoSurrogateSafeChunks('\uD83Dx', 1)).toEqual([
      '\uD83D',
      'x',
    ]);

    expect(
      isDuplicateColumnError(
        new Error('D1_ERROR: duplicate column name: lang_group: SQLITE_ERROR')
      )
    ).toBe(true);
    expect(
      isDuplicateColumnError(
        new Error('outer', {
          cause: new Error('duplicate column name: lang_group'),
        })
      )
    ).toBe(true);
    // Cross-realm plain objects
    expect(
      isDuplicateColumnError({
        name: 'Error',
        message: 'duplicate column name: lang_group',
      })
    ).toBe(true);
    expect(
      isDuplicateColumnError({
        message: 'D1_ERROR',
        cause: { message: 'duplicate column name: lang_group' },
      })
    ).toBe(true);
    const nullProtoNested = Object.assign(Object.create(null) as object, {
      cause: { message: 'duplicate column name: lang_group' },
    });
    expect(isDuplicateColumnError(nullProtoNested)).toBe(true);
    const nullProtoNoMatch = Object.create(null) as object;
    expect(isDuplicateColumnError(nullProtoNoMatch)).toBe(false);

    // Circular cause guard & unrelated errors
    const circular: { message: string; cause?: unknown } = {
      message: 'SQLITE_BUSY',
    };
    circular.cause = circular;
    expect(isDuplicateColumnError(circular)).toBe(false);
    expect(isDuplicateColumnError(new Error('SQLITE_BUSY'))).toBe(false);
  });

  it('BUG-C1-6 regression: isolates broken-regex and malformed D1 cloud_keywords rows without poisoning /v1/snapshot.json', async () => {
    const ids = [
      'hotfix-bad-regex',
      'hotfix-unsafe-regex',
      'hotfix-empty-pattern',
      'hotfix-empty-id',
      'hotfix-float-exempt',
      'hotfix-good-ja-t5',
    ];
    try {
      await db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          'hotfix-bad-regex',
          '[unclosed_broken_regex',
          1,
          '["text"]',
          0,
          null,
          'bad regex',
          1,
          1700000000000,
          'en'
        )
        .run();
      await db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          'hotfix-empty-pattern',
          '   ',
          0,
          '["text"]',
          0,
          null,
          null,
          1,
          1700000000000,
          'universal'
        )
        .run();
      await db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          '   ',
          'valid_pattern',
          0,
          '["text"]',
          0,
          null,
          null,
          1,
          1700000000000,
          'universal'
        )
        .run();
      await db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          'hotfix-float-exempt',
          'fractional_spam_token',
          0,
          '{broken-json',
          0,
          12.5,
          '   ',
          1,
          1700000000000,
          'zz'
        )
        .run();
      await db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          'hotfix-good-ja-t5',
          '詐欺ギフト配布',
          0,
          '["text","bio"]',
          1,
          5000,
          'JA hotfix',
          1,
          1700000000000,
          'ja'
        )
        .run();

      await db
        .prepare(
          `INSERT OR REPLACE INTO cloud_keywords (id, pattern, is_regex, scopes, enabled, updated_at)
         VALUES ('hotfix-unsafe-regex', '(a+)+$', 1, '["text"]', 1, 1700000000000)`
        )
        .run();
      const res = await requestWorker('/v1/snapshot.json?fresh=1');
      expect(res.status).toBe(200);
      const snap = (await res.json()) as {
        cloudKeywords: KeywordRuleItem[];
      };

      expect(snap.cloudKeywords.find((k) => k.id === 'hotfix-bad-regex')).toBeUndefined();
      expect(
        snap.cloudKeywords.find((k) => k.id === 'hotfix-unsafe-regex')
      ).toBeUndefined();
      expect(
        snap.cloudKeywords.find((k) => k.id === 'hotfix-empty-pattern')
      ).toBeUndefined();
      expect(snap.cloudKeywords.find((k) => k.id.trim() === '')).toBeUndefined();

      const floatRow = snap.cloudKeywords.find(
        (k) => k.id === 'hotfix-float-exempt'
      );
      expect(floatRow).toBeDefined();
      expect(floatRow?.maxFollowersExempt).toBe(12);
      expect(floatRow?.langGroup).toBe('universal');
      expect(floatRow?.scopes).toEqual(['text', 'bio']);
      expect(floatRow?.note).toBeUndefined();

      const goodJa = snap.cloudKeywords.find((k) => k.id === 'hotfix-good-ja-t5');
      expect(goodJa).toBeDefined();
      expect(goodJa?.langGroup).toBe('ja');
      expect(goodJa?.onlyInReplies).toBe(true);
      expect(goodJa?.maxFollowersExempt).toBe(5000);
    } finally {
      for (const id of [...ids, '   ']) {
        await db.prepare('DELETE FROM cloud_keywords WHERE id = ?').bind(id).run();
      }
      await requestWorker('/v1/snapshot.json?fresh=1');
    }
  });
});

describe('v0.3.0 crowdBlock objective-tag-only counting & anti-false-positive invariants', () => {
  interface StatsResponse {
    ok: boolean;
    domain: string;
    totalFlaggedAccounts: number;
    activeCrowdBlocked: number;
    totalVotes: number;
  }

  let freshIpSeq = 151;
  function nextFreshSnapshotIp(): string {
    const ip = `203.0.113.${freshIpSeq}`;
    freshIpSeq += 1;
    return ip;
  }

  async function postWithIp(
    pathname: string,
    ip: string,
    body: unknown,
    overrides?: TestEnvOverrides
  ): Promise<Record<string, unknown>> {
    const res = await requestWorker(
      pathname,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': ip,
        },
        body: JSON.stringify(body),
      },
      overrides
    );
    expect(res.status).toBe(200);
    return res.json() as Promise<Record<string, unknown>>;
  }

  async function fetchFreshSnapshot(
    overrides?: TestEnvOverrides
  ): Promise<CrowdBlockSnapshot> {
    const res = await requestWorker(
      '/v1/snapshot.json?fresh=1',
      { headers: { 'CF-Connecting-IP': nextFreshSnapshotIp() } },
      overrides
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe(
      'public, max-age=60, s-maxage=300'
    );
    return res.json() as Promise<CrowdBlockSnapshot>;
  }

  async function fetchCachedSnapshot(
    overrides?: TestEnvOverrides
  ): Promise<CrowdBlockSnapshot> {
    const res = await requestWorker('/v1/snapshot.json', {}, overrides);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe(
      'public, max-age=300, s-maxage=600'
    );
    return res.json() as Promise<CrowdBlockSnapshot>;
  }

  async function fetchStats(
    overrides?: TestEnvOverrides
  ): Promise<StatsResponse> {
    const res = await requestWorker('/v1/stats', {}, overrides);
    expect(res.status).toBe(200);
    return res.json() as Promise<StatsResponse>;
  }

  function makeSampleTweet(
    uid: string,
    followersCount: number
  ): ExtractedTweet {
    return {
      tweetId: '1890000000000000001',
      text: 'Sharing an ordinary technical writeup on distributed systems design today.',
      lang: 'en',
      urls: [],
      hashtagCount: 0,
      cashtagCount: 0,
      isPromoted: false,
      isReply: false,
      replyCount: 5,
      favoriteCount: 40,
      viewCount: 2000,
      scene: 'timeline',
      timelineFeed: 'for_you',
      author: {
        restId: uid,
        screenName: `creator_${uid}`,
        name: `Creator ${uid}`,
        bio: 'Systems engineer writing long-form notes.',
        bioUrls: [],
        createdAt: 'Mon Jan 01 00:00:00 +0000 2018',
        accountAgeDays: 2500,
        statusesCount: 1200,
        dailyTweetRate: 0.48,
        followersCount,
        friendsCount: 300,
        followRatio: followersCount / 300,
        mediaCount: 100,
        favouritesCount: 800,
        isBlueVerified: true,
        following: false,
        defaultProfileImage: false,
      },
    };
  }

  it('excludes pure "other" and omitted-tag reports (>= 3 reporters) from snapshot.counts and activeCrowdBlocked while preserving raw telemetry', async () => {
    const statsBefore = await fetchStats();

    for (let i = 1; i <= 4; i++) {
      const rep = await postWithIp('/v1/blocks/report', `198.51.11.${i}`, {
        targetUid: '610101',
        reporterUidHash: `m2_s1a_r0${i}_hash`,
        reporterAccountAgeDays: 365,
        tag: 'other',
      });
      expect(Object.keys(rep).sort()).toEqual([
        'blockCount',
        'countedPublicly',
        'dominantTag',
        'highFollowerProtected',
        'isNewVote',
        'ok',
        'targetUid',
      ]);
      expect(rep).toEqual({
        ok: true,
        countedPublicly: true,
        isNewVote: true,
        targetUid: '610101',
        blockCount: 0,
        dominantTag: 'other',
        highFollowerProtected: false,
      });
    }

    for (let i = 1; i <= 3; i++) {
      const rep = await postWithIp('/v1/blocks/report', `198.51.11.${10 + i}`, {
        targetUid: '610102',
        reporterUidHash: `m2_s1b_r0${i}_hash`,
        reporterAccountAgeDays: 365,
      });
      expect(rep).toEqual({
        ok: true,
        countedPublicly: true,
        isNewVote: true,
        targetUid: '610102',
        blockCount: 0,
        dominantTag: 'other',
        highFollowerProtected: false,
      });
    }

    const rowA = await db
      .prepare(
        'SELECT block_count, dominant_tag FROM account_reputation WHERE target_uid = ?'
      )
      .bind('610101')
      .first();
    const rowB = await db
      .prepare(
        'SELECT block_count, dominant_tag FROM account_reputation WHERE target_uid = ?'
      )
      .bind('610102')
      .first();
    expect(rowA).toEqual({ block_count: 4, dominant_tag: 'other' });
    expect(rowB).toEqual({ block_count: 3, dominant_tag: 'other' });

    const freshSnap = await fetchFreshSnapshot();
    expect(freshSnap.counts['610101']).toBeUndefined();
    expect(freshSnap.counts['610102']).toBeUndefined();
    expect(freshSnap.counts['770001']).toBeUndefined();

    const cachedSnap = await fetchCachedSnapshot();
    expect(cachedSnap.counts['610101']).toBeUndefined();
    expect(cachedSnap.counts['610102']).toBeUndefined();

    const statsAfter = await fetchStats();
    expect(statsAfter.activeCrowdBlocked).toBe(statsBefore.activeCrowdBlocked);
    expect(statsAfter.totalFlaggedAccounts).toBe(
      statsBefore.totalFlaggedAccounts + 2
    );
    expect(statsAfter.totalVotes).toBe(statsBefore.totalVotes + 7);
  });

  it('excludes /v1/blocks/batch-import targets (>= 3 distinct importers) from both R2 and D1 snapshots and activeCrowdBlocked', async () => {
    const statsBefore = await fetchStats();

    for (let i = 1; i <= 4; i++) {
      const res = await postWithIp('/v1/blocks/batch-import', `198.51.12.${i}`, {
        targetUids: ['610201', '610202'],
        reporterUidHash: `m2_s2_imp${i}_hash`,
        reporterAccountAgeDays: 180,
      });
      expect(res).toEqual({
        ok: true,
        countedPublicly: true,
        importedCount: 2,
        totalSubmitted: 2,
      });
    }

    for (const uid of ['610201', '610202']) {
      const repRow = await db
        .prepare(
          `SELECT block_count, spam_count, nsfw_count, scam_count, ad_count, bot_count, dominant_tag
           FROM account_reputation WHERE target_uid = ?`
        )
        .bind(uid)
        .first();
      expect(repRow).toEqual({
        block_count: 4,
        spam_count: 0,
        nsfw_count: 0,
        scam_count: 0,
        ad_count: 0,
        bot_count: 0,
        dominant_tag: 'other',
      });
    }

    const r2Snap = await fetchFreshSnapshot();
    expect(r2Snap.counts['610201']).toBeUndefined();
    expect(r2Snap.counts['610202']).toBeUndefined();
    expect(r2Snap.counts['900000']).toBeUndefined();
    expect(r2Snap.counts['770002']).toBeUndefined();

    const d1FreshSnap = await fetchFreshSnapshot({ noR2: true });
    expect(d1FreshSnap.counts['610201']).toBeUndefined();
    expect(d1FreshSnap.counts['610202']).toBeUndefined();

    const d1CachedSnap = await fetchCachedSnapshot({ noR2: true });
    expect(d1CachedSnap.counts['610201']).toBeUndefined();
    expect(d1CachedSnap.counts['610202']).toBeUndefined();

    const statsAfter = await fetchStats();
    expect(statsAfter.activeCrowdBlocked).toBe(statsBefore.activeCrowdBlocked);
    expect(statsAfter.totalFlaggedAccounts).toBe(
      statsBefore.totalFlaggedAccounts + 2
    );
    expect(statsAfter.totalVotes).toBe(statsBefore.totalVotes + 8);
  });

  it('counts only objective votes on mixed targets (2 "other" + 1 "spam" excluded; 2 "other" + 2 "spam" emits { c: 2, t: "spam" })', async () => {
    const statsBefore = await fetchStats();

    const oth1 = await postWithIp('/v1/blocks/report', '198.51.13.1', {
      targetUid: '610301',
      reporterUidHash: 'm2_s3_oth1_hash',
      reporterAccountAgeDays: 365,
      tag: 'other',
    });
    expect(oth1.blockCount).toBe(0);

    const oth2 = await postWithIp('/v1/blocks/report', '198.51.13.2', {
      targetUid: '610301',
      reporterUidHash: 'm2_s3_oth2_hash',
      reporterAccountAgeDays: 365,
      tag: 'other',
    });
    expect(oth2.blockCount).toBe(0);

    const spm1 = await postWithIp('/v1/blocks/report', '198.51.13.3', {
      targetUid: '610301',
      reporterUidHash: 'm2_s3_spm1_hash',
      reporterAccountAgeDays: 365,
      tag: 'spam',
    });
    expect(spm1.blockCount).toBe(1);
    expect(spm1.dominantTag).toBe('spam');

    const midRow = await db
      .prepare(
        'SELECT block_count, spam_count, dominant_tag FROM account_reputation WHERE target_uid = ?'
      )
      .bind('610301')
      .first();
    expect(midRow).toEqual({
      block_count: 3,
      spam_count: 1,
      dominant_tag: 'spam',
    });

    const midSnap = await fetchFreshSnapshot();
    expect(midSnap.counts['610301']).toBeUndefined();
    const midStats = await fetchStats();
    expect(midStats.activeCrowdBlocked).toBe(statsBefore.activeCrowdBlocked);

    const spm2 = await postWithIp('/v1/blocks/report', '198.51.13.4', {
      targetUid: '610301',
      reporterUidHash: 'm2_s3_spm2_hash',
      reporterAccountAgeDays: 365,
      tag: 'spam',
    });
    expect(spm2.blockCount).toBe(2);
    expect(spm2.dominantTag).toBe('spam');

    const finalRow = await db
      .prepare(
        'SELECT block_count, spam_count, dominant_tag FROM account_reputation WHERE target_uid = ?'
      )
      .bind('610301')
      .first();
    expect(finalRow).toEqual({
      block_count: 4,
      spam_count: 2,
      dominant_tag: 'spam',
    });

    const finalSnap = await fetchFreshSnapshot();
    expect(finalSnap.counts['610301']).toEqual({ c: 2, t: 'spam' });

    const finalStats = await fetchStats();
    expect(finalStats.activeCrowdBlocked).toBe(
      statsBefore.activeCrowdBlocked + 1
    );
    expect(finalStats.totalFlaggedAccounts).toBe(
      statsBefore.totalFlaggedAccounts + 1
    );
    expect(finalStats.totalVotes).toBe(statsBefore.totalVotes + 4);
  });

  it('upgrades "other" and batch-import votes to objective tags without row duplication and prevents subjective/unknown tag downgrades', async () => {
    const ip = '198.51.100.14';

    const initialOther = await postWithIp('/v1/blocks/report', ip, {
      targetUid: '610401',
      reporterUidHash: 'm2_s4_rep1_hash',
      reporterAccountAgeDays: 365,
      tag: 'other',
    });
    expect(initialOther).toMatchObject({
      isNewVote: true,
      blockCount: 0,
      dominantTag: 'other',
    });

    const upgraded = await postWithIp('/v1/blocks/report', ip, {
      targetUid: '610401',
      reporterUidHash: 'm2_s4_rep1_hash',
      reporterAccountAgeDays: 365,
      tag: 'scam',
    });
    expect(upgraded).toMatchObject({
      isNewVote: false,
      blockCount: 1,
      dominantTag: 'scam',
    });

    const reportCount1 = await db
      .prepare('SELECT COUNT(*) AS cnt FROM block_reports WHERE target_uid = ?')
      .bind('610401')
      .first<{ cnt: number }>();
    expect(Number(reportCount1?.cnt ?? 0)).toBe(1);

    // Attempting to overwrite with 'other', omitted tag, unrecognized 'reply_spam', or batch-import MUST NOT downgrade 'scam'
    const retryOther = await postWithIp('/v1/blocks/report', ip, {
      targetUid: '610401',
      reporterUidHash: 'm2_s4_rep1_hash',
      reporterAccountAgeDays: 365,
      tag: 'other',
    });
    expect(retryOther).toMatchObject({
      isNewVote: false,
      blockCount: 1,
      dominantTag: 'scam',
    });

    const retryOmitted = await postWithIp('/v1/blocks/report', ip, {
      targetUid: '610401',
      reporterUidHash: 'm2_s4_rep1_hash',
      reporterAccountAgeDays: 365,
    });
    expect(retryOmitted).toMatchObject({
      isNewVote: false,
      blockCount: 1,
      dominantTag: 'scam',
    });

    const retryUnknownTag = await postWithIp('/v1/blocks/report', ip, {
      targetUid: '610401',
      reporterUidHash: 'm2_s4_rep1_hash',
      reporterAccountAgeDays: 365,
      tag: 'reply_spam',
    });
    expect(retryUnknownTag).toMatchObject({
      countedPublicly: true,
      isNewVote: false,
      blockCount: 1,
      dominantTag: 'scam',
    });

    const sameReporterBatch = await postWithIp('/v1/blocks/batch-import', ip, {
      targetUids: ['610401'],
      reporterUidHash: 'm2_s4_rep1_hash',
      reporterAccountAgeDays: 365,
    });
    expect(sameReporterBatch.importedCount).toBe(0);

    // 2nd independent reporter batch-imports 'other' first, then upgrades to 'scam'
    const ip2 = '198.51.14.2';
    const rep2Batch = await postWithIp('/v1/blocks/batch-import', ip2, {
      targetUids: ['610401'],
      reporterUidHash: 'm2_s4_rep2_hash',
      reporterAccountAgeDays: 365,
    });
    expect(rep2Batch.importedCount).toBe(1);
    expect((await fetchFreshSnapshot()).counts['610401']).toBeUndefined();

    const rep2Upgrade = await postWithIp('/v1/blocks/report', ip2, {
      targetUid: '610401',
      reporterUidHash: 'm2_s4_rep2_hash',
      reporterAccountAgeDays: 365,
      tag: 'scam',
    });
    expect(rep2Upgrade).toMatchObject({
      isNewVote: false,
      blockCount: 2,
      dominantTag: 'scam',
    });

    const reportCount2 = await db
      .prepare('SELECT COUNT(*) AS cnt FROM block_reports WHERE target_uid = ?')
      .bind('610401')
      .first<{ cnt: number }>();
    expect(Number(reportCount2?.cnt ?? 0)).toBe(2);

    const snap = await fetchFreshSnapshot();
    expect(snap.counts['610401']).toEqual({ c: 2, t: 'scam' });
  });

  it('removes target from rebuilt/cached snapshot and activeCrowdBlocked when /v1/blocks/unreport drops objective_count from 2 to 1 while 2 "other" votes remain', async () => {
    const otherVoters = [
      { ip: '198.51.15.1', hash: 'm2_s5_oth1_hash' },
      { ip: '198.51.15.2', hash: 'm2_s5_oth2_hash' },
    ];
    for (const v of otherVoters) {
      await postWithIp('/v1/blocks/report', v.ip, {
        targetUid: '610501',
        reporterUidHash: v.hash,
        reporterAccountAgeDays: 365,
        tag: 'other',
      });
    }
    const scamVoters = [
      { ip: '198.51.15.3', hash: 'm2_s5_scm1_hash' },
      { ip: '198.51.15.4', hash: 'm2_s5_scm2_hash' },
    ];
    for (const v of scamVoters) {
      await postWithIp('/v1/blocks/report', v.ip, {
        targetUid: '610501',
        reporterUidHash: v.hash,
        reporterAccountAgeDays: 365,
        tag: 'scam',
      });
    }

    const activeSnap = await fetchFreshSnapshot();
    expect(activeSnap.counts['610501']).toEqual({ c: 2, t: 'scam' });
    const statsActive = await fetchStats();

    const unreported = await postWithIp('/v1/blocks/unreport', '198.51.15.4', {
      targetUid: '610501',
      reporterUidHash: 'm2_s5_scm2_hash',
    });
    expect(unreported).toEqual({ ok: true });

    const rowAfter = await db
      .prepare(
        'SELECT block_count, scam_count, dominant_tag FROM account_reputation WHERE target_uid = ?'
      )
      .bind('610501')
      .first();
    expect(rowAfter).toEqual({
      block_count: 3,
      scam_count: 1,
      dominant_tag: 'scam',
    });

    const rebuiltSnap = await fetchFreshSnapshot();
    expect(rebuiltSnap.counts['610501']).toBeUndefined();
    const cachedSnap = await fetchCachedSnapshot();
    expect(cachedSnap.counts['610501']).toBeUndefined();

    const statsAfter = await fetchStats();
    expect(statsAfter.activeCrowdBlocked).toBe(
      statsActive.activeCrowdBlocked - 1
    );
    expect(statsAfter.totalFlaggedAccounts).toBe(
      statsActive.totalFlaggedAccounts
    );
    expect(statsAfter.totalVotes).toBe(statsActive.totalVotes - 1);
  });

  it('verifies all 5 objective tags (spam, nsfw, scam, ad, bot), deterministic alphabetical tie-breaking, and SQL ground-truth parity on /v1/stats', async () => {
    const statsBefore = await fetchStats();
    const objectiveTags: Array<Exclude<BlockReasonTag, 'other'>> = [
      'spam',
      'nsfw',
      'scam',
      'ad',
      'bot',
    ];

    for (let idx = 0; idx < objectiveTags.length; idx++) {
      const tag = objectiveTags[idx]!;
      const uid = `61060${idx + 1}`;
      const r1 = await postWithIp('/v1/blocks/report', `198.51.16.${idx * 3 + 1}`, {
        targetUid: uid,
        reporterUidHash: `m2_s6_${tag}_1_h`,
        reporterAccountAgeDays: 365,
        tag,
      });
      expect(r1.blockCount).toBe(1);

      const ro = await postWithIp('/v1/blocks/report', `198.51.16.${idx * 3 + 2}`, {
        targetUid: uid,
        reporterUidHash: `m2_s6_${tag}_o_h`,
        reporterAccountAgeDays: 365,
        tag: 'other',
      });
      expect(ro.blockCount).toBe(1);
      expect(ro.dominantTag).toBe(tag);

      const r2 = await postWithIp('/v1/blocks/report', `198.51.16.${idx * 3 + 3}`, {
        targetUid: uid,
        reporterUidHash: `m2_s6_${tag}_2_h`,
        reporterAccountAgeDays: 365,
        tag,
      });
      expect(r2.blockCount).toBe(2);
      expect(r2.dominantTag).toBe(tag);
    }

    // Deterministic alphabetical tie-breaking: 1 'spam' + 1 'ad' + 2 'other' -> { c: 2, t: 'ad' }
    await postWithIp('/v1/blocks/report', '198.51.16.41', {
      targetUid: '610606',
      reporterUidHash: 'm2_s6_tie_spm_h',
      reporterAccountAgeDays: 365,
      tag: 'spam',
    });
    await postWithIp('/v1/blocks/report', '198.51.16.42', {
      targetUid: '610606',
      reporterUidHash: 'm2_s6_tie_ad_h',
      reporterAccountAgeDays: 365,
      tag: 'ad',
    });
    await postWithIp('/v1/blocks/report', '198.51.16.43', {
      targetUid: '610606',
      reporterUidHash: 'm2_s6_tie_ot1_h',
      reporterAccountAgeDays: 365,
      tag: 'other',
    });
    const tieRes = await postWithIp('/v1/blocks/report', '198.51.16.44', {
      targetUid: '610606',
      reporterUidHash: 'm2_s6_tie_ot2_h',
      reporterAccountAgeDays: 365,
      tag: 'other',
    });
    expect(tieRes.blockCount).toBe(2);
    expect(tieRes.dominantTag).toBe('ad');

    const snap = await fetchFreshSnapshot();
    for (let idx = 0; idx < objectiveTags.length; idx++) {
      const tag = objectiveTags[idx]!;
      const uid = `61060${idx + 1}`;
      expect(snap.counts[uid]).toEqual({ c: 2, t: tag });
    }
    expect(snap.counts['610606']).toEqual({ c: 2, t: 'ad' });

    const statsAfter = await fetchStats();
    expect(statsAfter.activeCrowdBlocked).toBe(
      statsBefore.activeCrowdBlocked + 6
    );
    expect(statsAfter.totalFlaggedAccounts).toBe(
      statsBefore.totalFlaggedAccounts + 6
    );
    expect(statsAfter.totalVotes).toBe(statsBefore.totalVotes + 19);

    const sqlActive2 = await db
      .prepare(
        'SELECT COUNT(*) AS cnt FROM account_reputation WHERE (spam_count + nsfw_count + scam_count + ad_count + bot_count) >= 2'
      )
      .first<{ cnt: number }>();
    expect(statsAfter.activeCrowdBlocked).toBe(Number(sqlActive2?.cnt ?? 0));

    const statsMin3 = await fetchStats({ MIN_SNAPSHOT_BLOCK_COUNT: '3' });
    const sqlActive3 = await db
      .prepare(
        'SELECT COUNT(*) AS cnt FROM account_reputation WHERE (spam_count + nsfw_count + scam_count + ad_count + bot_count) >= 3'
      )
      .first<{ cnt: number }>();
    expect(statsMin3.activeCrowdBlocked).toBe(Number(sqlActive3?.cnt ?? 0));
  });

  it('preserves high-follower protection (p: true at >= 50,000 vs 49,999 boundary) without letting subjective "other" votes defeat the 5x engine threshold', async () => {
    expect(HIGH_FOLLOWER_PROTECT_THRESHOLD).toBe(50_000);

    // (a) High-follower creator with 5 pure 'other' reports
    for (let i = 1; i <= 5; i++) {
      const res = await postWithIp('/v1/blocks/report', `198.51.17.${i}`, {
        targetUid: '610701',
        targetFollowersCount: 60_000,
        reporterUidHash: `m2_s7a_r0${i}_hash`,
        reporterAccountAgeDays: 365,
        tag: 'other',
      });
      expect(res.highFollowerProtected).toBe(true);
      expect(res.blockCount).toBe(0);
    }

    // (b) High-follower creator with 3 'bot' + 12 'other' = 15 raw votes
    for (let i = 1; i <= 15; i++) {
      const seq = String(i).padStart(2, '0');
      const tag: BlockReasonTag = i <= 3 ? 'bot' : 'other';
      const res = await postWithIp('/v1/blocks/report', `198.51.17.${20 + i}`, {
        targetUid: '610702',
        targetFollowersCount: 60_000,
        reporterUidHash: `m2_s7b_r${seq}_hash`,
        reporterAccountAgeDays: 365,
        tag,
      });
      expect(res.highFollowerProtected).toBe(true);
      expect(res.blockCount).toBe(Math.min(i, 3));
      expect(res.dominantTag).toBe('bot');
    }

    // (c) Boundary account at 49,999 followers (< 50,000) with 2 'bot' votes
    for (let i = 1; i <= 2; i++) {
      const res = await postWithIp('/v1/blocks/report', `198.51.17.${60 + i}`, {
        targetUid: '610703',
        targetFollowersCount: 49_999,
        reporterUidHash: `m2_s7c_r0${i}_hash`,
        reporterAccountAgeDays: 365,
        tag: 'bot',
      });
      expect(res.highFollowerProtected).toBe(false);
      expect(res.blockCount).toBe(i);
    }

    const snap = await fetchFreshSnapshot();
    expect(snap.counts['610701']).toBeUndefined();
    expect(snap.counts['610702']).toEqual({ c: 3, t: 'bot', p: true });
    expect(snap.counts['610703']).toEqual({ c: 2, t: 'bot' });
    expect(snap.counts['610703']?.p).toBeUndefined();

    // End-to-end verification with shared engine: standard preset minBlockCount=3 * 5 = 15 required
    const standardConfig = createDefaultConfig();
    const highFollowerDecision = evaluateTweet(
      makeSampleTweet('610702', 60_000),
      standardConfig,
      snap
    );
    expect(highFollowerDecision.blocked).toBe(false);
  });

  it('rejects malformed JSON primitives/arrays and scalar object-coercion with HTTP 400 and isolates corrupt manual D1 account_reputation rows', async () => {
    const ip = '198.51.100.18';

    // Part A: Non-object JSON bodies (null, array, string, number, broken JSON) must return 400, never 500
    const badRawBodies = ['null', '[]', '"string_body"', '12345', '{broken'];
    for (const pathname of [
      '/v1/blocks/report',
      '/v1/blocks/unreport',
      '/v1/blocks/batch-import',
    ]) {
      for (const raw of badRawBodies) {
        const res = await requestWorker(pathname, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'CF-Connecting-IP': ip,
          },
          body: raw,
        });
        expect(res.status).toBe(400);
        const errBody = (await res.json()) as { ok: boolean; error: string };
        expect(errBody).toEqual({ ok: false, error: 'invalid_json' });
      }
    }

    // Part B: Scalar object/array coercion attacks
    const arrayTargetReport = await requestWorker('/v1/blocks/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({
        targetUid: [610801],
        reporterUidHash: 'm2_s8_coer1_hash',
        reporterAccountAgeDays: 365,
        tag: 'spam',
      }),
    });
    expect(arrayTargetReport.status).toBe(400);

    const arrayHashReport = await requestWorker('/v1/blocks/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({
        targetUid: '610801',
        reporterUidHash: ['m2_s8_coer1_hash'],
        reporterAccountAgeDays: 365,
        tag: 'spam',
      }),
    });
    expect(arrayHashReport.status).toBe(400);

    const arrayTargetUnreport = await requestWorker('/v1/blocks/unreport', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({
        targetUid: [610801],
        reporterUidHash: 'm2_s8_coer1_hash',
      }),
    });
    expect(arrayTargetUnreport.status).toBe(400);

    const coercedBatch = await postWithIp('/v1/blocks/batch-import', ip, {
      targetUids: [[610802], { uid: '610803' }],
      reporterUidHash: 'm2_s8_coer2_hash',
      reporterAccountAgeDays: 365,
    });
    expect(coercedBatch).toEqual({
      ok: true,
      countedPublicly: true,
      importedCount: 0,
    });

    // Float followers sanitization on /v1/blocks/report
    await postWithIp('/v1/blocks/report', '198.51.18.1', {
      targetUid: '610804',
      targetFollowersCount: 50_000.9,
      reporterUidHash: 'm2_s8_flw1_hash',
      reporterAccountAgeDays: 365,
      tag: 'ad',
    });
    await postWithIp('/v1/blocks/report', '198.51.18.2', {
      targetUid: '610804',
      targetFollowersCount: -999,
      reporterUidHash: 'm2_s8_flw2_hash',
      reporterAccountAgeDays: 365,
      tag: 'ad',
    });
    const flwRow = await db
      .prepare('SELECT followers_count FROM account_reputation WHERE target_uid = ?')
      .bind('610804')
      .first<{ followers_count: number }>();
    expect(flwRow?.followers_count).toBe(50_000);
    expect(Number.isSafeInteger(flwRow?.followers_count)).toBe(true);

    // Part C: Corrupt manual D1 account_reputation rows must never poison /v1/snapshot.json
    const corruptUids = [
      'corrupt-non-digit',
      '__proto__',
      '610891',
      '610892',
    ];
    try {
      await db.batch([
        db
          .prepare(
            `INSERT OR REPLACE INTO account_reputation
             (target_uid, followers_count, block_count, spam_count, nsfw_count, scam_count, ad_count, bot_count, dominant_tag, updated_at)
             VALUES (?, 0, 5, 5, 0, 0, 0, 0, 'spam', 1700000000000)`
          )
          .bind('corrupt-non-digit'),
        db
          .prepare(
            `INSERT OR REPLACE INTO account_reputation
             (target_uid, followers_count, block_count, spam_count, nsfw_count, scam_count, ad_count, bot_count, dominant_tag, updated_at)
             VALUES (?, 0, 5, 5, 0, 0, 0, 0, 'spam', 1700000000000)`
          )
          .bind('__proto__'),
        db
          .prepare(
            `INSERT OR REPLACE INTO account_reputation
             (target_uid, followers_count, block_count, spam_count, nsfw_count, scam_count, ad_count, bot_count, dominant_tag, updated_at)
             VALUES ('610891', 100, 2, 0, 0, 1, 1, 0, 'other', 1700000000000)`
          ),
        db
          .prepare(
            `INSERT OR REPLACE INTO account_reputation
             (target_uid, followers_count, block_count, spam_count, nsfw_count, scam_count, ad_count, bot_count, dominant_tag, updated_at)
             VALUES ('610892', -50, 2, 2.8, 0, 0, 0, 0, 'bogus_tag', 1700000000000)`
          ),
      ]);

      const snap = await fetchFreshSnapshot();
      expect(
        Object.prototype.hasOwnProperty.call(snap.counts, 'corrupt-non-digit')
      ).toBe(false);
      expect(
        Object.prototype.hasOwnProperty.call(snap.counts, '__proto__')
      ).toBe(false);
      expect('c' in ({} as Record<string, unknown>)).toBe(false);

      expect(snap.counts['610891']).toEqual({ c: 2, t: 'ad' });
      expect(snap.counts['610892']).toEqual({ c: 2, t: 'spam' });
      expect(snap.counts['610892']?.p).toBeUndefined();
      expect(snap.counts['610804']).toEqual({ c: 2, t: 'ad', p: true });

      const validObjSet = new Set(['ad', 'bot', 'nsfw', 'scam', 'spam']);
      for (const [uid, entry] of Object.entries(snap.counts)) {
        expect(/^\d{1,25}$/.test(uid)).toBe(true);
        expect(Number.isSafeInteger(entry.c)).toBe(true);
        expect(entry.c).toBeGreaterThanOrEqual(2);
        expect(validObjSet.has(entry.t ?? '')).toBe(true);
      }
    } finally {
      for (const uid of corruptUids) {
        await db
          .prepare('DELETE FROM account_reputation WHERE target_uid = ?')
          .bind(uid)
          .run();
      }
      await fetchFreshSnapshot();
    }
  });

  it('compiles v0.4.0 exclude_words and pack_category from D1 cloud_keywords into snapshot and merges built-in excludeWords', async () => {
    try {
      await db.batch([
        db.prepare(
          `INSERT OR REPLACE INTO cloud_keywords
           (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group, exclude_words, pack_category)
           VALUES ('cloud-cliche-trivia-1', '(冷知识)', 1, '["text"]', 0, 20000, 'builtin override', 1, 1700000000000, 'zh', '["国家地理冷知识"]', 'cliche')`
        ),
        db.prepare(
          `INSERT OR REPLACE INTO cloud_keywords
           (id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, updated_at, lang_group, exclude_words, pack_category)
           VALUES ('hotfix-v040-cliche', '(逆天套话测试)', 1, '["text"]', 0, 20000, 'dynamic cliche rule', 1, 1700000000000, 'zh', '["正当引用逆天套话测试"]', 'cliche')`
        ),
      ]);

      const snap = await fetchFreshSnapshot();
      const builtinRule = snap.cloudKeywords.find(
        (k) => k.id === 'cloud-cliche-trivia-1'
      );
      expect(builtinRule?.excludeWords).toContain('国家地理冷知识');
      expect(builtinRule?.packCategory).toBe('cliche');

      const dynamicRule = snap.cloudKeywords.find(
        (k) => k.id === 'hotfix-v040-cliche'
      );
      expect(dynamicRule).toMatchObject({
        id: 'hotfix-v040-cliche',
        langGroup: 'zh',
        packCategory: 'cliche',
        excludeWords: ['正当引用逆天套话测试'],
      });
    } finally {
      await db
        .prepare(
          "DELETE FROM cloud_keywords WHERE id IN ('cloud-cliche-trivia-1', 'hotfix-v040-cliche')"
        )
        .run();
      await fetchFreshSnapshot();
    }
  });

  it('aggregates v0.5.0 structured crowd verdict tags, enforces impersonation consensus thresholds, and blocks reverse burner framing', async () => {
    const fakeCloneUid = '1860000000000009999';
    const realVitalikUid = '295218901';
    const freshBurnerUid = String(
      ((BigInt(Date.now()) - 1288834974657n) << 22n) + 123n
    );

    try {
      // 1st vote for impersonation: counted in objective count, but imp consensus requires >= 2 independent voters
      const v1 = await postWithIp('/v1/verdicts/report', '198.51.55.1', {
        targetUid: fakeCloneUid,
        targetScreenName: 'VitalikButer1n',
        targetFollowersCount: 25,
        tag: 'impersonation',
        impersonatedUid: realVitalikUid,
        impersonatedScreenName: 'VitalikButerin',
        impersonatedFollowersCount: 5_500_000,
        reporterUidHash: 'v050_voter_hash_01',
        reporterAccountAgeDays: 400,
      });
      expect(v1.ok).toBe(true);
      expect(v1.countedPublicly).toBe(true);

      // 2nd vote adds ai_slop -> reaches minCount=2 so account enters snapshot, still only 1 impersonation vote so imp is undefined!
      await postWithIp('/v1/verdicts/report', '198.51.55.2', {
        targetUid: fakeCloneUid,
        targetFollowersCount: 25,
        tag: 'ai_slop',
        reporterUidHash: 'v050_voter_hash_02',
        reporterAccountAgeDays: 365,
      });

      let snap = await fetchFreshSnapshot();
      expect(snap.counts[fakeCloneUid]).toBeDefined();
      expect(snap.counts[fakeCloneUid]?.c).toBe(2);
      expect(snap.counts[fakeCloneUid]?.tags).toEqual({
        impersonation: 1,
        ai_slop: 1,
      });
      expect(snap.counts[fakeCloneUid]?.imp).toBeUndefined();

      // 3rd independent voter confirms impersonation of VitalikButerin -> consensus reached (imp.c === 2)!
      await postWithIp('/v1/blocks/report', '198.51.55.3', {
        targetUid: fakeCloneUid,
        targetFollowersCount: 25,
        tag: 'impersonation',
        impersonatedUid: realVitalikUid,
        impersonatedScreenName: 'VitalikButerin',
        reporterUidHash: 'v050_voter_hash_03',
        reporterAccountAgeDays: 500,
      });

      snap = await fetchFreshSnapshot();
      expect(snap.counts[fakeCloneUid]).toEqual({
        c: 3,
        t: 'impersonation',
        tags: {
          impersonation: 2,
          ai_slop: 1,
        },
        imp: {
          u: realVitalikUid,
          h: 'VitalikButerin',
          c: 2,
        },
      });

      // Reverse framing attack: accusing 2011 veteran realVitalikUid of impersonating a brand-new burner Snowflake UID
      await postWithIp('/v1/verdicts/report', '198.51.55.4', {
        targetUid: realVitalikUid,
        targetFollowersCount: 5_500_000,
        tag: 'impersonation',
        impersonatedUid: freshBurnerUid,
        impersonatedScreenName: 'my_new_burner',
        impersonatedFollowersCount: 5,
        reporterUidHash: 'v050_attacker_01',
        reporterAccountAgeDays: 120,
      });
      await postWithIp('/v1/verdicts/report', '198.51.55.5', {
        targetUid: realVitalikUid,
        targetFollowersCount: 5_500_000,
        tag: 'impersonation',
        impersonatedUid: freshBurnerUid,
        impersonatedScreenName: 'my_new_burner',
        impersonatedFollowersCount: 5,
        reporterUidHash: 'v050_attacker_02',
        reporterAccountAgeDays: 120,
      });

      snap = await fetchFreshSnapshot();
      expect(snap.counts[realVitalikUid]?.imp).toBeUndefined();
    } finally {
      await db.batch([
        db
          .prepare('DELETE FROM block_reports WHERE target_uid IN (?, ?)')
          .bind(fakeCloneUid, realVitalikUid),
        db
          .prepare('DELETE FROM account_reputation WHERE target_uid IN (?, ?)')
          .bind(fakeCloneUid, realVitalikUid),
      ]);
      await fetchFreshSnapshot();
    }
  });
});

describe('atomic rate limiting', () => {
  const reportOnce = (ip: string, i: number, limit: string) =>
    requestWorker(
      '/v1/blocks/report',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': ip,
        },
        body: JSON.stringify({
          targetUid: '770900',
          reporterUidHash: `atomic_rl_hash_${i}_aaaa`,
          reporterAccountAgeDays: 100,
        }),
      },
      { IP_REPORT_LIMIT_PER_HOUR: limit }
    );

  it('never lets concurrent requests overshoot the per-IP limit', async () => {
    const ip = '198.51.100.240';
    const statuses = (
      await Promise.all(
        Array.from({ length: 12 }, (_, i) => reportOnce(ip, i, '3'))
      )
    ).map((res) => res.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(3);
    expect(statuses.filter((s) => s === 429)).toHaveLength(9);
    const row = await db
      .prepare('SELECT request_count FROM rate_limits WHERE actor_key = ?')
      .bind(`report_ip:${ip}`)
      .first<{ request_count: number }>();
    // Rejected requests stop growing the counter at limit + 1.
    expect(row?.request_count).toBe(4);
  });

  it('starts a fresh window once the previous one has expired', async () => {
    const ip = '198.51.100.241';
    for (let i = 0; i < 2; i++) {
      expect((await reportOnce(ip, i, '2')).status).toBe(200);
    }
    expect((await reportOnce(ip, 2, '2')).status).toBe(429);
    await db
      .prepare(
        'UPDATE rate_limits SET window_start = window_start - 3600001 WHERE actor_key = ?'
      )
      .bind(`report_ip:${ip}`)
      .run();
    expect((await reportOnce(ip, 3, '2')).status).toBe(200);
    const row = await db
      .prepare('SELECT request_count FROM rate_limits WHERE actor_key = ?')
      .bind(`report_ip:${ip}`)
      .first<{ request_count: number }>();
    expect(row?.request_count).toBe(1);
  });
});

describe('anti-Sybil network-origin & ASN diversity hardening (Issue #6)', () => {
  const reportFrom = async (
    ip: string,
    body: Record<string, unknown>,
    overrides?: TestEnvOverrides
  ) => {
    const res = await requestWorker(
      '/v1/blocks/report',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': ip,
        },
        body: JSON.stringify(body),
      },
      overrides
    );
    expect(res.status).toBe(200);
    return res.json() as Promise<Record<string, unknown>>;
  };

  it('normalizes IPv4, IPv4-mapped IPv6, and IPv6 /48 prefixes canonically without storing raw IPs', async () => {
    expect(normalizeIpToNetworkBucket('203.0.113.5')).toBe('v4:203.0.113.5');
    expect(normalizeIpToNetworkBucket('203.0.113.5:54321')).toBe('v4:203.0.113.5');
    expect(normalizeIpToNetworkBucket('::ffff:203.0.113.5')).toBe('v4:203.0.113.5');
    expect(normalizeIpToNetworkBucket('::FFFF:cb00:7105')).toBe('v4:203.0.113.5');
    expect(normalizeIpToNetworkBucket('2001:db8:abcd:0001::1')).toBe(
      'v6:2001:0db8:abcd::/48'
    );
    expect(normalizeIpToNetworkBucket('2001:0DB8:ABCD:ffff:1234::99')).toBe(
      'v6:2001:0db8:abcd::/48'
    );
    expect(normalizeIpToNetworkBucket('[2001:db8:abcd:2::7]:443')).toBe(
      'v6:2001:0db8:abcd::/48'
    );

    const h1 = await computeReporterNetHash('203.0.113.5', 'keepxclean.com');
    const h2 = await computeReporterNetHash('::ffff:203.0.113.5', 'keepxclean.com');
    const h3 = await computeReporterNetHash('203.0.113.6', 'keepxclean.com');
    expect(h1).toHaveLength(32);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).not.toContain('203.0.113.5');
  });

  it('blocks rotating fake reporterUidHashes from the same IPv4, IPv4-mapped IPv6, or IPv6 /48 prefix', async () => {
    const uidV4 = '9906001';
    const uidV6 = '9906002';
    try {
      const r1 = await reportFrom('198.51.200.10', {
        targetUid: uidV4,
        reporterUidHash: 'sybil_v4_hash_01',
        reporterAccountAgeDays: 365,
        tag: 'spam',
      });
      expect(r1).toMatchObject({ countedPublicly: true, isNewVote: true, blockCount: 1 });

      // Rotating hashes on same IPv4 and IPv4-mapped IPv6 must all be rejected from consensus
      for (const [ip, hash] of [
        ['198.51.200.10', 'sybil_v4_hash_02'],
        ['198.51.200.10', 'sybil_v4_hash_03'],
        ['::ffff:198.51.200.10', 'sybil_v4_mapped_04'],
      ] as const) {
        const dup = await reportFrom(ip, {
          targetUid: uidV4,
          reporterUidHash: hash,
          reporterAccountAgeDays: 365,
          tag: 'scam',
        });
        expect(dup).toMatchObject({
          ok: true,
          countedPublicly: false,
          isNewVote: false,
          reason: 'network_already_voted',
          blockCount: 1,
          dominantTag: 'spam',
        });
      }

      // Rotating IPv6 addresses inside the same /48 prefix must collapse to 1 vote
      const v6First = await reportFrom('2001:db8:cafe:0001::1', {
        targetUid: uidV6,
        reporterUidHash: 'sybil_v6_hash_01',
        reporterAccountAgeDays: 365,
        tag: 'bot',
      });
      expect(v6First).toMatchObject({ countedPublicly: true, blockCount: 1 });

      for (let i = 2; i <= 5; i++) {
        const v6Dup = await reportFrom(`2001:db8:cafe:${i}000::${i}`, {
          targetUid: uidV6,
          reporterUidHash: `sybil_v6_hash_0${i}`,
          reporterAccountAgeDays: 365,
          tag: 'bot',
        });
        expect(v6Dup).toMatchObject({
          countedPublicly: false,
          reason: 'network_already_voted',
          blockCount: 1,
        });
      }

      // Verify raw IP is never stored and no Sybil rows bloated block_reports
      const rows = await db
        .prepare('SELECT reporter_net_hash FROM block_reports WHERE target_uid IN (?, ?)')
        .bind(uidV4, uidV6)
        .all<{ reporter_net_hash: string }>();
      expect(rows.results).toHaveLength(2);
      for (const row of rows.results ?? []) {
        expect(row.reporter_net_hash).toMatch(/^[0-9a-f]{32}$/);
      }

      const snapRes = await requestWorker('/v1/snapshot.json?fresh=1', {
        headers: { 'CF-Connecting-IP': '198.51.200.250' },
      });
      const snap = (await snapRes.json()) as CrowdBlockSnapshot;
      expect(snap.counts[uidV4]).toBeUndefined();
      expect(snap.counts[uidV6]).toBeUndefined();
    } finally {
      await db.batch([
        db.prepare('DELETE FROM block_reports WHERE target_uid IN (?, ?)').bind(uidV4, uidV6),
        db.prepare('DELETE FROM account_reputation WHERE target_uid IN (?, ?)').bind(uidV4, uidV6),
      ]);
    }
  });

  it('enforces per-ASN vote caps and multi-ASN snapshot diversity against multi-IP single-provider VPS farms', async () => {
    const uidSameAsn = '9906003';
    const uidMultiAsn = '9906004';
    try {
      // Attacker uses 4 distinct IPv4 addresses all inside DigitalOcean AS14061
      const v1 = await reportFrom(
        '198.51.201.1',
        { targetUid: uidSameAsn, reporterUidHash: 'vps_asn_hash_01', reporterAccountAgeDays: 400, tag: 'spam' },
        { cfAsn: 14061 }
      );
      expect(v1).toMatchObject({ countedPublicly: true, blockCount: 1 });

      const v2 = await reportFrom(
        '198.51.201.2',
        { targetUid: uidSameAsn, reporterUidHash: 'vps_asn_hash_02', reporterAccountAgeDays: 400, tag: 'spam' },
        { cfAsn: 14061 }
      );
      expect(v2).toMatchObject({ countedPublicly: true, blockCount: 2 });

      // 3rd & 4th IPs on the same ASN hit MAX_VOTES_PER_ASN (default 2)
      const v3 = await reportFrom(
        '198.51.201.3',
        { targetUid: uidSameAsn, reporterUidHash: 'vps_asn_hash_03', reporterAccountAgeDays: 400, tag: 'spam' },
        { cfAsn: 14061 }
      );
      expect(v3).toMatchObject({
        countedPublicly: false,
        isNewVote: false,
        reason: 'asn_vote_cap_reached',
        blockCount: 2,
      });

      // Even though blockCount reached 2, distinct_asn_count is 1 < MIN_SNAPSHOT_DISTINCT_ASNS (2),
      // so the target MUST stay excluded from /v1/snapshot.json!
      const snapBeforeRes = await requestWorker('/v1/snapshot.json?fresh=1', {
        headers: { 'CF-Connecting-IP': '198.51.201.250' },
      });
      const snapBefore = (await snapBeforeRes.json()) as CrowdBlockSnapshot;
      expect(snapBefore.counts[uidSameAsn]).toBeUndefined();

      // Independent reporters across 2 distinct ASNs (AS7922 + AS7018) DO enter the snapshot
      await reportFrom(
        '198.51.202.1',
        { targetUid: uidMultiAsn, reporterUidHash: 'isp_a_hash_01', reporterAccountAgeDays: 400, tag: 'scam' },
        { cfAsn: 7922 }
      );
      await reportFrom(
        '198.51.202.2',
        { targetUid: uidMultiAsn, reporterUidHash: 'isp_b_hash_02', reporterAccountAgeDays: 400, tag: 'scam' },
        { cfAsn: 7018 }
      );

      const snapAfterRes = await requestWorker('/v1/snapshot.json?fresh=1', {
        headers: { 'CF-Connecting-IP': '198.51.202.250' },
      });
      const snapAfter = (await snapAfterRes.json()) as CrowdBlockSnapshot;
      expect(snapAfter.counts[uidSameAsn]).toBeUndefined();
      expect(snapAfter.counts[uidMultiAsn]).toEqual({ c: 2, t: 'scam' });

      // Once a legitimate reporter on a 2nd ASN also reports uidSameAsn, it enters the snapshot with capped count = 3
      const crossAsn = await reportFrom(
        '198.51.201.99',
        { targetUid: uidSameAsn, reporterUidHash: 'real_isp_hash_01', reporterAccountAgeDays: 400, tag: 'spam' },
        { cfAsn: 7922 }
      );
      expect(crossAsn).toMatchObject({ countedPublicly: true, blockCount: 3 });

      const snapFinalRes = await requestWorker('/v1/snapshot.json?fresh=1', {
        headers: { 'CF-Connecting-IP': '198.51.202.251' },
      });
      const snapFinal = (await snapFinalRes.json()) as CrowdBlockSnapshot;
      expect(snapFinal.counts[uidSameAsn]).toEqual({ c: 3, t: 'spam' });
    } finally {
      await db.batch([
        db.prepare('DELETE FROM block_reports WHERE target_uid IN (?, ?)').bind(uidSameAsn, uidMultiAsn),
        db.prepare('DELETE FROM account_reputation WHERE target_uid IN (?, ?)').bind(uidSameAsn, uidMultiAsn),
      ]);
    }
  });

  it('enforces network uniqueness even under concurrent same-IP bursts with distinct fake reporter hashes', async () => {
    const uid = '9906005';
    const uidOtherFirst = '9906006';
    try {
      await Promise.all(
        Array.from({ length: 6 }, (_, i) =>
          reportFrom('198.51.203.77', {
            targetUid: uid,
            reporterUidHash: `burst_same_ip_hash_${i}_xxxx`,
            reporterAccountAgeDays: 365,
            tag: 'scam',
          })
        )
      );
      const row = await db
        .prepare('SELECT block_count, scam_count FROM account_reputation WHERE target_uid = ?')
        .bind(uid)
        .first<{ block_count: number; scam_count: number }>();
      expect(row).toEqual({ block_count: 1, scam_count: 1 });

      // CR regression: when 'other' arrives first on an IP, one objective vote from the same IP
      // promotes the network slot, and a 3rd hash on the same IP is still rejected without row bloat.
      const ip = '198.51.203.88';
      await reportFrom(ip, {
        targetUid: uidOtherFirst,
        reporterUidHash: 'cr_other_first_01',
        reporterAccountAgeDays: 365,
        tag: 'other',
      });
      const promoted = await reportFrom(ip, {
        targetUid: uidOtherFirst,
        reporterUidHash: 'cr_obj_second_02',
        reporterAccountAgeDays: 365,
        tag: 'spam',
      });
      expect(promoted).toMatchObject({ countedPublicly: true, blockCount: 1, dominantTag: 'spam' });
      const thirdBlocked = await reportFrom(ip, {
        targetUid: uidOtherFirst,
        reporterUidHash: 'cr_sybil_third_03',
        reporterAccountAgeDays: 365,
        tag: 'scam',
      });
      expect(thirdBlocked).toMatchObject({
        countedPublicly: false,
        isNewVote: false,
        reason: 'network_already_voted',
        blockCount: 1,
        dominantTag: 'spam',
      });
      const rowCount = await db
        .prepare('SELECT COUNT(*) AS cnt FROM block_reports WHERE target_uid = ?')
        .bind(uidOtherFirst)
        .first<{ cnt: number }>();
      expect(Number(rowCount?.cnt ?? 0)).toBe(2);
    } finally {
      await db.batch([
        db.prepare('DELETE FROM block_reports WHERE target_uid IN (?, ?)').bind(uid, uidOtherFirst),
        db.prepare('DELETE FROM account_reputation WHERE target_uid IN (?, ?)').bind(uid, uidOtherFirst),
      ]);
    }
  });
});

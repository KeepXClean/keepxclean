import { aggregateAccount, DEFAULT_MAX_VOTES_PER_ASN } from './aggregation';
import {
  computeReporterNetHash,
  extractTrustedAsn,
  normalizeIpToNetworkBucket,
} from './network-origin';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import {
  DEFAULT_CLOUD_KEYWORDS,
  checkRegexSafety,
  deriveAccountAgeDaysFromRestId,
  HIGH_FOLLOWER_IMPERSONATION_VOTES,
  HIGH_FOLLOWER_PROTECT_THRESHOLD,
  isCloudKeywordLangGroup,
  isCloudKeywordPackCategory,
  MAX_KEYWORD_EXCLUDE_WORD_LENGTH,
  MAX_KEYWORD_EXCLUDE_WORDS,
  mergeCloudKeywords,
  MIN_IMPERSONATION_CONSENSUS_VOTES,
  MIN_REPORTER_ACCOUNT_AGE_DAYS,
  SITE_DOMAIN,
  type BatchBlockImportPayload,
  type BlockReasonTag,
  type BlockReportPayload,
  type CrowdAccountEntry,
  type CrowdBlockSnapshot,
  type KeywordMatchScope,
  type KeywordRuleItem,
  type ObjectiveBlockReasonTag,
} from '@keepxclean/shared';

export interface Env {
  DB: D1Database;
  SNAPSHOT_BUCKET?: R2Bucket;
  SITE_DOMAIN?: string;
  MIN_SNAPSHOT_BLOCK_COUNT?: string;
  MIN_SNAPSHOT_DISTINCT_ASNS?: string;
  MAX_VOTES_PER_ASN?: string;
  NETWORK_HASH_SALT?: string;
  IP_REPORT_LIMIT_PER_HOUR?: string;
  IP_BATCH_LIMIT_PER_HOUR?: string;
  D1_SNAPSHOT_CHUNK_SIZE?: string;
}

export { computeReporterNetHash, normalizeIpToNetworkBucket };

const VALID_TAGS: BlockReasonTag[] = [
  'spam',
  'nsfw',
  'scam',
  'ad',
  'bot',
  'impersonation',
  'ai_slop',
  'crypto_shill',
  'other',
];

const OBJECTIVE_TAGS: readonly ObjectiveBlockReasonTag[] = [
  'ad',
  'ai_slop',
  'bot',
  'crypto_shill',
  'impersonation',
  'nsfw',
  'scam',
  'spam',
];

const SNAPSHOT_R2_KEY = 'v1/snapshot.json';
const SNAPSHOT_CHUNK_PREFIX = 'v1/snapshot.json:part:';
const DEFAULT_D1_SNAPSHOT_CHUNK_SIZE = 512_000;
const RATE_LIMIT_WINDOW_MS = 3600_000;
const DEFAULT_IP_REPORT_LIMIT_PER_HOUR = 100;
const DEFAULT_ACTOR_REPORT_LIMIT_PER_HOUR = 80;
const DEFAULT_MIN_SNAPSHOT_DISTINCT_ASNS = 2;

interface ChunkedSnapshotManifest {
  __chunked: true;
  chunks: number;
}

const VALID_KEYWORD_SCOPES = new Set<KeywordMatchScope>([
  'text',
  'bio',
  'name',
  'url',
]);

const schemaInitPromises = new WeakMap<D1Database, Promise<void>>();

export function isDuplicateColumnError(error: unknown): boolean {
  const parts: string[] = [];
  const seen = new Set<object>();
  let current: unknown = error;
  let depth = 0;
  while (current !== undefined && current !== null && depth < 5) {
    if (typeof current === 'object') {
      if (seen.has(current)) break;
      seen.add(current);
      if (current instanceof Error) {
        parts.push(current.message);
        current = (current as Error & { cause?: unknown }).cause;
      } else {
        const record = current as { message?: unknown; cause?: unknown };
        if (typeof record.message === 'string') {
          parts.push(record.message);
        } else if (record.cause === undefined) {
          try {
            parts.push(String(current));
          } catch {
            // Ignore non-stringifiable null-prototype objects
          }
        }
        current = record.cause;
      }
    } else {
      parts.push(String(current));
      break;
    }
    depth += 1;
  }
  return /duplicate column name/i.test(parts.join(' '));
}

async function runEnsureSchema(db: D1Database): Promise<void> {
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS block_reports (
        target_uid TEXT NOT NULL,
        reporter_hash TEXT NOT NULL,
        tag TEXT NOT NULL DEFAULT 'other',
        weight INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL,
        impersonated_uid TEXT DEFAULT NULL,
        impersonated_handle TEXT DEFAULT NULL,
        reporter_net_hash TEXT DEFAULT NULL,
        reporter_asn INTEGER DEFAULT NULL,
        PRIMARY KEY (target_uid, reporter_hash)
      )
    `),
    db.prepare(`
      CREATE INDEX IF NOT EXISTS idx_block_reports_reporter
      ON block_reports(reporter_hash, created_at)
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS account_reputation (
        target_uid TEXT PRIMARY KEY,
        screen_name TEXT,
        display_name TEXT,
        followers_count INTEGER NOT NULL DEFAULT 0,
        block_count INTEGER NOT NULL DEFAULT 0,
        spam_count INTEGER NOT NULL DEFAULT 0,
        nsfw_count INTEGER NOT NULL DEFAULT 0,
        scam_count INTEGER NOT NULL DEFAULT 0,
        ad_count INTEGER NOT NULL DEFAULT 0,
        bot_count INTEGER NOT NULL DEFAULT 0,
        impersonation_count INTEGER NOT NULL DEFAULT 0,
        ai_slop_count INTEGER NOT NULL DEFAULT 0,
        crypto_shill_count INTEGER NOT NULL DEFAULT 0,
        dominant_tag TEXT NOT NULL DEFAULT 'other',
        top_impersonated_uid TEXT DEFAULT NULL,
        top_impersonated_handle TEXT DEFAULT NULL,
        top_impersonated_votes INTEGER NOT NULL DEFAULT 0,
        distinct_asn_count INTEGER NOT NULL DEFAULT 0,
        asn_tagged_objective_count INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE INDEX IF NOT EXISTS idx_account_reputation_block_count
      ON account_reputation(block_count DESC)
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS rate_limits (
        actor_key TEXT PRIMARY KEY,
        window_start INTEGER NOT NULL,
        request_count INTEGER NOT NULL DEFAULT 0
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS cloud_keywords (
        id TEXT PRIMARY KEY,
        pattern TEXT NOT NULL,
        is_regex INTEGER NOT NULL DEFAULT 1,
        scopes TEXT NOT NULL,
        only_in_replies INTEGER NOT NULL DEFAULT 0,
        max_followers_exempt INTEGER DEFAULT NULL,
        note TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        updated_at INTEGER NOT NULL,
        lang_group TEXT NOT NULL DEFAULT 'universal',
        exclude_words TEXT DEFAULT NULL,
        pack_category TEXT DEFAULT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS snapshot_cache (
        cache_key TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )
    `),
  ]);

  const tableInfo = await db
    .prepare('PRAGMA table_info(cloud_keywords)')
    .all<{ name: string }>();
  const existingCols = new Set(
    (tableInfo.results ?? []).map((col) => col.name)
  );
  const alterColumns: Array<[string, string]> = [
    [
      'lang_group',
      "ALTER TABLE cloud_keywords ADD COLUMN lang_group TEXT NOT NULL DEFAULT 'universal'",
    ],
    [
      'exclude_words',
      'ALTER TABLE cloud_keywords ADD COLUMN exclude_words TEXT DEFAULT NULL',
    ],
    [
      'pack_category',
      'ALTER TABLE cloud_keywords ADD COLUMN pack_category TEXT DEFAULT NULL',
    ],
  ];
  for (const [colName, ddl] of alterColumns) {
    if (!existingCols.has(colName)) {
      try {
        await db.prepare(ddl).run();
      } catch (error) {
        if (!isDuplicateColumnError(error)) {
          throw error;
        }
      }
    }
  }

  const ensureTableColumns = async (
    table: string,
    cols: Array<[string, string]>
  ) => {
    const info = await db
      .prepare(`PRAGMA table_info(${table})`)
      .all<{ name: string }>();
    const present = new Set((info.results ?? []).map((c) => c.name));
    for (const [colName, ddl] of cols) {
      if (!present.has(colName)) {
        try {
          await db.prepare(ddl).run();
        } catch (error) {
          if (!isDuplicateColumnError(error)) {
            throw error;
          }
        }
      }
    }
  };

  await ensureTableColumns('block_reports', [
    [
      'impersonated_uid',
      'ALTER TABLE block_reports ADD COLUMN impersonated_uid TEXT DEFAULT NULL',
    ],
    [
      'impersonated_handle',
      'ALTER TABLE block_reports ADD COLUMN impersonated_handle TEXT DEFAULT NULL',
    ],
    [
      'reporter_net_hash',
      'ALTER TABLE block_reports ADD COLUMN reporter_net_hash TEXT DEFAULT NULL',
    ],
    [
      'reporter_asn',
      'ALTER TABLE block_reports ADD COLUMN reporter_asn INTEGER DEFAULT NULL',
    ],
  ]);

  await db
    .prepare(
      'CREATE INDEX IF NOT EXISTS idx_block_reports_target_net ON block_reports(target_uid, reporter_net_hash)'
    )
    .run();

  await ensureTableColumns('account_reputation', [
    [
      'impersonation_count',
      'ALTER TABLE account_reputation ADD COLUMN impersonation_count INTEGER NOT NULL DEFAULT 0',
    ],
    [
      'ai_slop_count',
      'ALTER TABLE account_reputation ADD COLUMN ai_slop_count INTEGER NOT NULL DEFAULT 0',
    ],
    [
      'crypto_shill_count',
      'ALTER TABLE account_reputation ADD COLUMN crypto_shill_count INTEGER NOT NULL DEFAULT 0',
    ],
    [
      'top_impersonated_uid',
      'ALTER TABLE account_reputation ADD COLUMN top_impersonated_uid TEXT DEFAULT NULL',
    ],
    [
      'top_impersonated_handle',
      'ALTER TABLE account_reputation ADD COLUMN top_impersonated_handle TEXT DEFAULT NULL',
    ],
    [
      'top_impersonated_votes',
      'ALTER TABLE account_reputation ADD COLUMN top_impersonated_votes INTEGER NOT NULL DEFAULT 0',
    ],
    [
      'distinct_asn_count',
      'ALTER TABLE account_reputation ADD COLUMN distinct_asn_count INTEGER NOT NULL DEFAULT 0',
    ],
    [
      'asn_tagged_objective_count',
      'ALTER TABLE account_reputation ADD COLUMN asn_tagged_objective_count INTEGER NOT NULL DEFAULT 0',
    ],
  ]);
}

async function ensureSchema(db: D1Database): Promise<void> {
  const existing = schemaInitPromises.get(db);
  if (existing) return existing;
  const initPromise = runEnsureSchema(db).catch((error) => {
    schemaInitPromises.delete(db);
    throw error;
  });
  schemaInitPromises.set(db, initPromise);
  return initPromise;
}

async function checkRateLimit(
  db: D1Database,
  actorKey: string,
  maxPerHour: number,
  now = Date.now()
): Promise<boolean> {
  // Single atomic upsert: read-then-write in separate statements let
  // concurrent requests all observe the same count and overshoot the limit.
  // SET expressions see the pre-update row, so both CASEs test the old window.
  // The counter is capped at maxPerHour + 1 so rejected requests stop growing it.
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (actor_key, window_start, request_count)
       VALUES (?1, ?2, 1)
       ON CONFLICT(actor_key) DO UPDATE SET
         window_start = CASE
           WHEN ?2 - rate_limits.window_start > ?3 THEN ?2
           ELSE rate_limits.window_start
         END,
         request_count = CASE
           WHEN ?2 - rate_limits.window_start > ?3 THEN 1
           ELSE MIN(rate_limits.request_count + 1, ?4)
         END
       RETURNING request_count`
    )
    .bind(actorKey, now, RATE_LIMIT_WINDOW_MS, maxPerHour + 1)
    .first<{ request_count: number }>();
  return (row?.request_count ?? Number.POSITIVE_INFINITY) <= maxPerHour;
}

/**
 * Enforces both a pure-IP cap (prevents single-IP Sybil flooding via rotating
 * client-supplied reporter hashes) and a per-(IP, actor) cap.
 */
async function checkDualRateLimit(
  db: D1Database,
  ipKey: string,
  ipLimit: number,
  actorKey: string,
  actorLimit: number
): Promise<boolean> {
  const ipAllowed = await checkRateLimit(db, ipKey, ipLimit);
  if (!ipAllowed) return false;
  return checkRateLimit(db, actorKey, actorLimit);
}

/**
 * Deletes stale rate-limit windows older than 2 hours so D1 does not grow unbounded.
 */
export async function pruneExpiredRateLimits(
  db: D1Database,
  now = Date.now()
): Promise<number> {
  await ensureSchema(db);
  const cutoff = now - RATE_LIMIT_WINDOW_MS * 2;
  const result = await db
    .prepare('DELETE FROM rate_limits WHERE window_start < ?')
    .bind(cutoff)
    .run();
  return result.meta?.changes ?? 0;
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : fallback;
}

function isPlainJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeScalarUid(value: unknown): string {
  if (typeof value === 'string') {
    return value.trim();
  }
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
    return String(value);
  }
  return '';
}

function parseFiniteNumber(value: unknown): number {
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return Number(value);
  }
  return Number.NaN;
}

function sanitizeNonNegativeInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' && typeof value !== 'string') {
    return fallback;
  }
  if (typeof value === 'string' && value.trim().length === 0) {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(parsed)));
}

function resolveObjectiveDominantTag(row: {
  dominant_tag: unknown;
  ad_count: unknown;
  ai_slop_count?: unknown;
  bot_count: unknown;
  crypto_shill_count?: unknown;
  impersonation_count?: unknown;
  nsfw_count: unknown;
  scam_count: unknown;
  spam_count: unknown;
}): ObjectiveBlockReasonTag {
  if (
    typeof row.dominant_tag === 'string' &&
    OBJECTIVE_TAGS.includes(row.dominant_tag as ObjectiveBlockReasonTag)
  ) {
    return row.dominant_tag as ObjectiveBlockReasonTag;
  }
  const candidates: Array<[ObjectiveBlockReasonTag, number]> = [
    ['ad', sanitizeNonNegativeInt(row.ad_count)],
    ['ai_slop', sanitizeNonNegativeInt(row.ai_slop_count)],
    ['bot', sanitizeNonNegativeInt(row.bot_count)],
    ['crypto_shill', sanitizeNonNegativeInt(row.crypto_shill_count)],
    ['impersonation', sanitizeNonNegativeInt(row.impersonation_count)],
    ['nsfw', sanitizeNonNegativeInt(row.nsfw_count)],
    ['scam', sanitizeNonNegativeInt(row.scam_count)],
    ['spam', sanitizeNonNegativeInt(row.spam_count)],
  ];
  let bestTag: ObjectiveBlockReasonTag = 'spam';
  let bestCount = -1;
  for (const [tag, count] of candidates) {
    if (count > bestCount) {
      bestTag = tag;
      bestCount = count;
    }
  }
  return bestTag;
}

export function splitIntoSurrogateSafeChunks(
  text: string,
  chunkSize: number
): string[] {
  if (text.length === 0) return [];
  const step =
    Number.isFinite(chunkSize) && chunkSize >= 1
      ? Math.floor(chunkSize)
      : chunkSize === Number.POSITIVE_INFINITY
        ? text.length
        : 1;
  if (text.length <= step) return [text];

  const parts: string[] = [];
  let offset = 0;
  while (offset < text.length) {
    let end = Math.min(offset + step, text.length);
    if (end < text.length) {
      const lastCode = text.charCodeAt(end - 1);
      const nextCode = text.charCodeAt(end);
      if (
        lastCode >= 0xd800 &&
        lastCode <= 0xdbff &&
        nextCode >= 0xdc00 &&
        nextCode <= 0xdfff
      ) {
        end = end - offset > 1 ? end - 1 : Math.min(end + 1, text.length);
      }
    }
    parts.push(text.slice(offset, end));
    offset = end;
  }
  return parts;
}

async function writeSnapshotToD1(
  db: D1Database,
  serialized: string,
  chunkSize: number
): Promise<void> {
  const now = Date.now();
  if (serialized.length <= chunkSize) {
    await db.batch([
      db
        .prepare(
          'INSERT OR REPLACE INTO snapshot_cache (cache_key, payload, updated_at) VALUES (?, ?, ?)'
        )
        .bind(SNAPSHOT_R2_KEY, serialized, now),
      db
        .prepare('DELETE FROM snapshot_cache WHERE cache_key LIKE ?')
        .bind(`${SNAPSHOT_CHUNK_PREFIX}%`),
    ]);
    return;
  }

  const parts = splitIntoSurrogateSafeChunks(serialized, chunkSize);
  const manifest: ChunkedSnapshotManifest = {
    __chunked: true,
    chunks: parts.length,
  };
  const statements = [
    db
      .prepare('DELETE FROM snapshot_cache WHERE cache_key LIKE ?')
      .bind(`${SNAPSHOT_CHUNK_PREFIX}%`),
    ...parts.map((part, index) =>
      db
        .prepare(
          'INSERT OR REPLACE INTO snapshot_cache (cache_key, payload, updated_at) VALUES (?, ?, ?)'
        )
        .bind(`${SNAPSHOT_CHUNK_PREFIX}${index}`, part, now)
    ),
    db
      .prepare(
        'INSERT OR REPLACE INTO snapshot_cache (cache_key, payload, updated_at) VALUES (?, ?, ?)'
      )
      .bind(SNAPSHOT_R2_KEY, JSON.stringify(manifest), now),
  ];
  await db.batch(statements);
}

/**
 * Compiles the crowd-sourced blocklist from D1 into a compact CrowdBlockSnapshot
 * and stores it in Cloudflare R2 (`v1/snapshot.json`) or chunk-safe D1 `snapshot_cache`.
 */
export async function buildAndSaveSnapshot(
  env: Env,
  minBlockCountOverride?: number
): Promise<CrowdBlockSnapshot> {
  await ensureSchema(env.DB);
  const defaultMinCount = parsePositiveInt(env.MIN_SNAPSHOT_BLOCK_COUNT, 2);
  const minCount =
    minBlockCountOverride !== undefined
      ? Math.max(1, Math.floor(minBlockCountOverride))
      : defaultMinCount;
  const minDistinctAsns = parsePositiveInt(
    env.MIN_SNAPSHOT_DISTINCT_ASNS,
    DEFAULT_MIN_SNAPSHOT_DISTINCT_ASNS
  );
  const requiredDistinctAsns = Math.min(minCount, minDistinctAsns);

  const rows = await env.DB.prepare(
    `SELECT
       target_uid,
       followers_count,
       spam_count,
       nsfw_count,
       scam_count,
       ad_count,
       bot_count,
       impersonation_count,
       ai_slop_count,
       crypto_shill_count,
       (spam_count + nsfw_count + scam_count + ad_count + bot_count + impersonation_count + ai_slop_count + crypto_shill_count) AS objective_count,
       dominant_tag,
       top_impersonated_uid,
       top_impersonated_handle,
       top_impersonated_votes,
       distinct_asn_count,
       asn_tagged_objective_count
     FROM account_reputation
     WHERE (spam_count + nsfw_count + scam_count + ad_count + bot_count + impersonation_count + ai_slop_count + crypto_shill_count) >= ?
       AND (
         distinct_asn_count + MAX(
           0,
           (spam_count + nsfw_count + scam_count + ad_count + bot_count + impersonation_count + ai_slop_count + crypto_shill_count) - asn_tagged_objective_count
         )
       ) >= ?
     ORDER BY objective_count DESC, target_uid ASC
     LIMIT 100000`
  )
    .bind(minCount, requiredDistinctAsns)
    .all<{
      target_uid: string;
      followers_count: number;
      spam_count: number;
      nsfw_count: number;
      scam_count: number;
      ad_count: number;
      bot_count: number;
      impersonation_count: number;
      ai_slop_count: number;
      crypto_shill_count: number;
      objective_count: number;
      dominant_tag: string;
      top_impersonated_uid: string | null;
      top_impersonated_handle: string | null;
      top_impersonated_votes: number;
      distinct_asn_count: number;
      asn_tagged_objective_count: number;
    }>();

  const statsRow = await env.DB.prepare(
    'SELECT COUNT(*) as total_accounts, COALESCE(SUM(block_count), 0) as total_reports FROM account_reputation WHERE block_count >= 1'
  ).first<{ total_accounts: number; total_reports: number }>();

  const counts: Record<string, CrowdAccountEntry> = {};
  for (const row of rows.results ?? []) {
    if (
      typeof row.target_uid !== 'string' ||
      !/^\d{1,25}$/.test(row.target_uid)
    ) {
      continue;
    }
    const spamC = sanitizeNonNegativeInt(row.spam_count);
    const nsfwC = sanitizeNonNegativeInt(row.nsfw_count);
    const scamC = sanitizeNonNegativeInt(row.scam_count);
    const adC = sanitizeNonNegativeInt(row.ad_count);
    const botC = sanitizeNonNegativeInt(row.bot_count);
    const impC = sanitizeNonNegativeInt(row.impersonation_count);
    const aiSlopC = sanitizeNonNegativeInt(row.ai_slop_count);
    const cryptoC = sanitizeNonNegativeInt(row.crypto_shill_count);

    const sanitizedObjectiveSum =
      spamC + nsfwC + scamC + adC + botC + impC + aiSlopC + cryptoC;
    const objectiveCount = Math.min(
      Number.MAX_SAFE_INTEGER,
      sanitizedObjectiveSum > 0
        ? sanitizedObjectiveSum
        : sanitizeNonNegativeInt(row.objective_count)
    );
    if (objectiveCount < minCount) {
      continue;
    }
    const distinctAsnC = sanitizeNonNegativeInt(row.distinct_asn_count);
    const asnTaggedObjC = Math.min(
      objectiveCount,
      sanitizeNonNegativeInt(row.asn_tagged_objective_count)
    );
    const effectiveAsnDiversity = distinctAsnC + (objectiveCount - asnTaggedObjC);
    if (effectiveAsnDiversity < requiredDistinctAsns) {
      continue;
    }
    const isHighFollower =
      sanitizeNonNegativeInt(row.followers_count) >=
      HIGH_FOLLOWER_PROTECT_THRESHOLD;

    const entry: CrowdAccountEntry = {
      c: objectiveCount,
      t: resolveObjectiveDominantTag(row),
    };
    if (isHighFollower) {
      entry.p = true;
    }

    const tagPairs: Array<[ObjectiveBlockReasonTag, number]> = [
      ['spam', spamC],
      ['nsfw', nsfwC],
      ['scam', scamC],
      ['ad', adC],
      ['bot', botC],
      ['impersonation', impC],
      ['ai_slop', aiSlopC],
      ['crypto_shill', cryptoC],
    ];
    let distinctNonZeroTags = 0;
    const tagsMap: Partial<Record<ObjectiveBlockReasonTag, number>> = {};
    for (const [k, v] of tagPairs) {
      if (v > 0) {
        distinctNonZeroTags += 1;
        tagsMap[k] = v;
      }
    }
    const hasRichV050Tag = impC + aiSlopC + cryptoC > 0;
    if (hasRichV050Tag || (distinctNonZeroTags >= 2 && objectiveCount >= 3)) {
      entry.tags = tagsMap;
    }

    const topImpUid =
      typeof row.top_impersonated_uid === 'string'
        ? row.top_impersonated_uid.trim()
        : '';
    const topImpVotes = sanitizeNonNegativeInt(row.top_impersonated_votes);
    const reqImpVotes = isHighFollower
      ? HIGH_FOLLOWER_IMPERSONATION_VOTES
      : MIN_IMPERSONATION_CONSENSUS_VOTES;
    if (
      topImpUid &&
      /^\d{1,25}$/.test(topImpUid) &&
      topImpUid !== row.target_uid &&
      topImpVotes >= reqImpVotes
    ) {
      const topImpHandle =
        typeof row.top_impersonated_handle === 'string' &&
        /^[a-zA-Z0-9_]{1,15}$/.test(row.top_impersonated_handle.trim())
          ? row.top_impersonated_handle.trim()
          : undefined;
      entry.imp = {
        u: topImpUid,
        ...(topImpHandle ? { h: topImpHandle } : {}),
        c: topImpVotes,
      };
    }

    counts[row.target_uid] = entry;
  }

  // Load any custom cloud keywords / emergency pauses from D1 and merge with DEFAULT_CLOUD_KEYWORDS
  const kwRows = await env.DB.prepare(
    'SELECT id, pattern, is_regex, scopes, only_in_replies, max_followers_exempt, note, enabled, lang_group, exclude_words, pack_category FROM cloud_keywords ORDER BY id ASC'
  ).all<{
    id: string;
    pattern: string;
    is_regex: number;
    scopes: string;
    only_in_replies: number;
    max_followers_exempt: number | null;
    note: string | null;
    enabled: number;
    lang_group: string | null;
    exclude_words: string | null;
    pack_category: string | null;
  }>();

  let cloudKeywords: KeywordRuleItem[] = DEFAULT_CLOUD_KEYWORDS;
  if (kwRows.results && kwRows.results.length > 0) {
    const dbKeywords: KeywordRuleItem[] = [];
    for (const r of kwRows.results) {
      if (
        typeof r.id !== 'string' ||
        r.id.trim().length === 0 ||
        r.id.length > 200 ||
        typeof r.pattern !== 'string' ||
        r.pattern.trim().length === 0 ||
        r.pattern.length > 2000
      ) {
        continue;
      }
      const isRegex = Boolean(r.is_regex);
      if (isRegex) {
        if (!checkRegexSafety(r.pattern).safe) continue;
        try {
          new RegExp(r.pattern, 'i');
        } catch {
          continue;
        }
      }
      let parsedScopes: KeywordMatchScope[] = ['text', 'bio'];
      try {
        const parsed: unknown = JSON.parse(r.scopes);
        if (Array.isArray(parsed)) {
          const filtered = Array.from(
            new Set(
              parsed.filter(
                (scope): scope is KeywordMatchScope =>
                  typeof scope === 'string' &&
                  VALID_KEYWORD_SCOPES.has(scope as KeywordMatchScope)
              )
            )
          );
          if (filtered.length > 0) {
            parsedScopes = filtered;
          }
        }
      } catch {
        // Fallback to default scopes
      }
      const langGroup = isCloudKeywordLangGroup(r.lang_group)
        ? r.lang_group
        : 'universal';
      const packCategory = isCloudKeywordPackCategory(r.pack_category)
        ? r.pack_category
        : undefined;
      let excludeWords: string[] | undefined;
      if (typeof r.exclude_words === 'string' && r.exclude_words.trim().length > 0) {
        try {
          const parsedEx: unknown = JSON.parse(r.exclude_words);
          if (Array.isArray(parsedEx)) {
            const cleanEx: string[] = [];
            const seenLower = new Set<string>();
            for (const rawW of parsedEx.slice(0, MAX_KEYWORD_EXCLUDE_WORDS)) {
              if (typeof rawW !== 'string') continue;
              const trimmed = rawW.trim();
              if (!trimmed || trimmed.length > MAX_KEYWORD_EXCLUDE_WORD_LENGTH) {
                continue;
              }
              const lower = trimmed.toLowerCase();
              if (seenLower.has(lower)) continue;
              seenLower.add(lower);
              cleanEx.push(trimmed);
            }
            if (cleanEx.length > 0) {
              excludeWords = cleanEx;
            }
          }
        } catch {
          // Ignore malformed exclude_words JSON
        }
      }
      const maxFollowersExempt =
        typeof r.max_followers_exempt === 'number' &&
        Number.isFinite(r.max_followers_exempt) &&
        r.max_followers_exempt >= 1 &&
        r.max_followers_exempt <= Number.MAX_SAFE_INTEGER
          ? Math.floor(r.max_followers_exempt)
          : undefined;
      const note =
        typeof r.note === 'string' && r.note.trim().length > 0
          ? r.note.slice(0, 2000)
          : undefined;
      dbKeywords.push({
        id: r.id,
        pattern: r.pattern,
        isRegex,
        scopes: parsedScopes,
        ...(r.only_in_replies ? { onlyInReplies: true } : {}),
        maxFollowersExempt,
        ...(excludeWords ? { excludeWords } : {}),
        langGroup,
        ...(packCategory ? { packCategory } : {}),
        note,
        enabled: Boolean(r.enabled),
      });
    }
    cloudKeywords = mergeCloudKeywords(dbKeywords, true);
  }

  const snapshot: CrowdBlockSnapshot = {
    version: 1,
    updatedAt: new Date().toISOString(),
    domain: env.SITE_DOMAIN ?? SITE_DOMAIN,
    totalAccounts: sanitizeNonNegativeInt(statsRow?.total_accounts),
    totalReports: sanitizeNonNegativeInt(statsRow?.total_reports),
    counts,
    cloudKeywords,
  };

  const shouldPersistCache =
    minBlockCountOverride === undefined || minCount >= defaultMinCount;

  if (shouldPersistCache) {
    const serialized = JSON.stringify(snapshot);
    if (env.SNAPSHOT_BUCKET) {
      await env.SNAPSHOT_BUCKET.put(SNAPSHOT_R2_KEY, serialized, {
        httpMetadata: {
          contentType: 'application/json; charset=utf-8',
          cacheControl: 'public, max-age=300, s-maxage=600',
        },
      });
    } else {
      const chunkSize = parsePositiveInt(
        env.D1_SNAPSHOT_CHUNK_SIZE,
        DEFAULT_D1_SNAPSHOT_CHUNK_SIZE
      );
      await writeSnapshotToD1(env.DB, serialized, chunkSize);
    }
  }

  return snapshot;
}

export const app = new Hono<{ Bindings: Env }>();

app.use(
  '*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'X-KXC-Version'],
    maxAge: 86400,
  })
);

app.get('/', (c) => {
  return c.json({
    service: 'KeepXClean Cloud Service',
    domain: c.env.SITE_DOMAIN ?? SITE_DOMAIN,
    status: 'ok',
    endpoints: {
      snapshot: '/v1/snapshot.json',
      report: '/v1/blocks/report',
      unreport: '/v1/blocks/unreport',
      batchImport: '/v1/blocks/batch-import',
      stats: '/v1/stats',
    },
  });
});

app.get('/health', (c) => {
  return c.json({ ok: true, domain: c.env.SITE_DOMAIN ?? SITE_DOMAIN });
});

function getActorIp(c: Context<{ Bindings: Env }>): string {
  const cfIp = c.req.header('CF-Connecting-IP')?.trim();
  if (cfIp) return cfIp;
  const forwarded = c.req.header('X-Forwarded-For')?.split(',')[0]?.trim();
  return forwarded || 'local';
}

function isChunkedManifest(value: unknown): value is ChunkedSnapshotManifest {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as ChunkedSnapshotManifest).__chunked === true &&
    typeof (value as ChunkedSnapshotManifest).chunks === 'number' &&
    Number.isInteger((value as ChunkedSnapshotManifest).chunks) &&
    (value as ChunkedSnapshotManifest).chunks > 0
  );
}

function cachedSnapshot(value: unknown): CrowdBlockSnapshot | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Partial<CrowdBlockSnapshot>;
  if (
    data.version !== 1 ||
    typeof data.updatedAt !== 'string' ||
    !Number.isFinite(Date.parse(data.updatedAt)) ||
    typeof data.domain !== 'string' ||
    !Number.isSafeInteger(data.totalAccounts) ||
    !Number.isSafeInteger(data.totalReports) ||
    !data.counts ||
    typeof data.counts !== 'object' ||
    Array.isArray(data.counts) ||
    !Array.isArray(data.cloudKeywords)
  )
    return null;
  return data as CrowdBlockSnapshot;
}

async function readCachedSnapshot(
  env: Env
): Promise<CrowdBlockSnapshot | null> {
  if (env.SNAPSHOT_BUCKET) {
    const obj = await env.SNAPSHOT_BUCKET.get(SNAPSHOT_R2_KEY);
    if (!obj) return null;
    // Rebuild corrupt cache entries without masking R2 transport failures.
    const raw = await obj.text();
    try {
      return cachedSnapshot(JSON.parse(raw));
    } catch {
      return null;
    }
  }
  await ensureSchema(env.DB);
  const row = await env.DB.prepare(
    'SELECT payload FROM snapshot_cache WHERE cache_key = ?'
  )
    .bind(SNAPSHOT_R2_KEY)
    .first<{ payload: string }>();
  if (!row?.payload) return null;
  try {
    const parsed: unknown = JSON.parse(row.payload);
    if (!isChunkedManifest(parsed)) {
      return cachedSnapshot(parsed);
    }
    const partRows = await env.DB.prepare(
      'SELECT cache_key, payload FROM snapshot_cache WHERE cache_key LIKE ?'
    )
      .bind(`${SNAPSHOT_CHUNK_PREFIX}%`)
      .all<{ cache_key: string; payload: string }>();
    const partMap = new Map<string, string>();
    for (const part of partRows.results ?? []) {
      partMap.set(part.cache_key, part.payload);
    }
    const ordered: string[] = [];
    for (let i = 0; i < parsed.chunks; i++) {
      const chunk = partMap.get(`${SNAPSHOT_CHUNK_PREFIX}${i}`);
      if (chunk === undefined) return null;
      ordered.push(chunk);
    }
    return cachedSnapshot(JSON.parse(ordered.join('')));
  } catch {
    return null;
  }
}

async function handleGetSnapshot(c: Context<{ Bindings: Env }>) {
  const forceFresh = c.req.query('fresh') === '1';
  const cachedData = await readCachedSnapshot(c.env);

  if (!forceFresh && cachedData) {
    return c.json(cachedData, 200, {
      'Cache-Control': 'public, max-age=300, s-maxage=600',
    });
  }

  if (forceFresh && cachedData) {
    await ensureSchema(c.env.DB);
    const freshAllowed = await checkRateLimit(
      c.env.DB,
      `snapshot_fresh:${getActorIp(c)}`,
      12
    );
    if (!freshAllowed) {
      return c.json(cachedData, 200, {
        'Cache-Control': 'public, max-age=300, s-maxage=600',
      });
    }
  }

  // Always compile with the server-configured MIN_SNAPSHOT_BLOCK_COUNT so public
  // callers cannot poison the shared snapshot cache with ?min=1 overrides.
  const built = await buildAndSaveSnapshot(c.env);
  return c.json(built, 200, {
    'Cache-Control': 'public, max-age=60, s-maxage=300',
  });
}

app.get('/v1/snapshot', handleGetSnapshot);
app.get('/v1/snapshot.json', handleGetSnapshot);

async function readReputationSummary(
  db: D1Database,
  targetUid: string,
  fallbackCount: number,
  fallbackTag: BlockReasonTag,
  fallbackFollowers: number
) {
  const updated = await db
    .prepare(
      `SELECT
         (spam_count + nsfw_count + scam_count + ad_count + bot_count + impersonation_count + ai_slop_count + crypto_shill_count) AS objective_count,
         dominant_tag,
         followers_count,
         top_impersonated_uid,
         top_impersonated_handle,
         top_impersonated_votes
       FROM account_reputation
       WHERE target_uid = ?`
    )
    .bind(targetUid)
    .first<{
      objective_count: number;
      dominant_tag: string;
      followers_count: number;
      top_impersonated_uid: string | null;
      top_impersonated_handle: string | null;
      top_impersonated_votes: number;
    }>();

  const objectiveBlockCount =
    updated !== null && updated !== undefined
      ? sanitizeNonNegativeInt(updated.objective_count, fallbackCount)
      : fallbackCount;
  const dominantTag: BlockReasonTag =
    updated?.dominant_tag &&
    VALID_TAGS.includes(updated.dominant_tag as BlockReasonTag)
      ? (updated.dominant_tag as BlockReasonTag)
      : fallbackTag;
  const effectiveFollowers =
    updated !== null && updated !== undefined
      ? sanitizeNonNegativeInt(updated.followers_count, fallbackFollowers)
      : fallbackFollowers;
  const impersonationVotes =
    updated?.top_impersonated_uid &&
    sanitizeNonNegativeInt(updated.top_impersonated_votes) >= 1
      ? sanitizeNonNegativeInt(updated.top_impersonated_votes)
      : undefined;

  return {
    objectiveBlockCount,
    dominantTag,
    effectiveFollowers,
    impersonationVotes,
  };
}

/**
 * Report a single blocked or crowd-evaluated X account to the structured reputation database.
 * Strictly stores enum tags, numeric UIDs, and salted network hashes only (zero free-text UGC or raw IPs).
 */
async function handleReportVerdict(c: Context<{ Bindings: Env }>) {
  await ensureSchema(c.env.DB);

  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'invalid_json' }, 400);
  }
  if (!isPlainJsonObject(rawBody)) {
    return c.json({ ok: false, error: 'invalid_json' }, 400);
  }
  const body = rawBody as Partial<Record<keyof BlockReportPayload, unknown>>;

  const targetUid = normalizeScalarUid(body.targetUid);
  const reporterHash =
    typeof body.reporterUidHash === 'string'
      ? body.reporterUidHash.trim()
      : '';
  if (!/^\d{1,25}$/.test(targetUid) || reporterHash.length < 8) {
    return c.json({ ok: false, error: 'invalid_uid_or_reporter' }, 400);
  }

  const tag: BlockReasonTag =
    typeof body.tag === 'string' &&
    VALID_TAGS.includes(body.tag as BlockReasonTag)
      ? (body.tag as BlockReasonTag)
      : 'other';

  const ip = getActorIp(c);
  const ipLimit = parsePositiveInt(
    c.env.IP_REPORT_LIMIT_PER_HOUR,
    DEFAULT_IP_REPORT_LIMIT_PER_HOUR
  );
  const rateAllowed = await checkDualRateLimit(
    c.env.DB,
    `report_ip:${ip}`,
    ipLimit,
    `report:${ip}:${reporterHash.slice(0, 16)}`,
    Math.min(ipLimit, DEFAULT_ACTOR_REPORT_LIMIT_PER_HOUR)
  );
  if (!rateAllowed) {
    return c.json({ ok: false, error: 'rate_limit_exceeded' }, 429);
  }

  // Zero-Login Anti-Sybil Check 1: Only count public votes from X accounts >= 30 days old
  const reporterAgeDays = parseFiniteNumber(body.reporterAccountAgeDays);
  if (
    !Number.isFinite(reporterAgeDays) ||
    reporterAgeDays < MIN_REPORTER_ACCOUNT_AGE_DAYS
  ) {
    return c.json({
      ok: true,
      countedPublicly: false,
      reason: 'reporter_account_too_new',
    });
  }

  const now = Date.now();
  const targetFollowers = sanitizeNonNegativeInt(body.targetFollowersCount, 0);
  const screenName =
    typeof body.targetScreenName === 'string' &&
    body.targetScreenName.trim().length > 0
      ? body.targetScreenName.slice(0, 40)
      : null;
  const displayName =
    typeof body.targetName === 'string' && body.targetName.trim().length > 0
      ? body.targetName.slice(0, 80)
      : null;

  const netHashSalt =
    c.env.NETWORK_HASH_SALT || c.env.SITE_DOMAIN || SITE_DOMAIN;
  const reporterNetHash = await computeReporterNetHash(ip, netHashSalt);
  const reporterAsn = extractTrustedAsn(c.req.raw);
  const maxVotesPerAsn = parsePositiveInt(
    c.env.MAX_VOTES_PER_ASN,
    DEFAULT_MAX_VOTES_PER_ASN
  );

  // Zero-Login Anti-Sybil Check 2: Network-origin uniqueness (1 effective vote per
  // IPv4 /32 or IPv6 /48 per target) prevents rotating fake reporterUidHashes from
  // one host/subnet to fake crowd consensus or bloat D1 block_reports.
  const sameNetRows = await c.env.DB.prepare(
    `SELECT reporter_hash, tag
     FROM block_reports
     WHERE target_uid = ? AND (reporter_net_hash = ? OR reporter_hash = ?)
     ORDER BY CASE
       WHEN reporter_hash = ? THEN 0
       WHEN tag != 'other' THEN 1
       ELSE 2
     END
     LIMIT 5`
  )
    .bind(targetUid, reporterNetHash, reporterHash, reporterHash)
    .all<{ reporter_hash: string; tag: string }>();
  const matchedNetRows = sameNetRows.results ?? [];
  const existingBySelf = matchedNetRows.find(
    (row) => row.reporter_hash === reporterHash
  );
  const hasOtherOnSameNet = matchedNetRows.some(
    (row) => row.reporter_hash !== reporterHash
  );
  const otherAlreadyObjective = matchedNetRows.some(
    (row) => row.reporter_hash !== reporterHash && row.tag !== 'other'
  );
  if (
    !existingBySelf &&
    hasOtherOnSameNet &&
    (otherAlreadyObjective || tag === 'other')
  ) {
    const summary = await readReputationSummary(
      c.env.DB,
      targetUid,
      0,
      'other',
      targetFollowers
    );
    return c.json({
      ok: true,
      countedPublicly: false,
      isNewVote: false,
      reason: 'network_already_voted',
      targetUid,
      blockCount: summary.objectiveBlockCount,
      dominantTag: summary.dominantTag,
      highFollowerProtected:
        summary.effectiveFollowers >= HIGH_FOLLOWER_PROTECT_THRESHOLD,
      ...(summary.impersonationVotes !== undefined
        ? { impersonationVotes: summary.impersonationVotes }
        : {}),
    });
  }

  // Zero-Login Anti-Sybil Check 3: Per-ASN objective vote cap prevents a single
  // cloud/VPS ASN from dominating consensus across multiple IPs.
  if (!existingBySelf && reporterAsn !== null && tag !== 'other') {
    const asnRow = await c.env.DB.prepare(
      `SELECT COUNT(DISTINCT COALESCE(NULLIF(reporter_net_hash, ''), 'legacy:' || reporter_hash)) AS cnt
       FROM block_reports
       WHERE target_uid = ?
         AND reporter_asn = ?
         AND reporter_hash != ?
         AND tag IN ('spam', 'nsfw', 'scam', 'ad', 'bot', 'impersonation', 'ai_slop', 'crypto_shill')`
    )
      .bind(targetUid, reporterAsn, reporterHash)
      .first<{ cnt: number }>();
    if (sanitizeNonNegativeInt(asnRow?.cnt) >= maxVotesPerAsn) {
      const summary = await readReputationSummary(
        c.env.DB,
        targetUid,
        0,
        'other',
        targetFollowers
      );
      return c.json({
        ok: true,
        countedPublicly: false,
        isNewVote: false,
        reason: 'asn_vote_cap_reached',
        targetUid,
        blockCount: summary.objectiveBlockCount,
        dominantTag: summary.dominantTag,
        highFollowerProtected:
          summary.effectiveFollowers >= HIGH_FOLLOWER_PROTECT_THRESHOLD,
        ...(summary.impersonationVotes !== undefined
          ? { impersonationVotes: summary.impersonationVotes }
          : {}),
      });
    }
  }

  // Anti-Framing Validation for `(targetUid -> impersonatedUid)` claims
  let impersonatedUid: string | null = null;
  let impersonatedHandle: string | null = null;
  if (tag === 'impersonation') {
    const rawImpUid = normalizeScalarUid(body.impersonatedUid);
    if (/^\d{1,25}$/.test(rawImpUid) && rawImpUid !== targetUid) {
      const impFollowers = sanitizeNonNegativeInt(
        body.impersonatedFollowersCount,
        0
      );
      const followerAsymmetryFraming =
        (targetFollowers >= HIGH_FOLLOWER_PROTECT_THRESHOLD &&
          impFollowers > 0 &&
          targetFollowers > impFollowers * 2) ||
        (targetFollowers >= 5000 &&
          impFollowers > 0 &&
          targetFollowers > impFollowers * 5);

      const targetSnowflakeAge = deriveAccountAgeDaysFromRestId(targetUid, now);
      const impSnowflakeAge = deriveAccountAgeDaysFromRestId(rawImpUid, now);
      const reverseBurnerFraming =
        targetSnowflakeAge !== null &&
        impSnowflakeAge !== null &&
        impSnowflakeAge < 90 &&
        targetSnowflakeAge > impSnowflakeAge + 365;

      if (!followerAsymmetryFraming && !reverseBurnerFraming) {
        impersonatedUid = rawImpUid;
        if (typeof body.impersonatedScreenName === 'string') {
          const cleanImpHandle = body.impersonatedScreenName
            .trim()
            .replace(/^@/, '');
          if (/^[a-zA-Z0-9_]{1,15}$/.test(cleanImpHandle)) {
            impersonatedHandle = cleanImpHandle;
          }
        }
      }
    }
  }

  const statements = [
    c.env.DB.prepare(
      `INSERT OR IGNORE INTO block_reports (target_uid, reporter_hash, tag, weight, created_at, impersonated_uid, impersonated_handle, reporter_net_hash, reporter_asn) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?)`
    ).bind(
      targetUid,
      reporterHash,
      tag,
      now,
      impersonatedUid,
      impersonatedHandle,
      reporterNetHash,
      reporterAsn
    ),
  ];
  if (tag !== 'other') {
    statements.push(
      c.env.DB.prepare(
        'UPDATE block_reports SET tag = ?, impersonated_uid = ?, impersonated_handle = ? WHERE target_uid = ? AND reporter_hash = ?'
      ).bind(
        tag,
        impersonatedUid,
        impersonatedHandle,
        targetUid,
        reporterHash
      )
    );
  }
  statements.push(
    aggregateAccount(
      c.env.DB,
      targetUid,
      now,
      screenName,
      displayName,
      targetFollowers,
      maxVotesPerAsn
    )
  );
  const results = await c.env.DB.batch(statements);
  const isNewVote = (results[0].meta?.changes ?? 0) > 0;

  const summary = await readReputationSummary(
    c.env.DB,
    targetUid,
    tag === 'other' ? 0 : 1,
    tag,
    targetFollowers
  );

  return c.json({
    ok: true,
    countedPublicly: true,
    isNewVote,
    targetUid,
    blockCount: summary.objectiveBlockCount,
    dominantTag: summary.dominantTag,
    highFollowerProtected:
      summary.effectiveFollowers >= HIGH_FOLLOWER_PROTECT_THRESHOLD,
    ...(summary.impersonationVotes !== undefined
      ? { impersonationVotes: summary.impersonationVotes }
      : {}),
  });
}

app.post('/v1/blocks/report', handleReportVerdict);
app.post('/v1/verdicts/report', handleReportVerdict);

/**
 * Explicitly retract a report. The new UI cancels pending reports before submission.
 */
app.post('/v1/blocks/unreport', async (c) => {
  await ensureSchema(c.env.DB);
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'invalid_json' }, 400);
  }
  if (!isPlainJsonObject(rawBody)) {
    return c.json({ ok: false, error: 'invalid_json' }, 400);
  }

  const targetUid = normalizeScalarUid(rawBody.targetUid);
  const reporterHash =
    typeof rawBody.reporterUidHash === 'string'
      ? rawBody.reporterUidHash.trim()
      : '';
  if (!/^\d{1,25}$/.test(targetUid) || reporterHash.length < 8) {
    return c.json({ ok: false, error: 'missing_params' }, 400);
  }

  const ip = getActorIp(c);
  const ipLimit = parsePositiveInt(
    c.env.IP_REPORT_LIMIT_PER_HOUR,
    DEFAULT_IP_REPORT_LIMIT_PER_HOUR
  );
  const rateAllowed = await checkDualRateLimit(
    c.env.DB,
    `unreport_ip:${ip}`,
    ipLimit,
    `unreport:${ip}:${reporterHash.slice(0, 16)}`,
    Math.min(ipLimit, DEFAULT_ACTOR_REPORT_LIMIT_PER_HOUR)
  );
  if (!rateAllowed) {
    return c.json({ ok: false, error: 'rate_limit_exceeded' }, 429);
  }

  const maxVotesPerAsn = parsePositiveInt(
    c.env.MAX_VOTES_PER_ASN,
    DEFAULT_MAX_VOTES_PER_ASN
  );

  await c.env.DB.batch([
    c.env.DB.prepare(
      'DELETE FROM block_reports WHERE target_uid = ? AND reporter_hash = ?'
    ).bind(targetUid, reporterHash),
    aggregateAccount(c.env.DB, targetUid, Date.now(), null, null, 0, maxVotesPerAsn),
  ]);

  return c.json({ ok: true });
});

/**
 * Batch import a user's existing X blocklist (cold-start community boost).
 */
app.post('/v1/blocks/batch-import', async (c) => {
  await ensureSchema(c.env.DB);
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ ok: false, error: 'invalid_json' }, 400);
  }
  if (!isPlainJsonObject(rawBody)) {
    return c.json({ ok: false, error: 'invalid_json' }, 400);
  }
  const body = rawBody as Partial<
    Record<keyof BatchBlockImportPayload, unknown>
  >;

  const reporterHash =
    typeof body.reporterUidHash === 'string'
      ? body.reporterUidHash.trim()
      : '';
  const reporterAgeDays = parseFiniteNumber(body.reporterAccountAgeDays);
  if (reporterHash.length < 8 || !Array.isArray(body.targetUids)) {
    return c.json({ ok: false, error: 'invalid_payload' }, 400);
  }

  const ip = getActorIp(c);
  const ipBatchLimit = parsePositiveInt(c.env.IP_BATCH_LIMIT_PER_HOUR, 40);
  const rateAllowed = await checkDualRateLimit(
    c.env.DB,
    `batch_ip:${ip}`,
    ipBatchLimit,
    `batch:${ip}:${reporterHash.slice(0, 16)}`,
    30
  );
  if (!rateAllowed) {
    return c.json({ ok: false, error: 'rate_limit_exceeded' }, 429);
  }

  if (
    !Number.isFinite(reporterAgeDays) ||
    reporterAgeDays < MIN_REPORTER_ACCOUNT_AGE_DAYS
  ) {
    return c.json({
      ok: true,
      countedPublicly: false,
      importedCount: 0,
      reason: 'reporter_account_too_new',
    });
  }

  const validUids = Array.from(
    new Set(
      body.targetUids
        .map((id) => normalizeScalarUid(id))
        .filter((id) => /^\d{1,25}$/.test(id))
    )
  ).slice(0, 500);

  if (validUids.length === 0) {
    return c.json({ ok: true, countedPublicly: true, importedCount: 0 });
  }

  const now = Date.now();
  const netHashSalt =
    c.env.NETWORK_HASH_SALT || c.env.SITE_DOMAIN || SITE_DOMAIN;
  const reporterNetHash = await computeReporterNetHash(ip, netHashSalt);
  const reporterAsn = extractTrustedAsn(c.req.raw);
  const maxVotesPerAsn = parsePositiveInt(
    c.env.MAX_VOTES_PER_ASN,
    DEFAULT_MAX_VOTES_PER_ASN
  );
  let newlyCounted = 0;

  // Each target's report and aggregate are committed in the same transaction.
  // Skip inserting a duplicate row if the same network origin already reported the UID.
  for (let i = 0; i < validUids.length; i += 25) {
    const chunk = validUids.slice(i, i + 25);
    const statements = chunk.flatMap((uid) => [
      c.env.DB.prepare(
        `INSERT OR IGNORE INTO block_reports (target_uid, reporter_hash, tag, weight, created_at, reporter_net_hash, reporter_asn)
         SELECT ?, ?, 'other', 1, ?, ?, ?
         WHERE NOT EXISTS (
           SELECT 1 FROM block_reports
           WHERE target_uid = ? AND reporter_net_hash = ?
         )`
      ).bind(
        uid,
        reporterHash,
        now,
        reporterNetHash,
        reporterAsn,
        uid,
        reporterNetHash
      ),
      aggregateAccount(c.env.DB, uid, now, null, null, 0, maxVotesPerAsn),
    ]);
    const results = await c.env.DB.batch(statements);
    for (let index = 0; index < results.length; index += 2)
      if ((results[index].meta?.changes ?? 0) > 0) newlyCounted++;
  }

  // Snapshot compilation is handled asynchronously by the 10-minute Cron Trigger
  // (or lazy first-boot fetch) to avoid full-table scans on every 500-UID batch.
  return c.json({
    ok: true,
    countedPublicly: true,
    importedCount: newlyCounted,
    totalSubmitted: validUids.length,
  });
});

app.get('/v1/stats', async (c) => {
  await ensureSchema(c.env.DB);
  const minCount = parsePositiveInt(c.env.MIN_SNAPSHOT_BLOCK_COUNT, 2);
  const minDistinctAsns = parsePositiveInt(
    c.env.MIN_SNAPSHOT_DISTINCT_ASNS,
    DEFAULT_MIN_SNAPSHOT_DISTINCT_ASNS
  );
  const requiredDistinctAsns = Math.min(minCount, minDistinctAsns);
  const stats = await c.env.DB.prepare(
    `SELECT
      COUNT(*) as total_flagged_accounts,
      COALESCE(SUM(CASE WHEN
        (spam_count + nsfw_count + scam_count + ad_count + bot_count + impersonation_count + ai_slop_count + crypto_shill_count) >= ?
        AND (
          distinct_asn_count + MAX(
            0,
            (spam_count + nsfw_count + scam_count + ad_count + bot_count + impersonation_count + ai_slop_count + crypto_shill_count) - asn_tagged_objective_count
          )
        ) >= ?
      THEN 1 ELSE 0 END), 0) as active_crowd_blocked,
      COALESCE(SUM(block_count), 0) as total_votes
     FROM account_reputation
     WHERE block_count >= 1`
  )
    .bind(minCount, requiredDistinctAsns)
    .first<{
      total_flagged_accounts: number;
      active_crowd_blocked: number;
      total_votes: number;
    }>();

  return c.json({
    ok: true,
    domain: c.env.SITE_DOMAIN ?? SITE_DOMAIN,
    totalFlaggedAccounts: sanitizeNonNegativeInt(stats?.total_flagged_accounts),
    activeCrowdBlocked: sanitizeNonNegativeInt(stats?.active_crowd_blocked),
    totalVotes: sanitizeNonNegativeInt(stats?.total_votes),
  });
});

export default {
  fetch: app.fetch,
  async scheduled(
    _event: ScheduledEvent,
    env: Env,
    ctx: ExecutionContext
  ): Promise<void> {
    ctx.waitUntil(
      Promise.all([
        buildAndSaveSnapshot(env),
        pruneExpiredRateLimits(env.DB),
      ])
    );
  },
};

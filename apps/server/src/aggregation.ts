export const DEFAULT_MAX_VOTES_PER_ASN = 2;

/**
 * Run with the report mutation in the same D1 batch transaction.
 * Recomputing from deduplicated reports keeps retries, reason edits, and
 * retractions exact.
 *
 * v0.3.0–v0.10.x anti-Sybil invariants:
 * - Network-origin deduplication: at most 1 effective vote per `(target_uid, reporter_net_hash)`
 *   (canonical IPv4 `/32` or IPv6 `/48` salted hash). Objective tags take precedence over
 *   subjective `'other'` within the same network bucket. Legacy rows without `reporter_net_hash`
 *   fall back to `'legacy:' || reporter_hash` to preserve historical records.
 * - ASN concentration cap: when Cloudflare edge-verified `reporter_asn` is present, each ASN
 *   contributes at most `maxVotesPerAsn` (default 2) objective votes per target, preventing a
 *   single VPS/cloud provider from inflating consensus across multiple IPs.
 * - `block_count` tracks network-deduplicated reports (including `'other'` and batch-import)
 *   for raw telemetry (`totalFlaggedAccounts`, `totalVotes`, `totalAccounts`, `totalReports`).
 * - Objective sum (`spam_count + ... + crypto_shill_count`) tracks structured objective votes
 *   only and drives `/v1/snapshot.json` (`counts[uid].c`), `/v1/blocks/report` (`blockCount`),
 *   and `/v1/stats` (`activeCrowdBlocked`), together with `distinct_asn_count`.
 * - `top_impersonated_uid` / `top_impersonated_votes` aggregates consensus impersonation pairs
 *   from the same network-deduplicated, ASN-capped objective vote set.
 */
export function aggregateAccount(
  db: D1Database,
  uid: string,
  now: number,
  screenName: string | null = null,
  displayName: string | null = null,
  followers = 0,
  maxVotesPerAsn = DEFAULT_MAX_VOTES_PER_ASN
) {
  const effectiveMaxPerAsn =
    Number.isFinite(maxVotesPerAsn) && maxVotesPerAsn >= 1
      ? Math.floor(maxVotesPerAsn)
      : DEFAULT_MAX_VOTES_PER_ASN;

  return db
    .prepare(
      `
    WITH net_ranked AS (
      SELECT
        tag,
        impersonated_uid,
        impersonated_handle,
        reporter_asn,
        created_at,
        reporter_hash,
        COALESCE(NULLIF(reporter_net_hash, ''), 'legacy:' || reporter_hash) AS net_key,
        ROW_NUMBER() OVER (
          PARTITION BY COALESCE(NULLIF(reporter_net_hash, ''), 'legacy:' || reporter_hash)
          ORDER BY
            CASE
              WHEN tag IN ('spam', 'nsfw', 'scam', 'ad', 'bot', 'impersonation', 'ai_slop', 'crypto_shill') THEN 0
              ELSE 1
            END,
            created_at ASC,
            reporter_hash ASC
        ) AS net_rn
      FROM block_reports
      WHERE target_uid = ?
    ),
    net_dedup AS (
      SELECT
        tag,
        impersonated_uid,
        impersonated_handle,
        reporter_asn,
        created_at,
        net_key
      FROM net_ranked
      WHERE net_rn = 1
    ),
    obj_asn_ranked AS (
      SELECT
        tag,
        impersonated_uid,
        impersonated_handle,
        reporter_asn,
        ROW_NUMBER() OVER (
          PARTITION BY CASE
            WHEN reporter_asn IS NOT NULL AND reporter_asn > 0 THEN 'asn:' || reporter_asn
            ELSE 'net:' || net_key
          END
          ORDER BY created_at ASC, net_key ASC
        ) AS asn_rn
      FROM net_dedup
      WHERE tag IN ('spam', 'nsfw', 'scam', 'ad', 'bot', 'impersonation', 'ai_slop', 'crypto_shill')
    ),
    effective_obj AS (
      SELECT
        tag,
        impersonated_uid,
        impersonated_handle,
        reporter_asn
      FROM obj_asn_ranked
      WHERE asn_rn <= ?
    )
    INSERT INTO account_reputation (
      target_uid, screen_name, display_name, followers_count, block_count,
      spam_count, nsfw_count, scam_count, ad_count, bot_count,
      impersonation_count, ai_slop_count, crypto_shill_count,
      dominant_tag,
      top_impersonated_uid, top_impersonated_handle, top_impersonated_votes,
      distinct_asn_count, asn_tagged_objective_count,
      updated_at
    )
    SELECT
      ?, ?, ?, ?,
      (SELECT COUNT(*) FROM net_dedup),
      COALESCE(SUM(tag = 'spam'), 0),
      COALESCE(SUM(tag = 'nsfw'), 0),
      COALESCE(SUM(tag = 'scam'), 0),
      COALESCE(SUM(tag = 'ad'), 0),
      COALESCE(SUM(tag = 'bot'), 0),
      COALESCE(SUM(tag = 'impersonation'), 0),
      COALESCE(SUM(tag = 'ai_slop'), 0),
      COALESCE(SUM(tag = 'crypto_shill'), 0),
      COALESCE((
        SELECT tag FROM effective_obj
        GROUP BY tag ORDER BY COUNT(*) DESC, tag ASC LIMIT 1
      ), 'other'),
      (
        SELECT impersonated_uid FROM effective_obj
        WHERE tag = 'impersonation' AND impersonated_uid IS NOT NULL AND impersonated_uid != ''
        GROUP BY impersonated_uid ORDER BY COUNT(*) DESC, impersonated_uid ASC LIMIT 1
      ),
      (
        SELECT MAX(impersonated_handle) FROM effective_obj
        WHERE tag = 'impersonation' AND impersonated_uid = (
          SELECT impersonated_uid FROM effective_obj
          WHERE tag = 'impersonation' AND impersonated_uid IS NOT NULL AND impersonated_uid != ''
          GROUP BY impersonated_uid ORDER BY COUNT(*) DESC, impersonated_uid ASC LIMIT 1
        )
      ),
      COALESCE((
        SELECT COUNT(*) FROM effective_obj
        WHERE tag = 'impersonation' AND impersonated_uid IS NOT NULL AND impersonated_uid != ''
        GROUP BY impersonated_uid ORDER BY COUNT(*) DESC, impersonated_uid ASC LIMIT 1
      ), 0),
      COUNT(DISTINCT CASE WHEN reporter_asn IS NOT NULL AND reporter_asn > 0 THEN reporter_asn END),
      COALESCE(SUM(CASE WHEN reporter_asn IS NOT NULL AND reporter_asn > 0 THEN 1 ELSE 0 END), 0),
      ?
    FROM effective_obj
    WHERE 1 = 1
    ON CONFLICT(target_uid) DO UPDATE SET
      screen_name = COALESCE(excluded.screen_name, account_reputation.screen_name),
      display_name = COALESCE(excluded.display_name, account_reputation.display_name),
      followers_count = MAX(account_reputation.followers_count, excluded.followers_count),
      block_count = excluded.block_count,
      spam_count = excluded.spam_count,
      nsfw_count = excluded.nsfw_count,
      scam_count = excluded.scam_count,
      ad_count = excluded.ad_count,
      bot_count = excluded.bot_count,
      impersonation_count = excluded.impersonation_count,
      ai_slop_count = excluded.ai_slop_count,
      crypto_shill_count = excluded.crypto_shill_count,
      dominant_tag = excluded.dominant_tag,
      top_impersonated_uid = excluded.top_impersonated_uid,
      top_impersonated_handle = excluded.top_impersonated_handle,
      top_impersonated_votes = excluded.top_impersonated_votes,
      distinct_asn_count = excluded.distinct_asn_count,
      asn_tagged_objective_count = excluded.asn_tagged_objective_count,
      updated_at = excluded.updated_at
  `
    )
    .bind(uid, effectiveMaxPerAsn, uid, screenName, displayName, followers, now);
}

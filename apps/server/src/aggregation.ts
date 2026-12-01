/**
 * Run with the report mutation in the same D1 batch transaction.
 * Recomputing from deduplicated reports keeps retries and reason edits exact.
 *
 * v0.3.0–v0.5.0 invariant:
 * - `block_count` (`COUNT(*)`) tracks ALL deduplicated reports (including subjective
 *   `'other'` reports and `/v1/blocks/batch-import` entries) for raw telemetry
 *   (`totalFlaggedAccounts`, `totalVotes`, `totalAccounts`, `totalReports`).
 * - Objective sum (`spam_count + nsfw_count + scam_count + ad_count + bot_count + impersonation_count + ai_slop_count + crypto_shill_count`)
 *   tracks structured objective votes only and drives `/v1/snapshot.json` (`counts[uid].c`),
 *   `/v1/blocks/report` (`blockCount`), and `/v1/stats` (`activeCrowdBlocked`).
 * - `top_impersonated_uid` / `top_impersonated_votes` aggregates consensus impersonation pairs `(target_uid -> impersonated_uid)`.
 */
export function aggregateAccount(
  db: D1Database,
  uid: string,
  now: number,
  screenName: string | null = null,
  displayName: string | null = null,
  followers = 0
) {
  return db
    .prepare(
      `
    INSERT INTO account_reputation (
      target_uid, screen_name, display_name, followers_count, block_count,
      spam_count, nsfw_count, scam_count, ad_count, bot_count,
      impersonation_count, ai_slop_count, crypto_shill_count,
      dominant_tag,
      top_impersonated_uid, top_impersonated_handle, top_impersonated_votes,
      updated_at
    )
    SELECT ?, ?, ?, ?, COUNT(*),
      COALESCE(SUM(tag = 'spam'), 0),
      COALESCE(SUM(tag = 'nsfw'), 0),
      COALESCE(SUM(tag = 'scam'), 0),
      COALESCE(SUM(tag = 'ad'), 0),
      COALESCE(SUM(tag = 'bot'), 0),
      COALESCE(SUM(tag = 'impersonation'), 0),
      COALESCE(SUM(tag = 'ai_slop'), 0),
      COALESCE(SUM(tag = 'crypto_shill'), 0),
      COALESCE((SELECT tag FROM block_reports WHERE target_uid = ? AND tag IN ('spam', 'nsfw', 'scam', 'ad', 'bot', 'impersonation', 'ai_slop', 'crypto_shill')
        GROUP BY tag ORDER BY COUNT(*) DESC, tag ASC LIMIT 1), 'other'),
      (SELECT impersonated_uid FROM block_reports
        WHERE target_uid = ? AND tag = 'impersonation' AND impersonated_uid IS NOT NULL AND impersonated_uid != ''
        GROUP BY impersonated_uid ORDER BY COUNT(*) DESC, impersonated_uid ASC LIMIT 1),
      (SELECT MAX(impersonated_handle) FROM block_reports
        WHERE target_uid = ? AND tag = 'impersonation' AND impersonated_uid = (
          SELECT impersonated_uid FROM block_reports
          WHERE target_uid = ? AND tag = 'impersonation' AND impersonated_uid IS NOT NULL AND impersonated_uid != ''
          GROUP BY impersonated_uid ORDER BY COUNT(*) DESC, impersonated_uid ASC LIMIT 1
        )),
      COALESCE((SELECT COUNT(*) FROM block_reports
        WHERE target_uid = ? AND tag = 'impersonation' AND impersonated_uid IS NOT NULL AND impersonated_uid != ''
        GROUP BY impersonated_uid ORDER BY COUNT(*) DESC, impersonated_uid ASC LIMIT 1), 0),
      ?
    FROM block_reports WHERE target_uid = ?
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
      updated_at = excluded.updated_at
  `
    )
    .bind(uid, screenName, displayName, followers, uid, uid, uid, uid, uid, now, uid);
}

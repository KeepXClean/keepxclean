import type {
  AccountListEntry,
  FilterConfig,
  InterceptionLogEntry,
} from '../types';

function getOwnValue<T extends object>(
  obj: T | null | undefined,
  key: string | undefined
): T[keyof T] | undefined {
  if (!obj || typeof obj !== 'object' || !key) return undefined;
  return Object.prototype.hasOwnProperty.call(obj, key)
    ? (obj as Record<string, T[keyof T]>)[key]
    : undefined;
}

/**
 * Checks whether an interception log entry carries suspected false-positive review signals
 * (excluding promoted_ad and explicit local_blocklist entries).
 */
export function isSuspectedFalsePositiveLog(
  entry?: Partial<InterceptionLogEntry> | null
): boolean {
  if (!entry || typeof entry !== 'object') return false;
  if (entry.ruleId === 'promoted_ad' || entry.ruleId === 'local_blocklist') {
    return false;
  }
  if (entry.suspectedFalsePositive === true) return true;
  return (
    Array.isArray(entry.suspectedSignals) && entry.suspectedSignals.length > 0
  );
}

/**
 * Pure helper that removes expired Timed Mute entries (`expiresAt <= nowMs`) across
 * custom keywords, custom domains, and `localBlocklistUids`.
 */
export function pruneExpiredConfigItems(
  config: FilterConfig,
  nowMs = Date.now()
): { nextConfig: FilterConfig; prunedCount: number; earliestNextExpiry?: number } {
  let prunedCount = 0;
  let earliestNextExpiry: number | undefined;

  const trackNext = (expiresAt?: number) => {
    if (
      typeof expiresAt === 'number' &&
      Number.isFinite(expiresAt) &&
      expiresAt > nowMs
    ) {
      if (earliestNextExpiry === undefined || expiresAt < earliestNextExpiry) {
        earliestNextExpiry = expiresAt;
      }
    }
  };

  const origKeywords = config.rules.keywords.items;
  const nextKeywords = origKeywords.filter((item) => {
    if (
      typeof item.expiresAt === 'number' &&
      Number.isFinite(item.expiresAt) &&
      item.expiresAt <= nowMs
    ) {
      prunedCount += 1;
      return false;
    }
    trackNext(item.expiresAt);
    return true;
  });

  const origDomains = config.rules.domainFilter.items;
  const nextDomains = origDomains.filter((item) => {
    if (
      typeof item.expiresAt === 'number' &&
      Number.isFinite(item.expiresAt) &&
      item.expiresAt <= nowMs
    ) {
      prunedCount += 1;
      return false;
    }
    trackNext(item.expiresAt);
    return true;
  });

  const origBlack = config.localBlocklistUids;
  const nextBlack: Record<string, AccountListEntry> = {};
  for (const uid of Object.keys(origBlack)) {
    const entry = getOwnValue(origBlack, uid);
    if (!entry) continue;
    if (
      typeof entry.expiresAt === 'number' &&
      Number.isFinite(entry.expiresAt) &&
      entry.expiresAt <= nowMs
    ) {
      prunedCount += 1;
      continue;
    }
    trackNext(entry.expiresAt);
    nextBlack[uid] = entry;
  }

  if (prunedCount === 0) {
    return { nextConfig: config, prunedCount: 0, earliestNextExpiry };
  }

  return {
    nextConfig: {
      ...config,
      localBlocklistUids: nextBlack,
      rules: {
        ...config.rules,
        keywords: {
          ...config.rules.keywords,
          items: nextKeywords,
        },
        domainFilter: {
          ...config.rules.domainFilter,
          items: nextDomains,
        },
      },
    },
    prunedCount,
    earliestNextExpiry,
  };
}

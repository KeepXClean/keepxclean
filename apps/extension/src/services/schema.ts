import {
  applyPresetToConfig,
  checkUserRegexSafety,
  createDefaultConfig,
  createDefaultPostXRayConfig,
  createDefaultQuickPeekConfig,
  createDefaultUICleanConfig,
  LEFT_NAV_ITEM_IDS,
  type LeftNavItemId,
  CURRENT_PRESET_VERSION,
  isCloudKeywordLangGroup,
  isUILocaleSetting,
  isUIThemeSetting,
  isValidDomainRule,
  MAX_ACCOUNT_NOTE_LABEL_LENGTH,
  MAX_ACCOUNT_NOTE_MEMO_LENGTH,
  MAX_ACCOUNT_NOTES,
  MAX_KEYWORD_EXCLUDE_WORD_LENGTH,
  MAX_KEYWORD_EXCLUDE_WORDS,
  mergeCloudKeywords,
  normalizeDomainRule,
  OBJECTIVE_BLOCK_REASON_TAGS,
  QUICK_PEEK_PLAYBACK_RATES,
  RESERVED_X_PATHS,
  TWEET_LANGUAGE_CODES,
  validateRulePack,
  type AccountListEntry,
  type AccountNoteColor,
  type AccountNoteEntry,
  type AccountNotePresetId,
  type CloudKeywordLangGroup,
  type CrowdBlockSnapshot,
  type DomainRuleItem,
  type FilterConfig,
  type InstalledRulePack,
  type KeywordRuleItem,
  type LanguageFilterMode,
  type ObjectiveBlockReasonTag,
  type PostSignalSensitivity,
  type PostXRayConfig,
  type QuickPeekConfig,
  type QuickPeekPlaybackRate,
  type QuickPeekReplyLoadMode,
  type SceneModeKey,
  type SceneModeOverride,
  type TelemetryStripMode,
  type UICleanConfig,
} from '@keepxclean/shared';
import type { ErrorMessages } from '../i18n/errors';

export const PROTO_POLLUTION_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

export const SCENE_MODE_KEYS: readonly SceneModeKey[] = [
  'for_you',
  'following',
  'lists',
  'communities',
  'explore',
  'reply',
  'search',
];

export const SCENE_MODE_OVERRIDES: readonly SceneModeOverride[] = [
  'inherit',
  'collapse',
  'strip',
  'bypass',
];

const SCENE_MODE_KEY_SET = new Set<string>(SCENE_MODE_KEYS);
const SCENE_MODE_OVERRIDE_SET = new Set<string>(SCENE_MODE_OVERRIDES);

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

export type ValidationErrors = Pick<
  ErrorMessages,
  | 'enterAccountQuery'
  | 'invalidProfileUrl'
  | 'onlyXDomains'
  | 'unrecognizedHandleInUrl'
  | 'invalidHandleFormat'
  | 'expectObject'
  | 'invalidString'
  | 'invalidNumber'
  | 'expectBoolean'
  | 'invalidRegex'
  | 'unsafeRegex'
  | 'selectAtLeastOneScope'
  | 'uidNumericOnly'
  | 'invalidReasonTag'
  | 'enterFullServiceUrl'
  | 'serviceHttpsOnly'
  | 'serviceCleanUrlOnly'
  | 'unsupportedConfigVersion'
  | 'invalidLocale'
  | 'invalidTheme'
  | 'invalidPreset'
  | 'invalidInterceptionMode'
  | 'invalidLanguageMode'
  | 'unsupportedLanguageCode'
  | 'duplicateKeywordId'
  | 'invalidDomain'
  | 'duplicateDomainId'
  | 'invalidCloudLangGroup'
  | 'invalidSceneMode'
  | 'invalidRulePack'
  | 'duplicatePackId'
  | 'uidKeyMismatch'
  | 'disjointListsRequired'
  | 'unsupportedSnapshotVersion'
  | 'invalidSnapshotTime'
  | 'invalidSnapshotUid'
  | 'invalidSnapshotTag'
  | 'invalidCloudKeywords'
  | 'tooManyExcludeWords'
  | 'invalidExcludeWord'
  | 'invalidNativeSyncMode'
>;

export const SILENT_VALIDATION_ERRORS: ValidationErrors = {
  enterAccountQuery: 'Invalid account query',
  invalidProfileUrl: 'Invalid profile URL',
  onlyXDomains: 'Invalid X domain',
  unrecognizedHandleInUrl: 'Invalid handle in URL',
  invalidHandleFormat: 'Invalid handle',
  expectObject: (path) => `${path}: object expected`,
  invalidString: (path) => `${path}: invalid string`,
  invalidNumber: (path) => `${path}: invalid number`,
  expectBoolean: (path) => `${path}: boolean expected`,
  invalidRegex: 'Invalid regex',
  unsafeRegex: 'Unsafe regex (catastrophic backtracking risk)',
  selectAtLeastOneScope: 'Invalid scopes',
  uidNumericOnly: 'Invalid UID',
  invalidReasonTag: 'Invalid tag',
  enterFullServiceUrl: 'Invalid service URL',
  serviceHttpsOnly: 'HTTPS required',
  serviceCleanUrlOnly: 'Clean URL required',
  unsupportedConfigVersion: 'Unsupported config version',
  invalidLocale: 'Invalid locale',
  invalidTheme: 'Invalid theme',
  invalidPreset: 'Invalid preset',
  invalidInterceptionMode: 'Invalid interception mode',
  invalidLanguageMode: 'Invalid language mode',
  unsupportedLanguageCode: 'Unsupported language code',
  duplicateKeywordId: 'Duplicate keyword ID',
  invalidDomain: 'Invalid domain',
  duplicateDomainId: 'Duplicate domain ID',
  invalidCloudLangGroup: 'Invalid cloud keyword language group',
  invalidSceneMode: 'Invalid scene mode',
  invalidRulePack: (detail) => `Invalid rule pack: ${detail}`,
  duplicatePackId: 'Duplicate rule pack ID',
  uidKeyMismatch: (key) => `${key}: UID mismatch`,
  disjointListsRequired: 'Disjoint lists required',
  unsupportedSnapshotVersion: 'Unsupported snapshot version',
  invalidSnapshotTime: 'Invalid snapshot time',
  invalidSnapshotUid: 'Invalid snapshot UID',
  invalidSnapshotTag: 'Invalid snapshot tag',
  invalidCloudKeywords: 'Invalid cloud keywords',
  tooManyExcludeWords: (count) => `Exclude words exceed ${count}`,
  invalidExcludeWord: 'Invalid exclude word',
  invalidNativeSyncMode: 'Invalid X native sync mode',
};

export const UID = /^\d{1,25}$/;
export const SCREEN_NAME = /^[a-zA-Z0-9_]{1,15}$/;
function hasControlChars(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

const scopes = ['text', 'bio', 'name', 'url'];
const tags: readonly string[] = [...OBJECTIVE_BLOCK_REASON_TAGS, 'other'];
const OBJECTIVE_TAG_SET = new Set<string>(OBJECTIVE_BLOCK_REASON_TAGS);
const NOTE_COLOR_SET = new Set<AccountNoteColor>([
  'emerald',
  'amber',
  'violet',
  'sky',
  'rose',
]);
const NOTE_PRESET_SET = new Set<AccountNotePresetId>([
  'gem',
  'clown',
  'ai_matrix',
  'marketing',
  'watch',
  'custom',
]);
const TWEET_ID_SCHEMA_RE = /^\d{1,30}$/;
const validLanguageCodes = new Set<string>(TWEET_LANGUAGE_CODES);

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function recordWithErrors(
  value: unknown,
  path: string,
  e: ValidationErrors
): Record<string, unknown> {
  assert(
    value !== null && typeof value === 'object' && !Array.isArray(value),
    e.expectObject(path)
  );
  const proto = Object.getPrototypeOf(value);
  assert(proto === Object.prototype || proto === null, e.expectObject(path));
  assert(
    Object.getOwnPropertySymbols(value).length === 0,
    e.expectObject(path)
  );
  assert(
    Object.prototype.toString.call(value) === '[object Object]',
    e.expectObject(path)
  );
  const obj = value as Record<string, unknown>;
  for (const key of Object.getOwnPropertyNames(obj)) {
    assert(!PROTO_POLLUTION_KEYS.has(key), e.expectObject(path));
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    assert(
      desc !== undefined &&
        'value' in desc &&
        typeof desc.get !== 'function' &&
        typeof desc.set !== 'function',
      e.expectObject(path)
    );
  }
  return obj;
}

function assertDenseArrayWithErrors(
  value: unknown,
  path: string,
  e: ValidationErrors,
  errorMessage = e.expectObject(path)
): unknown[] {
  assert(
    Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype,
    errorMessage
  );
  assert(Object.getOwnPropertySymbols(value).length === 0, errorMessage);
  for (let i = 0; i < value.length; i++) {
    const desc = Object.getOwnPropertyDescriptor(value, i);
    assert(
      desc !== undefined &&
        'value' in desc &&
        typeof desc.get !== 'function' &&
        typeof desc.set !== 'function',
      errorMessage
    );
  }
  assert(
    Object.getOwnPropertyNames(value).length === value.length + 1,
    errorMessage
  );
  return value;
}

function stringWithErrors(
  value: unknown,
  path: string,
  e: ValidationErrors,
  max = 1000,
  empty = true
): string {
  assert(
    typeof value === 'string' &&
      value.length <= max &&
      (empty || value.trim().length > 0),
    e.invalidString(path)
  );
  return value;
}

function numberWithErrors(
  value: unknown,
  path: string,
  e: ValidationErrors,
  min = 0,
  integer = false
): number {
  assert(
    typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= min &&
      (!integer || Number.isSafeInteger(value)),
    e.invalidNumber(path, min > 0, integer)
  );
  return value;
}

function boolWithErrors(
  value: unknown,
  path: string,
  e: ValidationErrors
): boolean {
  assert(typeof value === 'boolean', e.expectBoolean(path));
  return value;
}

export function parseAccountQueryWithErrors(
  raw: string,
  e: ValidationErrors
): { kind: 'uid'; uid: string } | { kind: 'handle'; handle: string } {
  assert(typeof raw === 'string', e.enterAccountQuery);
  const trimmed = raw.trim();
  assert(trimmed.length > 0, e.enterAccountQuery);
  if (UID.test(trimmed)) {
    return { kind: 'uid', uid: trimmed };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      throw new Error(e.invalidProfileUrl);
    }
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    assert(
      host === 'x.com' ||
        host === 'twitter.com' ||
        host === 'mobile.x.com' ||
        host === 'mobile.twitter.com',
      e.onlyXDomains
    );
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'i' && parts[1] === 'user' && UID.test(parts[2] ?? '')) {
      return { kind: 'uid', uid: parts[2] };
    }
    const candidate = parts[0]?.replace(/^@/, '') ?? '';
    assert(
      SCREEN_NAME.test(candidate) &&
        !RESERVED_X_PATHS.has(candidate.toLowerCase()),
      e.unrecognizedHandleInUrl
    );
    return { kind: 'handle', handle: candidate };
  }
  const cleanHandle = trimmed.replace(/^@/, '');
  assert(SCREEN_NAME.test(cleanHandle), e.invalidHandleFormat);
  return { kind: 'handle', handle: cleanHandle };
}

function normalizeExcludeWordsWithErrors(
  rawValue: unknown,
  path: string,
  e: ValidationErrors
): string[] | undefined {
  const rawExcludeWords = assertDenseArrayWithErrors(rawValue, path, e);
  assert(
    rawExcludeWords.length <= MAX_KEYWORD_EXCLUDE_WORDS,
    e.tooManyExcludeWords(MAX_KEYWORD_EXCLUDE_WORDS)
  );
  const normalizedExclude: string[] = [];
  const seenExclude = new Set<string>();
  for (let i = 0; i < rawExcludeWords.length; i++) {
    const rawWord = rawExcludeWords[i];
    assert(
      typeof rawWord === 'string' && !hasControlChars(rawWord),
      e.invalidExcludeWord
    );
    const trimmed = rawWord.trim();
    assert(
      trimmed.length >= 1 && trimmed.length <= MAX_KEYWORD_EXCLUDE_WORD_LENGTH,
      e.invalidExcludeWord
    );
    const lower = trimmed.toLowerCase();
    if (!seenExclude.has(lower)) {
      seenExclude.add(lower);
      normalizedExclude.push(trimmed);
    }
  }
  return normalizedExclude.length > 0 ? normalizedExclude : undefined;
}

export interface KeywordValidationOptions {
  checkRegexSafety?: boolean;
}

export interface ConfigValidationOptions {
  checkKeywordRegexSafety?: boolean;
}

export function validateKeywordWithErrors(
  input: unknown,
  e: ValidationErrors,
  options?: KeywordValidationOptions
): KeywordRuleItem {
  const x = recordWithErrors(input, 'keyword', e);
  const pattern = stringWithErrors(x.pattern, 'keyword.pattern', e, 2000, false);
  const isRegex = boolWithErrors(x.isRegex, 'keyword.isRegex', e);
  if (isRegex) {
    try {
      new RegExp(pattern, 'i');
    } catch {
      throw new Error(e.invalidRegex);
    }
    if (options?.checkRegexSafety) {
      const safety = checkUserRegexSafety(pattern);
      if (!safety.safe) {
        throw new Error(e.unsafeRegex);
      }
    }
  }
  const rawScopes = assertDenseArrayWithErrors(
    x.scopes,
    'keyword.scopes',
    e,
    e.selectAtLeastOneScope
  );
  assert(rawScopes.length > 0, e.selectAtLeastOneScope);
  const seenScopes = new Set<KeywordRuleItem['scopes'][number]>();
  const cleanScopes: KeywordRuleItem['scopes'] = [];
  for (let i = 0; i < rawScopes.length; i++) {
    const s = rawScopes[i];
    assert(
      typeof s === 'string' && scopes.includes(s),
      e.selectAtLeastOneScope
    );
    const typed = s as KeywordRuleItem['scopes'][number];
    if (!seenScopes.has(typed)) {
      seenScopes.add(typed);
      cleanScopes.push(typed);
    }
  }
  if (x.onlyInReplies !== undefined) {
    boolWithErrors(x.onlyInReplies, 'keyword.onlyInReplies', e);
  }
  let langGroup: CloudKeywordLangGroup | undefined;
  if (x.langGroup !== undefined) {
    assert(isCloudKeywordLangGroup(x.langGroup), e.invalidCloudLangGroup);
    langGroup = x.langGroup;
  }
  let packCategory: string | undefined;
  if (x.packCategory !== undefined) {
    const cat = stringWithErrors(
      x.packCategory,
      'keyword.packCategory',
      e,
      64,
      true
    ).trim();
    if (cat) packCategory = cat;
  }
  const excludeWords =
    x.excludeWords !== undefined
      ? normalizeExcludeWordsWithErrors(
          x.excludeWords,
          'keyword.excludeWords',
          e
        )
      : undefined;
  const expiresAt =
    x.expiresAt !== undefined
      ? numberWithErrors(x.expiresAt, 'keyword.expiresAt', e, 1, true)
      : undefined;
  return {
    id: stringWithErrors(x.id, 'keyword.id', e, 200, false),
    pattern,
    isRegex,
    scopes: cleanScopes,
    enabled: boolWithErrors(x.enabled, 'keyword.enabled', e),
    ...(x.onlyInReplies === true ? { onlyInReplies: true } : {}),
    ...(x.note !== undefined
      ? { note: stringWithErrors(x.note, 'keyword.note', e, 2000) }
      : {}),
    ...(x.maxFollowersExempt !== undefined
      ? (() => {
          const val = numberWithErrors(
            x.maxFollowersExempt,
            'keyword.maxFollowersExempt',
            e,
            0,
            true
          );
          return val > 0 ? { maxFollowersExempt: val } : {};
        })()
      : {}),
    ...(excludeWords !== undefined ? { excludeWords } : {}),
    ...(langGroup !== undefined ? { langGroup } : {}),
    ...(packCategory !== undefined ? { packCategory } : {}),
    ...(expiresAt !== undefined ? { expiresAt } : {}),
  };
}

export function validateDomainRuleWithErrors(
  input: unknown,
  e: ValidationErrors
): DomainRuleItem {
  const x = recordWithErrors(input, 'domain', e);
  const id = stringWithErrors(x.id, 'domain.id', e, 200, false).trim();
  const rawDomain = stringWithErrors(x.domain, 'domain.domain', e, 2048, false);
  const domain = normalizeDomainRule(rawDomain);
  assert(isValidDomainRule(domain), e.invalidDomain);
  if (x.onlyInReplies !== undefined) {
    boolWithErrors(x.onlyInReplies, 'domain.onlyInReplies', e);
  }
  const expiresAt =
    x.expiresAt !== undefined
      ? numberWithErrors(x.expiresAt, 'domain.expiresAt', e, 1, true)
      : undefined;
  return {
    id,
    domain,
    enabled: boolWithErrors(x.enabled, 'domain.enabled', e),
    ...(x.onlyInReplies === true ? { onlyInReplies: true } : {}),
    ...(x.note !== undefined
      ? { note: stringWithErrors(x.note, 'domain.note', e, 2000) }
      : {}),
    ...(x.maxFollowersExempt !== undefined
      ? (() => {
          const val = numberWithErrors(
            x.maxFollowersExempt,
            'domain.maxFollowersExempt',
            e,
            0,
            true
          );
          return val > 0 ? { maxFollowersExempt: val } : {};
        })()
      : {}),
    ...(expiresAt !== undefined ? { expiresAt } : {}),
  };
}

export function validateInstalledPackWithErrors(
  input: unknown,
  e: ValidationErrors
): InstalledRulePack {
  const x = recordWithErrors(input, 'installedPack', e);
  assert(
    Object.getOwnPropertySymbols(x).length === 0,
    e.invalidRulePack('invalid symbols')
  );
  // Strip ONLY local install metadata so any forbidden config keys (e.g. whitelistUids, customApiBaseUrl)
  // are preserved in `candidate` and rejected by `validateRulePack`.
  const candidate: Record<string, unknown> = {};
  for (const key of Object.getOwnPropertyNames(x)) {
    const desc = Object.getOwnPropertyDescriptor(x, key);
    if (
      !desc ||
      typeof desc.get === 'function' ||
      typeof desc.set === 'function'
    ) {
      throw new Error(e.invalidRulePack(`invalid property "${key}"`));
    }
    if (
      key === 'enabled' ||
      key === 'installedAt' ||
      key === 'disabledItemIds' ||
      key === 'keywordExcludeWords'
    ) {
      continue;
    }
    candidate[key] = desc.value;
  }
  let payload;
  try {
    payload = validateRulePack(candidate);
  } catch (err) {
    throw new Error(
      e.invalidRulePack(err instanceof Error ? err.message : String(err)),
      { cause: err }
    );
  }
  const enabled = boolWithErrors(
    hasOwn(x, 'enabled') ? x.enabled : undefined,
    'installedPack.enabled',
    e
  );
  const installedAt = numberWithErrors(
    hasOwn(x, 'installedAt') ? x.installedAt : undefined,
    'installedPack.installedAt',
    e,
    0,
    false
  );
  let disabledItemIds: string[] | undefined;
  if (hasOwn(x, 'disabledItemIds') && x.disabledItemIds !== undefined) {
    const rawDisabled = assertDenseArrayWithErrors(
      x.disabledItemIds,
      'installedPack.disabledItemIds',
      e
    );
    const seenDisabled = new Set<string>();
    const normalizedDisabled: string[] = [];
    for (let i = 0; i < rawDisabled.length; i++) {
      const cleanId = stringWithErrors(
        rawDisabled[i],
        'installedPack.disabledItemIds',
        e,
        200,
        false
      ).trim();
      if (!seenDisabled.has(cleanId)) {
        seenDisabled.add(cleanId);
        normalizedDisabled.push(cleanId);
      }
    }
    disabledItemIds = normalizedDisabled;
  }
  let keywordExcludeWords: Record<string, string[]> | undefined;
  if (
    hasOwn(x, 'keywordExcludeWords') &&
    x.keywordExcludeWords !== undefined
  ) {
    const rawMap = recordWithErrors(
      x.keywordExcludeWords,
      'installedPack.keywordExcludeWords',
      e
    );
    const validKwIds = new Set((payload.keywords ?? []).map((k) => k.id));
    const cleanMap: Record<string, string[]> = {};
    for (const [rawId, rawWords] of Object.entries(rawMap)) {
      if (rawWords === undefined) continue;
      const cleanId = stringWithErrors(
        rawId,
        'installedPack.keywordExcludeWords',
        e,
        200,
        false
      ).trim();
      assert(!PROTO_POLLUTION_KEYS.has(cleanId), e.expectObject('installedPack'));
      const normalizedWords = normalizeExcludeWordsWithErrors(
        rawWords,
        `installedPack.keywordExcludeWords.${cleanId}`,
        e
      );
      if (normalizedWords && validKwIds.has(cleanId)) {
        cleanMap[cleanId] = normalizedWords;
      }
    }
    if (Object.keys(cleanMap).length > 0) {
      keywordExcludeWords = cleanMap;
    }
  }
  return {
    ...payload,
    enabled,
    installedAt,
    ...(disabledItemIds !== undefined ? { disabledItemIds } : {}),
    ...(keywordExcludeWords !== undefined ? { keywordExcludeWords } : {}),
  };
}

export function validateAccountWithErrors(
  input: unknown,
  e: ValidationErrors
): AccountListEntry {
  const x = recordWithErrors(input, 'account', e);
  assert(typeof x.uid === 'string' && UID.test(x.uid), e.uidNumericOnly);
  const out: AccountListEntry = {
    uid: x.uid,
    screenName: stringWithErrors(x.screenName ?? '', 'screenName', e, 100),
    addedAt: numberWithErrors(x.addedAt, 'addedAt', e),
  };
  for (const key of ['name', 'avatarUrl', 'reason'] as const)
    if (x[key] !== undefined) out[key] = stringWithErrors(x[key], key, e, 2000);
  if (x.tag !== undefined) {
    assert(
      typeof x.tag === 'string' && tags.includes(x.tag),
      e.invalidReasonTag
    );
    out.tag = x.tag as AccountListEntry['tag'];
  }
  if (x.expiresAt !== undefined) {
    out.expiresAt = numberWithErrors(x.expiresAt, 'account.expiresAt', e, 1, true);
  }
  if (out.avatarUrl && !/^https:\/\//.test(out.avatarUrl)) delete out.avatarUrl;
  return out;
}

export function validateAccountNoteWithErrors(
  input: unknown,
  e: ValidationErrors
): AccountNoteEntry {
  const x = recordWithErrors(input, 'accountNote', e);
  assert(typeof x.uid === 'string' && UID.test(x.uid), e.uidNumericOnly);
  const label = stringWithErrors(
    x.label,
    'accountNote.label',
    e,
    MAX_ACCOUNT_NOTE_LABEL_LENGTH + 16,
    false
  )
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, MAX_ACCOUNT_NOTE_LABEL_LENGTH);
  assert(
    label.length > 0 && !hasControlChars(label),
    e.invalidString('accountNote.label')
  );
  assert(
    typeof x.color === 'string' &&
      NOTE_COLOR_SET.has(x.color as AccountNoteColor),
    e.invalidString('accountNote.color')
  );
  let presetId: AccountNotePresetId = 'custom';
  if (x.presetId !== undefined) {
    assert(
      typeof x.presetId === 'string' &&
        NOTE_PRESET_SET.has(x.presetId as AccountNotePresetId),
      e.invalidString('accountNote.presetId')
    );
    presetId = x.presetId as AccountNotePresetId;
  }
  const screenName = stringWithErrors(
    x.screenName ?? '',
    'accountNote.screenName',
    e,
    100
  ).trim();
  const updatedAt = numberWithErrors(x.updatedAt, 'accountNote.updatedAt', e);
  const out: AccountNoteEntry = {
    uid: x.uid,
    screenName,
    presetId,
    label,
    color: x.color as AccountNoteColor,
    updatedAt,
  };
  if (x.name !== undefined) {
    const cleanName = stringWithErrors(x.name, 'accountNote.name', e, 200).trim();
    if (cleanName) out.name = cleanName;
  }
  if (x.avatarUrl !== undefined) {
    const cleanAvatar = stringWithErrors(
      x.avatarUrl,
      'accountNote.avatarUrl',
      e,
      2048
    ).trim();
    if (cleanAvatar && /^https:\/\//.test(cleanAvatar)) {
      out.avatarUrl = cleanAvatar;
    }
  }
  if (x.memo !== undefined) {
    const cleanMemo = stringWithErrors(
      x.memo,
      'accountNote.memo',
      e,
      MAX_ACCOUNT_NOTE_MEMO_LENGTH + 32
    )
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, MAX_ACCOUNT_NOTE_MEMO_LENGTH);
    assert(!hasControlChars(cleanMemo), e.invalidString('accountNote.memo'));
    if (cleanMemo.length > 0) {
      out.memo = cleanMemo;
    }
  }
  if (x.evidence !== undefined) {
    const ev = recordWithErrors(x.evidence, 'accountNote.evidence', e);
    assert(
      typeof ev.tweetId === 'string' && TWEET_ID_SCHEMA_RE.test(ev.tweetId),
      e.invalidString('accountNote.evidence.tweetId')
    );
    const evScreenName = stringWithErrors(
      ev.authorScreenName ?? '',
      'accountNote.evidence.authorScreenName',
      e,
      100
    ).trim();
    const evSnippet = stringWithErrors(
      ev.snippet ?? '',
      'accountNote.evidence.snippet',
      e,
      280
    );
    const evCapturedAt = numberWithErrors(
      ev.capturedAt,
      'accountNote.evidence.capturedAt',
      e
    );
    out.evidence = {
      tweetId: ev.tweetId,
      authorScreenName: evScreenName,
      snippet: evSnippet,
      capturedAt: evCapturedAt,
    };
  }
  return out;
}

export function normalizeServiceUrlWithErrors(
  input: string,
  e: ValidationErrors
): string {
  if (!input.trim()) return '';
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error(e.enterFullServiceUrl);
  }
  assert(
    url.protocol === 'https:' ||
      (url.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)),
    e.serviceHttpsOnly
  );
  assert(
    !url.username && !url.password && !url.search && !url.hash,
    e.serviceCleanUrlOnly
  );
  return url.href.replace(/\/+$/, '');
}

export function validateConfigWithErrors(
  input: unknown,
  e: ValidationErrors,
  options?: ConfigValidationOptions
): FilterConfig {
  const x = recordWithErrors(input, 'config', e);
  assert(x.version === 1, e.unsupportedConfigVersion);
  let preset: FilterConfig['preset'] = 'standard';
  if (x.preset !== undefined) {
    assert(
      typeof x.preset === 'string' &&
        ['light', 'standard', 'strict', 'custom'].includes(x.preset),
      e.invalidPreset
    );
    preset = x.preset as FilterConfig['preset'];
  }
  const rawPresetVersion =
    x.presetVersion !== undefined
      ? numberWithErrors(x.presetVersion, 'presetVersion', e, 1, true)
      : undefined;
  const isPreV030 =
    rawPresetVersion === undefined ||
    rawPresetVersion < CURRENT_PRESET_VERSION;
  const presetForDefaults =
    preset === 'light' || preset === 'standard' || preset === 'strict'
      ? preset
      : 'standard';
  const defaults = createDefaultConfig(presetForDefaults);
  const out = structuredClone(defaults);
  out.preset = preset;
  out.presetVersion =
    rawPresetVersion !== undefined &&
    rawPresetVersion >= CURRENT_PRESET_VERSION
      ? rawPresetVersion
      : CURRENT_PRESET_VERSION;
  if (x.locale !== undefined) {
    assert(isUILocaleSetting(x.locale), e.invalidLocale);
    out.locale = x.locale;
  }
  if (x.theme !== undefined) {
    assert(isUIThemeSetting(x.theme), e.invalidTheme);
    out.theme = x.theme;
  }
  for (const key of [
    'enabled',
    'exemptFollowing',
    'exemptFollowers',
    'profileSceneBadgeOnly',
    'showInlineXRayPills',
    'syncNativeXBlock',
    'enableCrowdReport',
    'enableCloudKeywords',
    'onboardingDismissed',
  ] as const)
    if (x[key] !== undefined) out[key] = boolWithErrors(x[key], key, e);
  if (x.showSidebarNavEntry !== undefined) {
    const showNav = boolWithErrors(
      x.showSidebarNavEntry,
      'showSidebarNavEntry',
      e
    );
    if (showNav === false) out.showSidebarNavEntry = false;
    else delete out.showSidebarNavEntry;
  }
  if (x.nativeXSyncMode !== undefined) {
    assert(
      typeof x.nativeXSyncMode === 'string' &&
        ['none', 'mute', 'block'].includes(x.nativeXSyncMode),
      e.invalidNativeSyncMode
    );
    if (x.nativeXSyncMode === 'mute') {
      out.nativeXSyncMode = 'mute';
      out.syncNativeXBlock = false;
    } else if (x.nativeXSyncMode === 'block' || out.syncNativeXBlock) {
      out.nativeXSyncMode = 'block';
      out.syncNativeXBlock = true;
    } else {
      out.nativeXSyncMode = 'none';
      out.syncNativeXBlock = false;
    }
  } else {
    out.nativeXSyncMode = out.syncNativeXBlock ? 'block' : 'none';
  }
  if (x.interceptionMode !== undefined) {
    assert(
      typeof x.interceptionMode === 'string' &&
        ['strip', 'collapse'].includes(x.interceptionMode),
      e.invalidInterceptionMode
    );
    out.interceptionMode =
      x.interceptionMode as FilterConfig['interceptionMode'];
  }
  if (x.sceneModes !== undefined) {
    const rawModes = recordWithErrors(x.sceneModes, 'sceneModes', e);
    const mergedModes: Record<SceneModeKey, SceneModeOverride> = {
      for_you: 'inherit',
      following: 'inherit',
      lists: 'inherit',
      communities: 'inherit',
      explore: 'inherit',
      reply: 'inherit',
      search: 'inherit',
    };
    for (const sceneKey of Object.keys(rawModes)) {
      assert(SCENE_MODE_KEY_SET.has(sceneKey), e.invalidSceneMode);
      const val = rawModes[sceneKey];
      if (val === undefined) continue;
      assert(
        typeof val === 'string' && SCENE_MODE_OVERRIDE_SET.has(val),
        e.invalidSceneMode
      );
      mergedModes[sceneKey as SceneModeKey] = val as SceneModeOverride;
    }
    out.sceneModes = mergedModes;
  }
  if (x.enabledCloudLangGroups !== undefined) {
    const rawLangGroups = assertDenseArrayWithErrors(
      x.enabledCloudLangGroups,
      'enabledCloudLangGroups',
      e
    );
    const groups: CloudKeywordLangGroup[] = [];
    const seen = new Set<CloudKeywordLangGroup>();
    for (let i = 0; i < rawLangGroups.length; i++) {
      const rawGroup = rawLangGroups[i];
      assert(isCloudKeywordLangGroup(rawGroup), e.invalidCloudLangGroup);
      if (!seen.has(rawGroup)) {
        seen.add(rawGroup);
        groups.push(rawGroup);
      }
    }
    out.enabledCloudLangGroups = groups;
  }
  if (x.disabledCloudKeywordIds !== undefined) {
    const rawDisabledCloud = assertDenseArrayWithErrors(
      x.disabledCloudKeywordIds,
      'disabledCloudKeywordIds',
      e
    );
    out.disabledCloudKeywordIds = [
      ...new Set(
        rawDisabledCloud.map((id) =>
          stringWithErrors(id, 'disabledCloudKeywordIds', e, 200, false).trim()
        )
      ),
    ];
  }
  if (x.cloudKeywordExcludeWords !== undefined) {
    const rawCloudExclude = recordWithErrors(
      x.cloudKeywordExcludeWords,
      'cloudKeywordExcludeWords',
      e
    );
    const cleanCloudExclude: Record<string, string[]> = {};
    for (const [rawId, rawWords] of Object.entries(rawCloudExclude)) {
      if (rawWords === undefined) continue;
      const cleanId = stringWithErrors(
        rawId,
        'cloudKeywordExcludeWords',
        e,
        200,
        false
      ).trim();
      assert(
        !PROTO_POLLUTION_KEYS.has(cleanId),
        e.expectObject('cloudKeywordExcludeWords')
      );
      const normalizedWords = normalizeExcludeWordsWithErrors(
        rawWords,
        `cloudKeywordExcludeWords.${cleanId}`,
        e
      );
      if (normalizedWords) {
        cleanCloudExclude[cleanId] = normalizedWords;
      }
    }
    if (Object.keys(cleanCloudExclude).length > 0) {
      out.cloudKeywordExcludeWords = cleanCloudExclude;
    } else {
      delete out.cloudKeywordExcludeWords;
    }
  }
  if (x.customApiBaseUrl !== undefined)
    out.customApiBaseUrl = normalizeServiceUrlWithErrors(
      stringWithErrors(x.customApiBaseUrl, 'customApiBaseUrl', e, 2048),
      e
    );
  if (x.postXRay !== undefined) {
    const rawPx = recordWithErrors(x.postXRay, 'postXRay', e);
    const mergedPx: PostXRayConfig = createDefaultPostXRayConfig();
    for (const k of Object.keys(rawPx)) {
      assert(
        [
          'telemetryMode',
          'enablePositiveSignals',
          'sensitivity',
          'enableForensicSignals',
          'captureTopSignals',
        ].includes(k),
        e.expectObject('postXRay')
      );
    }
    if (rawPx.telemetryMode !== undefined) {
      assert(
        typeof rawPx.telemetryMode === 'string' &&
          ['always_main', 'signals_only', 'off'].includes(rawPx.telemetryMode),
        e.invalidString('postXRay.telemetryMode')
      );
      const isPreV070 =
        rawPresetVersion === undefined || rawPresetVersion < 7;
      mergedPx.telemetryMode =
        isPreV070 && rawPx.telemetryMode === 'always_main'
          ? 'signals_only'
          : (rawPx.telemetryMode as TelemetryStripMode);
    }
    if (rawPx.sensitivity !== undefined) {
      assert(
        typeof rawPx.sensitivity === 'string' &&
          ['strict', 'balanced', 'broad'].includes(rawPx.sensitivity),
        e.invalidString('postXRay.sensitivity')
      );
      mergedPx.sensitivity = rawPx.sensitivity as PostSignalSensitivity;
    }
    for (const bk of [
      'enablePositiveSignals',
      'enableForensicSignals',
      'captureTopSignals',
    ] as const) {
      if (rawPx[bk] !== undefined) {
        mergedPx[bk] = boolWithErrors(rawPx[bk], `postXRay.${bk}`, e);
      }
    }
    out.postXRay = mergedPx;
  }
  if (x.uiClean !== undefined) {
    const rawUc = recordWithErrors(x.uiClean, 'uiClean', e);
    const mergedUc: UICleanConfig = createDefaultUICleanConfig();
    const validUiCleanKeys = [
      'hideSidebarTrends',
      'hideSidebarWhoToFollow',
      'hideFloatingGrok',
      'hideLeftNavBloat',
      'defaultFollowingTab',
      'hideRepostsInFollowing',
    ] as const;
    for (const k of Object.keys(rawUc)) {
      assert(
        (validUiCleanKeys as readonly string[]).includes(k) ||
          k === 'hideSidebarPremium' ||
          k === 'hiddenLeftNavItems',
        e.expectObject('uiClean')
      );
    }
    for (const bk of validUiCleanKeys) {
      if (rawUc[bk] !== undefined) {
        mergedUc[bk] = boolWithErrors(rawUc[bk], `uiClean.${bk}`, e);
      }
    }
    // Optional fields: only persisted when enabled so existing configs keep
    // byte-identical Cloud Sync payloads.
    if (rawUc.hideSidebarPremium !== undefined) {
      if (
        boolWithErrors(rawUc.hideSidebarPremium, 'uiClean.hideSidebarPremium', e)
      ) {
        mergedUc.hideSidebarPremium = true;
      }
    }
    if (rawUc.hiddenLeftNavItems !== undefined) {
      const rawItems = assertDenseArrayWithErrors(
        rawUc.hiddenLeftNavItems,
        'uiClean.hiddenLeftNavItems',
        e
      );
      const items: LeftNavItemId[] = [];
      for (const item of rawItems) {
        assert(
          typeof item === 'string' &&
            (LEFT_NAV_ITEM_IDS as readonly string[]).includes(item),
          e.invalidString('uiClean.hiddenLeftNavItems')
        );
        if (!items.includes(item as LeftNavItemId)) {
          items.push(item as LeftNavItemId);
        }
      }
      if (items.length > 0) {
        mergedUc.hiddenLeftNavItems = LEFT_NAV_ITEM_IDS.filter((id) =>
          items.includes(id)
        );
      }
    }
    out.uiClean = mergedUc;
  }
  if (x.quickPeek !== undefined) {
    const rawQp = recordWithErrors(x.quickPeek, 'quickPeek', e);
    const mergedQp: QuickPeekConfig = createDefaultQuickPeekConfig();
    for (const k of Object.keys(rawQp)) {
      assert(
        [
          'enabled',
          'replyLoadMode',
          'copyFormat',
          'enableShortcuts',
          'playbackRate',
          'mediaDirectTheatre',
          'theatreAutoUnmute',
          'closeOnRightClick',
          'closeOnSpace',
          'closeOnMidOrDblClick',
          'closeOnMouseLeave',
          'dismissedIntroTip',
        ].includes(k),
        e.expectObject('quickPeek')
      );
    }
    if (rawQp.enabled !== undefined) {
      mergedQp.enabled = boolWithErrors(rawQp.enabled, 'quickPeek.enabled', e);
    }
    if (rawQp.replyLoadMode !== undefined) {
      assert(
        typeof rawQp.replyLoadMode === 'string' &&
          ['on_demand', 'auto'].includes(rawQp.replyLoadMode),
        e.invalidString('quickPeek.replyLoadMode')
      );
      mergedQp.replyLoadMode = rawQp.replyLoadMode as QuickPeekReplyLoadMode;
    }
    if (rawQp.copyFormat !== undefined) {
      assert(
        typeof rawQp.copyFormat === 'string' &&
          ['markdown', 'plain'].includes(rawQp.copyFormat),
        e.invalidString('quickPeek.copyFormat')
      );
      if (rawQp.copyFormat === 'plain') {
        mergedQp.copyFormat = 'plain';
      }
    }
    if (rawQp.enableShortcuts !== undefined) {
      const val = boolWithErrors(
        rawQp.enableShortcuts,
        'quickPeek.enableShortcuts',
        e
      );
      if (val === false) mergedQp.enableShortcuts = false;
    }
    if (rawQp.playbackRate !== undefined) {
      assert(
        typeof rawQp.playbackRate === 'number' &&
          (QUICK_PEEK_PLAYBACK_RATES as readonly number[]).includes(
            rawQp.playbackRate
          ),
        e.invalidNumber('quickPeek.playbackRate', true, false)
      );
      if (rawQp.playbackRate !== 1) {
        mergedQp.playbackRate = rawQp.playbackRate as QuickPeekPlaybackRate;
      }
    }
    if (rawQp.mediaDirectTheatre !== undefined) {
      const val = boolWithErrors(
        rawQp.mediaDirectTheatre,
        'quickPeek.mediaDirectTheatre',
        e
      );
      if (val === false) mergedQp.mediaDirectTheatre = false;
    }
    if (rawQp.theatreAutoUnmute !== undefined) {
      const val = boolWithErrors(
        rawQp.theatreAutoUnmute,
        'quickPeek.theatreAutoUnmute',
        e
      );
      if (val === false) mergedQp.theatreAutoUnmute = false;
    }
    if (rawQp.closeOnRightClick !== undefined) {
      const val = boolWithErrors(
        rawQp.closeOnRightClick,
        'quickPeek.closeOnRightClick',
        e
      );
      if (val === false) mergedQp.closeOnRightClick = false;
    }
    if (rawQp.closeOnSpace !== undefined) {
      const val = boolWithErrors(
        rawQp.closeOnSpace,
        'quickPeek.closeOnSpace',
        e
      );
      if (val === true) mergedQp.closeOnSpace = true;
    }
    if (rawQp.closeOnMidOrDblClick !== undefined) {
      const val = boolWithErrors(
        rawQp.closeOnMidOrDblClick,
        'quickPeek.closeOnMidOrDblClick',
        e
      );
      if (val === true) mergedQp.closeOnMidOrDblClick = true;
    }
    if (rawQp.closeOnMouseLeave !== undefined) {
      const val = boolWithErrors(
        rawQp.closeOnMouseLeave,
        'quickPeek.closeOnMouseLeave',
        e
      );
      if (val === true) mergedQp.closeOnMouseLeave = true;
    }
    if (rawQp.dismissedIntroTip !== undefined) {
      const val = boolWithErrors(
        rawQp.dismissedIntroTip,
        'quickPeek.dismissedIntroTip',
        e
      );
      if (val === true) mergedQp.dismissedIntroTip = true;
    }
    out.quickPeek = mergedQp;
  }
  const rules = recordWithErrors(x.rules, 'rules', e);
  for (const key of Object.keys(
    defaults.rules
  ) as (keyof FilterConfig['rules'])[]) {
    if (!hasOwn(rules, key) || rules[key] === undefined) continue;
    const rule = recordWithErrors(rules[key], `rules.${key}`, e);
    const target = out.rules[key] as unknown as Record<string, unknown>;
    for (const [field, defaultValue] of Object.entries(
      defaults.rules[key] ?? {}
    )) {
      if (
        field === 'items' ||
        field === 'mode' ||
        field === 'languages' ||
        !hasOwn(rule, field) ||
        rule[field] === undefined
      )
        continue;
      const value = rule[field];
      target[field] =
        typeof defaultValue === 'boolean'
          ? boolWithErrors(value, `${key}.${field}`, e)
          : numberWithErrors(
              value,
              `${key}.${field}`,
              e,
              field === 'slidingWindowHours'
                ? 0.1
                : field === 'minWeightedLength' ||
                    field === 'minBlockCount' ||
                    field === 'maxMentionWeightedLength' ||
                    field === 'sniperMaxLatencySeconds'
                  ? 1
                  : 0,
              ![
                'slidingWindowHours',
                'maxDailyTweets',
                'maxFollowRatio',
              ].includes(field)
            );
    }
  }
  if (hasOwn(rules, 'languageFilter') && rules.languageFilter !== undefined) {
    const lf = recordWithErrors(rules.languageFilter, 'rules.languageFilter', e);
    if (lf.mode !== undefined) {
      assert(
        lf.mode === 'allow' || lf.mode === 'block',
        e.invalidLanguageMode
      );
      out.rules.languageFilter.mode = lf.mode as LanguageFilterMode;
    }
    if (lf.languages !== undefined) {
      const rawLangs = assertDenseArrayWithErrors(
        lf.languages,
        'languages',
        e
      );
      const langs = [
        ...new Set(
          rawLangs.map((code) =>
            stringWithErrors(code, 'language', e, 16, false).toLowerCase().trim()
          )
        ),
      ];
      assert(
        langs.every((code) => validLanguageCodes.has(code)),
        e.unsupportedLanguageCode
      );
      out.rules.languageFilter.languages = langs;
    }
  }
  if (hasOwn(rules, 'keywords') && rules.keywords !== undefined) {
    const k = recordWithErrors(rules.keywords, 'rules.keywords', e);
    if (k.items !== undefined) {
      const rawKeywordItems = assertDenseArrayWithErrors(
        k.items,
        'keywords.items',
        e
      );
      out.rules.keywords.items = rawKeywordItems.map((item) =>
        validateKeywordWithErrors(item, e, {
          checkRegexSafety: options?.checkKeywordRegexSafety,
        })
      );
    }
  }
  const ids = out.rules.keywords.items.map((k) => k.id);
  assert(new Set(ids).size === ids.length, e.duplicateKeywordId);

  if (hasOwn(rules, 'domainFilter') && rules.domainFilter !== undefined) {
    const df = recordWithErrors(rules.domainFilter, 'rules.domainFilter', e);
    if (df.items !== undefined) {
      const rawDomainItems = assertDenseArrayWithErrors(
        df.items,
        'domainFilter.items',
        e
      );
      out.rules.domainFilter.items = rawDomainItems.map((item) =>
        validateDomainRuleWithErrors(item, e)
      );
    }
  }
  const domainIds = out.rules.domainFilter.items.map((d) => d.id);
  assert(new Set(domainIds).size === domainIds.length, e.duplicateDomainId);

  if (x.installedPacks !== undefined) {
    const rawPacks = assertDenseArrayWithErrors(
      x.installedPacks,
      'installedPacks',
      e
    );
    out.installedPacks = rawPacks.map((pack) =>
      validateInstalledPackWithErrors(pack, e)
    );
    const packIds = out.installedPacks.map((p) => p.id);
    assert(new Set(packIds).size === packIds.length, e.duplicatePackId);
  }

  out.whitelistUids = {};
  if (x.whitelistUids !== undefined) {
    for (const [uid, entry] of Object.entries(
      recordWithErrors(x.whitelistUids, 'whitelistUids', e)
    )) {
      const validated = validateAccountWithErrors(entry, e);
      delete validated.expiresAt;
      assert(uid === validated.uid, e.uidKeyMismatch('whitelistUids'));
      out.whitelistUids[uid] = validated;
    }
  }
  out.localBlocklistUids = {};
  if (x.localBlocklistUids !== undefined) {
    for (const [uid, entry] of Object.entries(
      recordWithErrors(x.localBlocklistUids, 'localBlocklistUids', e)
    )) {
      const validated = validateAccountWithErrors(entry, e);
      assert(uid === validated.uid, e.uidKeyMismatch('localBlocklistUids'));
      out.localBlocklistUids[uid] = validated;
    }
  }
  assert(
    !Object.keys(out.whitelistUids).some((uid) =>
      hasOwn(out.localBlocklistUids, uid)
    ),
    e.disjointListsRequired
  );
  out.accountNotes = {};
  if (x.accountNotes !== undefined) {
    const rawNotes = recordWithErrors(x.accountNotes, 'accountNotes', e);
    const noteEntries = Object.entries(rawNotes);
    assert(
      noteEntries.length <= MAX_ACCOUNT_NOTES,
      e.invalidString('accountNotes')
    );
    for (const [uid, rawNote] of noteEntries) {
      if (rawNote === undefined) continue;
      const validatedNote = validateAccountNoteWithErrors(rawNote, e);
      assert(uid === validatedNote.uid, e.uidKeyMismatch('accountNotes'));
      out.accountNotes[uid] = validatedNote;
    }
  }
  if (
    isPreV030 &&
    (out.preset === 'light' ||
      out.preset === 'standard' ||
      out.preset === 'strict')
  ) {
    return applyPresetToConfig(out, out.preset);
  }
  return out;
}

export function validateSnapshotWithErrors(
  input: unknown,
  e: ValidationErrors
): CrowdBlockSnapshot {
  const x = recordWithErrors(input, 'snapshot', e);
  assert(x.version === 1, e.unsupportedSnapshotVersion);
  assert(
    typeof x.updatedAt === 'string' && Number.isFinite(Date.parse(x.updatedAt)),
    e.invalidSnapshotTime
  );
  const counts: CrowdBlockSnapshot['counts'] = {};
  for (const [uid, raw] of Object.entries(
    recordWithErrors(x.counts, 'snapshot.counts', e)
  )) {
    assert(UID.test(uid), e.invalidSnapshotUid);
    const entry = recordWithErrors(raw, 'snapshot.entry', e);
    counts[uid] = { c: numberWithErrors(entry.c, 'snapshot.c', e, 0, true) };
    if (entry.t !== undefined) {
      assert(
        typeof entry.t === 'string' && tags.includes(entry.t),
        e.invalidSnapshotTag
      );
      counts[uid].t = entry.t as AccountListEntry['tag'];
    }
    if (entry.p !== undefined)
      counts[uid].p = boolWithErrors(entry.p, 'snapshot.p', e);
    if (entry.tags !== undefined) {
      const rawTags = recordWithErrors(entry.tags, 'snapshot.tags', e);
      const cleanTags: Partial<Record<ObjectiveBlockReasonTag, number>> = {};
      for (const [tagKey, rawCount] of Object.entries(rawTags)) {
        if (rawCount === undefined) continue;
        assert(OBJECTIVE_TAG_SET.has(tagKey), e.invalidSnapshotTag);
        const countVal = numberWithErrors(
          rawCount,
          'snapshot.tags',
          e,
          0,
          true
        );
        if (countVal > 0) {
          cleanTags[tagKey as ObjectiveBlockReasonTag] = countVal;
        }
      }
      if (Object.keys(cleanTags).length > 0) {
        counts[uid].tags = cleanTags;
      }
    }
    if (entry.imp !== undefined) {
      const rawImp = recordWithErrors(entry.imp, 'snapshot.imp', e);
      assert(
        typeof rawImp.u === 'string' && UID.test(rawImp.u),
        e.invalidSnapshotUid
      );
      const impHandle =
        rawImp.h !== undefined
          ? stringWithErrors(rawImp.h, 'snapshot.imp.h', e, 100).trim()
          : undefined;
      const impCount = numberWithErrors(
        rawImp.c,
        'snapshot.imp.c',
        e,
        1,
        true
      );
      counts[uid].imp = {
        u: rawImp.u,
        ...(impHandle ? { h: impHandle } : {}),
        c: impCount,
      };
    }
  }
  const rawCloudKeywords = assertDenseArrayWithErrors(
    x.cloudKeywords,
    'snapshot.cloudKeywords',
    e,
    e.invalidCloudKeywords
  );
  return {
    version: 1,
    updatedAt: x.updatedAt,
    domain: stringWithErrors(x.domain, 'snapshot.domain', e),
    totalAccounts: numberWithErrors(
      x.totalAccounts,
      'snapshot.totalAccounts',
      e,
      0,
      true
    ),
    totalReports: numberWithErrors(
      x.totalReports,
      'snapshot.totalReports',
      e,
      0,
      true
    ),
    counts,
    cloudKeywords: mergeCloudKeywords(
      rawCloudKeywords.map((item) => validateKeywordWithErrors(item, e)),
      true
    ),
  };
}

export function validateConfigSilent(input: unknown): FilterConfig {
  return validateConfigWithErrors(input, SILENT_VALIDATION_ERRORS);
}

export function validateSnapshotSilent(input: unknown): CrowdBlockSnapshot {
  return validateSnapshotWithErrors(input, SILENT_VALIDATION_ERRORS);
}

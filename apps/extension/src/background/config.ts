import {
  applyPresetToConfig,
  createDefaultConfig,
  createDefaultPostXRayConfig,
  createDefaultQuickPeekConfig,
  createDefaultUICleanConfig,
  isCloudKeywordLangGroup,
  MAX_ACCOUNT_NOTES,
  MAX_KEYWORD_EXCLUDE_WORD_LENGTH,
  MAX_KEYWORD_EXCLUDE_WORDS,
  resolveEnabledCloudLangGroups,
  validateRulePack,
  type AccountNoteEntry,
  type FilterConfig,
  type InstalledRulePack,
  type RulePackPayload,
  type SceneModeKey,
  type SceneModeOverride,
  type ViewerProfile,
} from '@keepxclean/shared';
import { getActiveErrors, getErrors } from '../i18n/errors';
import { setActiveLocaleSetting } from '../i18n/state';
import { digest, type Command } from '../services/model';
import { PROTO_POLLUTION_KEYS, SCENE_MODE_KEYS } from '../services/schema';
import {
  assert,
  record,
  UID,
  validateAccount,
  validateAccountNote,
  validateConfig,
  validateDomainRule,
  validateKeyword,
} from '../services/validation';

const SCENE_MODE_KEY_SET = new Set<string>(SCENE_MODE_KEYS);

export const ALLOWED_OPTIONS_PAGES = new Set([
  'rules',
  'keywords',
  'accounts',
  'history',
  'preferences',
]);

export const ALLOWED_OPTIONS_QUERY_KEYS = new Set([
  'rule',
  'focus',
  'tab',
  'pack',
  'action',
  'filter',
  'uid',
  'replay',
]);

export const OPTIONS_QUERY_VALUE_RE = /^[a-zA-Z0-9_.:-]{1,200}$/;

function isPrototypeKey(value: string): boolean {
  return PROTO_POLLUTION_KEYS.has(value) || value in Object.prototype;
}

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function packHasItemId(
  pack: Pick<
    RulePackPayload,
    'keywords' | 'domains' | 'blockedUids' | 'accountTags'
  >,
  id: string
): boolean {
  return Boolean(
    pack.keywords?.some((k) => k.id === id) ||
      pack.domains?.some((d) => d.id === id) ||
      pack.blockedUids?.some((u) => u.uid === id) ||
      pack.accountTags?.some((t) => t.uid === id)
  );
}

function hasControlChars(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function normalizeSingleExcludeWord(raw: unknown, invalidMsg: string): string {
  assert(typeof raw === 'string' && !hasControlChars(raw), invalidMsg);
  const trimmed = raw.trim();
  assert(
    trimmed.length >= 1 && trimmed.length <= MAX_KEYWORD_EXCLUDE_WORD_LENGTH,
    invalidMsg
  );
  return trimmed;
}

function appendExcludeWord(
  existing: string[] | undefined,
  word: string,
  maxMsg: string
): string[] {
  const lower = word.toLowerCase();
  if (existing?.some((w) => w.toLowerCase() === lower)) {
    return [...existing];
  }
  assert((existing?.length ?? 0) < MAX_KEYWORD_EXCLUDE_WORDS, maxMsg);
  return [...(existing ?? []), word];
}

export function buildOptionsUrl(
  baseUrl: string,
  page?: string,
  query?: Record<string, string>
): string {
  const e = getActiveErrors();
  const targetPage = page === undefined || page === '' ? 'rules' : page;
  assert(
    typeof targetPage === 'string' && ALLOWED_OPTIONS_PAGES.has(targetPage),
    e.unknownConfigField
  );
  let queryString = '';
  if (query !== undefined) {
    const rawQuery = record(query, 'query');
    const params = new URLSearchParams();
    for (const key of Object.keys(rawQuery)) {
      assert(ALLOWED_OPTIONS_QUERY_KEYS.has(key), e.unknownConfigField);
      const value = rawQuery[key];
      assert(
        typeof value === 'string' &&
          OPTIONS_QUERY_VALUE_RE.test(value) &&
          !isPrototypeKey(value),
        e.invalidString(`query.${key}`)
      );
      params.set(key, value);
    }
    const serialized = params.toString();
    if (serialized) queryString = `?${serialized}`;
  }
  return `${baseUrl}#/${targetPage}${queryString}`;
}

export async function openOptionsPage(
  page?: string,
  query?: Record<string, string>
) {
  const baseUrl = chrome.runtime.getURL('options.html');
  const targetUrl = buildOptionsUrl(baseUrl, page, query);
  const tabs = await chrome.tabs.query({ url: `${baseUrl}*` });
  const existing = tabs.find(
    (t) =>
      t.id !== undefined &&
      typeof t.url === 'string' &&
      (t.url === baseUrl ||
        t.url.startsWith(`${baseUrl}#`) ||
        t.url.startsWith(`${baseUrl}?`))
  );
  if (existing?.id !== undefined) {
    const updated = await chrome.tabs.update(existing.id, {
      url: targetUrl,
      active: true,
    });
    if (existing.windowId !== undefined && chrome.windows?.update) {
      await chrome.windows
        .update(existing.windowId, { focused: true })
        .catch(() => undefined);
    }
    return updated;
  }
  return chrome.tabs.create({ url: targetUrl });
}

export function applyConfigCommand(
  current: FilterConfig,
  command: Command
): FilterConfig {
  setActiveLocaleSetting(current.locale);
  const e = getErrors(current.locale);
  let next = structuredClone(current);
  switch (command.type) {
    case 'config.patch': {
      const rawPatch = record(command.patch, 'patch');
      const { rules, sceneModes, postXRay, uiClean, quickPeek, ...fields } =
        rawPatch;
      const allowed = new Set([
        'locale',
        'theme',
        'enabled',
        'presetVersion',
        'interceptionMode',
        'exemptFollowing',
        'exemptFollowers',
        'profileSceneBadgeOnly',
        'showInlineXRayPills',
        'showSidebarNavEntry',
        'syncNativeXBlock',
        'nativeXSyncMode',
        'enableCrowdReport',
        'enableCloudKeywords',
        'enabledCloudLangGroups',
        'disabledCloudKeywordIds',
        'cloudKeywordExcludeWords',
        'customApiBaseUrl',
        'onboardingDismissed',
        'accountNotes',
      ]);
      assert(
        Object.keys(fields).every((k) => allowed.has(k)),
        e.unknownConfigField
      );
      for (const [k, v] of Object.entries(fields)) {
        if (k === 'enabledCloudLangGroups' && v === undefined) {
          delete next.enabledCloudLangGroups;
        } else if (k === 'cloudKeywordExcludeWords' && v === undefined) {
          delete next.cloudKeywordExcludeWords;
        } else if (k === 'accountNotes' && v === undefined) {
          delete next.accountNotes;
        } else if (k === 'showSidebarNavEntry') {
          if (v === false) next.showSidebarNavEntry = false;
          else if (v === true) delete next.showSidebarNavEntry;
          else if (v !== undefined) {
            (next as unknown as Record<string, unknown>)[k] = v;
          }
        } else if (v !== undefined) {
          (next as unknown as Record<string, unknown>)[k] = v;
        }
      }
      if (hasOwn(fields, 'nativeXSyncMode') && fields.nativeXSyncMode !== undefined) {
        if (typeof fields.nativeXSyncMode === 'string') {
          next.syncNativeXBlock = fields.nativeXSyncMode === 'block';
        }
      } else if (
        hasOwn(fields, 'syncNativeXBlock') &&
        fields.syncNativeXBlock !== undefined
      ) {
        if (typeof fields.syncNativeXBlock === 'boolean') {
          next.nativeXSyncMode = fields.syncNativeXBlock ? 'block' : 'none';
        }
      }
      if (sceneModes !== undefined) {
        const rawModes = record(sceneModes, 'sceneModes');
        const merged: Partial<Record<SceneModeKey, SceneModeOverride>> = {
          for_you: 'inherit',
          following: 'inherit',
          lists: 'inherit',
          communities: 'inherit',
          explore: 'inherit',
          reply: 'inherit',
          search: 'inherit',
          ...next.sceneModes,
        };
        for (const sceneKey of Object.keys(rawModes)) {
          assert(SCENE_MODE_KEY_SET.has(sceneKey), e.invalidSceneMode);
          if (rawModes[sceneKey] !== undefined) {
            merged[sceneKey as SceneModeKey] = rawModes[
              sceneKey
            ] as SceneModeOverride;
          }
        }
        next.sceneModes = merged;
      }
      if (postXRay !== undefined) {
        const rawPx = record(postXRay, 'postXRay');
        next.postXRay = {
          ...createDefaultPostXRayConfig(),
          ...next.postXRay,
          ...(rawPx as Partial<NonNullable<FilterConfig['postXRay']>>),
        };
      }
      if (uiClean !== undefined) {
        const rawUc = record(uiClean, 'uiClean');
        next.uiClean = {
          ...createDefaultUICleanConfig(),
          ...next.uiClean,
          ...(rawUc as Partial<NonNullable<FilterConfig['uiClean']>>),
        };
      }
      if (quickPeek !== undefined) {
        const rawQp = record(quickPeek, 'quickPeek');
        next.quickPeek = {
          ...createDefaultQuickPeekConfig(),
          ...next.quickPeek,
          ...(rawQp as Partial<NonNullable<FilterConfig['quickPeek']>>),
        };
      }
      if (rules !== undefined) {
        const rawRules = record(rules, 'rules');
        let mutatedPresetRule = false;
        for (const key of Object.keys(rawRules)) {
          assert(
            hasOwn(next.rules, key) && !PROTO_POLLUTION_KEYS.has(key),
            e.unknownRule
          );
          if (rawRules[key] === undefined) continue;
          const rawRulePatch = record(rawRules[key], `rules.${key}`);
          const targetRule = next.rules[
            key as keyof FilterConfig['rules']
          ] as unknown as Record<string, unknown>;
          assert(
            !hasOwn(rawRulePatch, 'items') &&
              Object.keys(rawRulePatch).every(
                (k) => hasOwn(targetRule, k) && !PROTO_POLLUTION_KEYS.has(k)
              ),
            e.unknownRuleParam
          );
          let appliedAnyParam = false;
          for (const [k, v] of Object.entries(rawRulePatch)) {
            if (v !== undefined) {
              targetRule[k] = v;
              appliedAnyParam = true;
            }
          }
          if (
            appliedAnyParam &&
            key !== 'keywords' &&
            key !== 'languageFilter' &&
            key !== 'domainFilter'
          ) {
            mutatedPresetRule = true;
          }
        }
        if (mutatedPresetRule) next.preset = 'custom';
      }
      break;
    }
    case 'config.preset':
      assert(
        ['light', 'standard', 'strict'].includes(command.preset),
        e.invalidPreset
      );
      next = applyPresetToConfig(next, command.preset);
      break;
    case 'config.replace':
      assert(
        digest(current) === command.expected,
        e.configChangedReloadPreview
      );
      next = validateConfig(command.config, { checkKeywordRegexSafety: true });
      break;
    case 'config.reset': {
      assert(
        digest(current) === command.expected,
        e.configChangedReconfirmReset
      );
      const defaults = createDefaultConfig();
      next = applyPresetToConfig(next, 'standard');
      next.interceptionMode = defaults.interceptionMode;
      next.exemptFollowing = defaults.exemptFollowing;
      next.exemptFollowers = defaults.exemptFollowers;
      next.profileSceneBadgeOnly = defaults.profileSceneBadgeOnly;
      next.showInlineXRayPills = defaults.showInlineXRayPills;
      delete next.showSidebarNavEntry;
      next.sceneModes = structuredClone(defaults.sceneModes);
      next.rules.keywords.enabled = defaults.rules.keywords.enabled;
      next.rules.languageFilter = structuredClone(
        defaults.rules.languageFilter
      );
      next.rules.domainFilter.enabled = defaults.rules.domainFilter.enabled;
      break;
    }
    case 'keyword.save': {
      const incomingId =
        command.item &&
        typeof command.item === 'object' &&
        'id' in command.item &&
        typeof command.item.id === 'string'
          ? command.item.id
          : undefined;
      const existingItem = incomingId
        ? next.rules.keywords.items.find((x) => x.id === incomingId)
        : undefined;
      const unchangedLegacyRegex = Boolean(
        existingItem &&
          existingItem.isRegex &&
          command.item &&
          typeof command.item === 'object' &&
          'isRegex' in command.item &&
          command.item.isRegex === true &&
          'pattern' in command.item &&
          command.item.pattern === existingItem.pattern
      );
      const item = validateKeyword(command.item, {
          checkRegexSafety: !unchangedLegacyRegex,
        }),
        index = next.rules.keywords.items.findIndex((x) => x.id === item.id);
      assert(
        command.expected === undefined
          ? index < 0
          : index >= 0 &&
              digest(next.rules.keywords.items[index]) === command.expected,
        e.keywordModifiedReopen
      );
      if (index < 0) next.rules.keywords.items.push(item);
      else next.rules.keywords.items[index] = item;
      break;
    }
    case 'keyword.delete': {
      const item = next.rules.keywords.items.find((x) => x.id === command.id);
      assert(
        item !== undefined &&
          (command.expected === undefined || digest(item) === command.expected),
        e.keywordChangedRefresh
      );
      next.rules.keywords.items = next.rules.keywords.items.filter(
        (x) => x.id !== command.id
      );
      break;
    }
    case 'domain.save': {
      const item = validateDomainRule(command.item);
      const index = next.rules.domainFilter.items.findIndex(
        (x) => x.id === item.id
      );
      assert(
        command.expected === undefined
          ? index < 0
          : index >= 0 &&
              digest(next.rules.domainFilter.items[index]) === command.expected,
        e.domainModifiedReopen
      );
      if (index < 0) next.rules.domainFilter.items.push(item);
      else next.rules.domainFilter.items[index] = item;
      break;
    }
    case 'domain.delete': {
      const item = next.rules.domainFilter.items.find(
        (x) => x.id === command.id
      );
      assert(
        item !== undefined &&
          (command.expected === undefined || digest(item) === command.expected),
        e.domainChangedRefresh
      );
      next.rules.domainFilter.items = next.rules.domainFilter.items.filter(
        (x) => x.id !== command.id
      );
      break;
    }
    case 'cloudKeyword.toggle': {
      assert(
        typeof command.id === 'string' && command.id.trim().length > 0,
        e.invalidCloudKeywordId
      );
      assert(typeof command.enabled === 'boolean', e.expectBoolean('enabled'));
      const id = command.id.trim();
      next.disabledCloudKeywordIds = command.enabled
        ? next.disabledCloudKeywordIds.filter((x) => x !== id)
        : [...new Set([...next.disabledCloudKeywordIds, id])];
      break;
    }
    case 'cloudKeyword.customize': {
      assert(
        typeof command.sourceId === 'string' &&
          command.sourceId.trim().length > 0,
        e.invalidCloudKeywordId
      );
      const item = validateKeyword(command.item);
      assert(
        !next.rules.keywords.items.some((x) => x.id === item.id),
        e.duplicateCustomKeywordId
      );
      next.rules.keywords.items.push(item);
      next.rules.keywords.enabled = true;
      const sourceId = command.sourceId.trim();
      next.disabledCloudKeywordIds = [
        ...new Set([...next.disabledCloudKeywordIds, sourceId]),
      ];
      break;
    }
    case 'cloudLangGroup.toggle': {
      assert(isCloudKeywordLangGroup(command.group), e.invalidCloudLangGroup);
      assert(typeof command.enabled === 'boolean', e.expectBoolean('enabled'));
      // Materialize active defaults before toggling so first-time edits preserve defaults.
      const active = resolveEnabledCloudLangGroups(next);
      next.enabledCloudLangGroups = command.enabled
        ? [...new Set([...active, command.group])]
        : active.filter((group) => group !== command.group);
      break;
    }
    case 'target.disable': {
      const target = record(command.target, 'target');
      const kind = target.kind;
      const id = typeof target.id === 'string' ? target.id.trim() : '';
      assert(id.length > 0 && id.length <= 200, e.invalidDisableTarget);
      if (kind === 'cloud_keyword') {
        next.disabledCloudKeywordIds = [
          ...new Set([...next.disabledCloudKeywordIds, id]),
        ];
      } else if (kind === 'keyword') {
        const item = next.rules.keywords.items.find((x) => x.id === id);
        assert(item, e.targetNotFound);
        item.enabled = false;
      } else if (kind === 'domain') {
        const item = next.rules.domainFilter.items.find((x) => x.id === id);
        assert(item, e.targetNotFound);
        item.enabled = false;
      } else if (kind === 'pack_item') {
        const packId =
          typeof target.packId === 'string' ? target.packId.trim() : '';
        assert(packId.length > 0 && packId.length <= 100, e.invalidDisableTarget);
        const pack = (next.installedPacks ?? []).find((p) => p.id === packId);
        assert(pack, e.packNotFound);
        assert(packHasItemId(pack, id), e.targetNotFound);
        pack.disabledItemIds = [
          ...new Set([...(pack.disabledItemIds ?? []), id]),
        ];
      } else {
        throw new Error(e.invalidDisableTarget);
      }
      break;
    }
    case 'target.addExclude': {
      const target = record(command.target, 'target');
      const kind = target.kind;
      const id = typeof target.id === 'string' ? target.id.trim() : '';
      assert(
        id.length > 0 && id.length <= 200 && !isPrototypeKey(id),
        e.invalidDisableTarget
      );
      const word = normalizeSingleExcludeWord(command.word, e.invalidExcludeWord);
      const maxMsg = e.tooManyExcludeWords(MAX_KEYWORD_EXCLUDE_WORDS);
      if (kind === 'keyword') {
        const item = next.rules.keywords.items.find((x) => x.id === id);
        assert(item, e.targetNotFound);
        item.excludeWords = appendExcludeWord(item.excludeWords, word, maxMsg);
      } else if (kind === 'cloud_keyword') {
        const map = { ...(next.cloudKeywordExcludeWords ?? {}) };
        map[id] = appendExcludeWord(map[id], word, maxMsg);
        next.cloudKeywordExcludeWords = map;
      } else if (kind === 'pack_item') {
        const packId =
          typeof target.packId === 'string' ? target.packId.trim() : '';
        assert(
          packId.length > 0 && packId.length <= 100 && !isPrototypeKey(packId),
          e.invalidDisableTarget
        );
        const pack = (next.installedPacks ?? []).find((p) => p.id === packId);
        assert(pack, e.packNotFound);
        assert(
          Boolean(pack.keywords?.some((k) => k.id === id)),
          e.targetNotFound
        );
        const map = { ...(pack.keywordExcludeWords ?? {}) };
        map[id] = appendExcludeWord(map[id], word, maxMsg);
        pack.keywordExcludeWords = map;
      } else {
        throw new Error(e.invalidDisableTarget);
      }
      break;
    }
    case 'target.removeExclude': {
      const target = record(command.target, 'target');
      const kind = target.kind;
      const id = typeof target.id === 'string' ? target.id.trim() : '';
      assert(
        id.length > 0 && id.length <= 200 && !isPrototypeKey(id),
        e.invalidDisableTarget
      );
      const word = normalizeSingleExcludeWord(
        command.word,
        e.invalidExcludeWord
      ).toLowerCase();
      if (kind === 'keyword') {
        const item = next.rules.keywords.items.find((x) => x.id === id);
        assert(item, e.targetNotFound);
        const filtered = (item.excludeWords ?? []).filter(
          (w) => w.toLowerCase() !== word
        );
        if (filtered.length > 0) item.excludeWords = filtered;
        else delete item.excludeWords;
      } else if (kind === 'cloud_keyword') {
        if (
          next.cloudKeywordExcludeWords &&
          hasOwn(next.cloudKeywordExcludeWords, id)
        ) {
          const filtered = (next.cloudKeywordExcludeWords[id] ?? []).filter(
            (w) => w.toLowerCase() !== word
          );
          if (filtered.length > 0) {
            next.cloudKeywordExcludeWords[id] = filtered;
          } else {
            delete next.cloudKeywordExcludeWords[id];
          }
          if (Object.keys(next.cloudKeywordExcludeWords).length === 0) {
            delete next.cloudKeywordExcludeWords;
          }
        }
      } else if (kind === 'pack_item') {
        const packId =
          typeof target.packId === 'string' ? target.packId.trim() : '';
        assert(
          packId.length > 0 && packId.length <= 100 && !isPrototypeKey(packId),
          e.invalidDisableTarget
        );
        const pack = (next.installedPacks ?? []).find((p) => p.id === packId);
        assert(pack, e.packNotFound);
        if (pack.keywordExcludeWords && hasOwn(pack.keywordExcludeWords, id)) {
          const filtered = (pack.keywordExcludeWords[id] ?? []).filter(
            (w) => w.toLowerCase() !== word
          );
          if (filtered.length > 0) {
            pack.keywordExcludeWords[id] = filtered;
          } else {
            delete pack.keywordExcludeWords[id];
          }
          if (Object.keys(pack.keywordExcludeWords).length === 0) {
            delete pack.keywordExcludeWords;
          }
        }
      } else {
        throw new Error(e.invalidDisableTarget);
      }
      break;
    }
    case 'pack.install': {
      let payload: RulePackPayload;
      try {
        payload = validateRulePack(command.pack);
      } catch (err) {
        throw new Error(
          e.invalidRulePack(err instanceof Error ? err.message : String(err)),
          { cause: err }
        );
      }
      const packs = next.installedPacks ?? [];
      const existingIndex = packs.findIndex((p) => p.id === payload.id);
      if (existingIndex >= 0) {
        const existing = packs[existingIndex]!;
        const keptDisabled = existing.disabledItemIds?.filter((id) =>
          packHasItemId(payload, id)
        );
        const keptKeywordExclude: Record<string, string[]> = {};
        if (existing.keywordExcludeWords && payload.keywords) {
          const kwIdSet = new Set(payload.keywords.map((k) => k.id));
          for (const [id, words] of Object.entries(
            existing.keywordExcludeWords
          )) {
            if (kwIdSet.has(id) && words.length > 0) {
              keptKeywordExclude[id] = [...words];
            }
          }
        }
        const updated: InstalledRulePack = {
          ...payload,
          enabled: existing.enabled,
          installedAt: Date.now(),
          ...(keptDisabled && keptDisabled.length > 0
            ? { disabledItemIds: keptDisabled }
            : {}),
          ...(Object.keys(keptKeywordExclude).length > 0
            ? { keywordExcludeWords: keptKeywordExclude }
            : {}),
        };
        packs[existingIndex] = updated;
      } else {
        packs.push({
          ...payload,
          enabled: true,
          installedAt: Date.now(),
        });
      }
      next.installedPacks = packs;
      if (command.importAccountTags && payload.accountTags?.length) {
        const notes: Record<string, AccountNoteEntry> = {
          ...(next.accountNotes ?? {}),
        };
        for (const tag of payload.accountTags) {
          if (!hasOwn(notes, tag.uid)) {
            notes[tag.uid] = validateAccountNote(tag);
          }
        }
        const entries = Object.values(notes).sort(
          (a, b) => b.updatedAt - a.updatedAt
        );
        const capped: Record<string, AccountNoteEntry> = {};
        for (const entry of entries.slice(0, MAX_ACCOUNT_NOTES)) {
          capped[entry.uid] = entry;
        }
        if (Object.keys(capped).length > 0) {
          next.accountNotes = capped;
        }
      }
      break;
    }
    case 'pack.toggle': {
      assert(
        typeof command.id === 'string' && command.id.trim().length > 0,
        e.packNotFound
      );
      assert(typeof command.enabled === 'boolean', e.expectBoolean('enabled'));
      const packId = command.id.trim();
      const pack = (next.installedPacks ?? []).find((p) => p.id === packId);
      assert(pack, e.packNotFound);
      pack.enabled = command.enabled;
      break;
    }
    case 'pack.uninstall': {
      assert(
        typeof command.id === 'string' && command.id.trim().length > 0,
        e.packNotFound
      );
      const packId = command.id.trim();
      const packs = next.installedPacks ?? [];
      assert(
        packs.some((p) => p.id === packId),
        e.packNotFound
      );
      next.installedPacks = packs.filter((p) => p.id !== packId);
      break;
    }
    case 'account.save': {
      const entry = validateAccount(command.entry);
      if (command.list === 'white') {
        delete entry.expiresAt;
      }
      delete next.localBlocklistUids[entry.uid];
      delete next.whitelistUids[entry.uid];
      next[command.list === 'white' ? 'whitelistUids' : 'localBlocklistUids'][
        entry.uid
      ] = entry;
      break;
    }
    case 'account.delete':
      delete next[
        command.list === 'white' ? 'whitelistUids' : 'localBlocklistUids'
      ][command.uid];
      break;
    case 'note.save': {
      const note = validateAccountNote(command.note);
      const notes: Record<string, AccountNoteEntry> = {
        ...(next.accountNotes ?? {}),
      };
      notes[note.uid] = note;
      const entries = Object.values(notes).sort(
        (a, b) => b.updatedAt - a.updatedAt
      );
      const capped: Record<string, AccountNoteEntry> = {};
      for (const entry of entries.slice(0, MAX_ACCOUNT_NOTES)) {
        capped[entry.uid] = entry;
      }
      next.accountNotes = capped;
      break;
    }
    case 'note.delete': {
      assert(
        typeof command.uid === 'string' && UID.test(command.uid),
        e.uidNumericOnly
      );
      if (next.accountNotes && hasOwn(next.accountNotes, command.uid)) {
        delete next.accountNotes[command.uid];
        if (Object.keys(next.accountNotes).length === 0) {
          delete next.accountNotes;
        }
      }
      break;
    }
    case 'note.importPackTags': {
      assert(Array.isArray(command.tags), e.expectObject('tags'));
      const notes: Record<string, AccountNoteEntry> = {
        ...(next.accountNotes ?? {}),
      };
      for (const rawTag of command.tags) {
        const tag = validateAccountNote(rawTag);
        if (command.overwrite || !hasOwn(notes, tag.uid)) {
          notes[tag.uid] = tag;
        }
      }
      const entries = Object.values(notes).sort(
        (a, b) => b.updatedAt - a.updatedAt
      );
      const capped: Record<string, AccountNoteEntry> = {};
      for (const entry of entries.slice(0, MAX_ACCOUNT_NOTES)) {
        capped[entry.uid] = entry;
      }
      if (Object.keys(capped).length > 0) {
        next.accountNotes = capped;
      } else {
        delete next.accountNotes;
      }
      break;
    }
    default:
      throw new Error(e.unknownConfigField);
  }
  const validated = validateConfig(next);
  setActiveLocaleSetting(validated.locale);
  return validated;
}
export function mergeViewerProfile(
  previous: ViewerProfile | undefined,
  incoming: ViewerProfile
): ViewerProfile {
  if (!previous || previous.restId !== incoming.restId) {
    return incoming;
  }
  return {
    ...incoming,
    screenName: incoming.screenName || previous.screenName,
    accountAgeDays:
      incoming.screenName && incoming.accountAgeDays > 0
        ? incoming.accountAgeDays
        : previous.accountAgeDays > 0
          ? previous.accountAgeDays
          : incoming.accountAgeDays,
    followersCount:
      incoming.followersCount > 0
        ? incoming.followersCount
        : previous.followersCount,
  };
}
export function serialQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(work: () => Promise<T>): Promise<T> => {
    const pending = tail.then(work);
    tail = pending.catch(() => undefined);
    return pending;
  };
}

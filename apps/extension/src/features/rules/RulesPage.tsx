import { useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Feather,
  Globe,
  Hash,
  Languages,
  LayoutList,
  Magnet,
  MegaphoneOff,
  MessageCircle,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Type,
  Users,
  UserRoundCheck,
} from 'lucide-react';
import {
  createDefaultCrowdSnapshot,
  createDefaultFeedCleanerConfig,
  createDefaultPostXRayConfig,
  TWEET_LANGUAGE_CODES,
  getTweetLanguageLabel,
  resolveEnabledCloudLangGroups,
  type FilterConfig,
  type FilterRulesConfig,
  type KeywordRuleItem,
  type PostSignalSensitivity,
  type SceneModeKey,
  type SceneModeOverride,
  type TelemetryStripMode,
} from '@keepxclean/shared';
import {
  formatCount,
  getI18n,
  getPostXRayUiMessages,
  useI18n,
  usePostXRayUiI18n,
} from '../../i18n';
import { mutate, useApp } from '../../state/store';
import {
  Banner,
  Button,
  NumberField,
  Page,
  Panel,
  perform,
  Pill,
  ReloadXButton,
  Segmented,
  Setting,
  Switch,
} from '../../ui/components';
import { useFocusHighlight, useHashQuery } from '../../ui/useHashQuery';
import { RulesDryRunSandbox } from './RulesDryRunSandbox';

export const ruleDefinitions = [
  { key: 'replySpam', icon: MessageCircle },
  { key: 'grokFilter', icon: Bot },
  { key: 'engagementBait', icon: Magnet },
  { key: 'highFrequency', icon: Activity },
  { key: 'crowdBlock', icon: Users },
  { key: 'keywords', icon: Type },
  { key: 'domainFilter', icon: Globe },
  { key: 'tagSpam', icon: Hash },
  { key: 'accountQuality', icon: UserRoundCheck },
  { key: 'languageFilter', icon: Languages },
  { key: 'hidePromotedAds', icon: MegaphoneOff },
  { key: 'feedCleaner', icon: LayoutList },
] as const;

const SCENE_MODE_ORDER: SceneModeKey[] = [
  'for_you',
  'following',
  'lists',
  'communities',
  'explore',
  'reply',
  'search',
];

export function summarizeRule(
  key: keyof FilterRulesConfig,
  config: FilterConfig,
  cloudKeywords: KeywordRuleItem[] = []
): string {
  const { m, locale } = getI18n(config.locale);
  const pxr = getPostXRayUiMessages(config.locale);
  const rules = config.rules;
  const ruleEntry =
    key === 'feedCleaner'
      ? (rules.feedCleaner ?? createDefaultFeedCleanerConfig())
      : rules[key];
  if (!ruleEntry?.enabled && key !== 'keywords') {
    return m.rules.summary.disabled;
  }
  switch (key) {
    case 'replySpam': {
      const r = rules.replySpam;
      const parts: string[] = [];
      if (r.detectImpersonation) parts.push(m.rules.summary.impersonation);
      if (r.blockShortOrEmoji)
        parts.push(
          m.rules.summary.shortReply(
            r.minWeightedLength,
            Math.ceil(r.minWeightedLength / 2)
          )
        );
      if (r.blockBioLinkSpam)
        parts.push(
          m.rules.summary.bioLink(formatCount(r.bioLinkMaxFollowers, locale))
        );
      if (r.blockPureMediaReplies) parts.push(m.rules.summary.pureMedia);
      if (r.blockDuplicateReplies) parts.push(m.rules.summary.duplicateReplies);
      if (r.blockSniperReplies) {
        parts.push(
          `< ${r.sniperMaxLatencySeconds ?? 5}${pxr.sniperMaxLatencyUnit}`
        );
      }
      if (r.blockCrossThreadDuplicates) {
        parts.push(pxr.crossThreadDupTitle);
      }
      if (r.blockAiSlopReplies) {
        parts.push(pxr.aiSlopReplyTitle);
      }
      if (r.blockAllLowFollowerBlueReplies) {
        parts.push(
          m.rules.summary.blueReplyStrict(
            formatCount(r.blueReplyMaxFollowers ?? 2000, locale)
          )
        );
      } else if (r.blockBlueReplySpam) {
        parts.push(
          m.rules.summary.blueReplySpam(
            formatCount(r.blueReplyMaxFollowers ?? 2000, locale)
          )
        );
      }
      return parts.length
        ? parts.join(' · ')
        : m.rules.summary.enabledSelectItems;
    }
    case 'grokFilter': {
      const r = rules.grokFilter;
      const parts: string[] = [];
      if (r.protectOfficialGrok) parts.push(m.rules.summary.grokProtectOfficial);
      if (r.blockShortMentions) {
        parts.push(
          m.rules.summary.grokShortMentions(
            r.maxMentionWeightedLength,
            Math.ceil(r.maxMentionWeightedLength / 2)
          )
        );
      }
      if (r.hideGrokReplies) parts.push(m.rules.summary.grokHideReplies);
      return parts.length
        ? parts.join(' · ')
        : m.rules.summary.enabledSelectItems;
    }
    case 'engagementBait': {
      const r = rules.engagementBait;
      const parts: string[] = [];
      if (r.blockCommentGiveaway) parts.push(m.rules.summary.giveaway);
      if (r.blockFollowBack) parts.push(m.rules.summary.followBack);
      return parts.length
        ? m.rules.summary.engagementPrefix(parts.join(' · '))
        : m.rules.summary.enabledSelectItems;
    }
    case 'highFrequency': {
      const r = rules.highFrequency;
      const parts: string[] = [];
      if (r.dailyAverageEnabled) {
        let dailyPart = m.rules.summary.highFreqDaily(r.maxDailyTweets);
        if (r.dailyAverageMaxFollowers > 0) {
          dailyPart += ` (${m.rules.summary.highFreqDailyFollowers(
            formatCount(r.dailyAverageMaxFollowers, locale)
          )})`;
        }
        parts.push(dailyPart);
        if (r.dailyAverageExemptReplies) {
          parts.push(m.rules.summary.highFreqReplyExempt);
        }
      }
      if (r.slidingWindowEnabled) {
        parts.push(
          m.rules.summary.highFreqWindow(
            r.slidingWindowHours,
            r.slidingWindowMaxTweets
          )
        );
      }
      if (r.maxTopLevelRepliesPerAuthor > 0) {
        parts.push(
          m.rules.summary.highFreqTopLevelReplies(r.maxTopLevelRepliesPerAuthor)
        );
      }
      return parts.length
        ? parts.join(' · ')
        : m.rules.summary.enabledSelectItems;
    }
    case 'crowdBlock':
      return m.rules.summary.crowdBlock(rules.crowdBlock.minBlockCount);
    case 'keywords': {
      const activeLocal = rules.keywords.items.filter((k) => k.enabled).length;
      const localPart = rules.keywords.enabled
        ? m.rules.summary.keywordsLocalOn(activeLocal)
        : m.rules.summary.keywordsLocalOff;
      const disabledCloudSet = new Set(config.disabledCloudKeywordIds);
      const enabledGroups = new Set(resolveEnabledCloudLangGroups(config));
      const totalCloud = cloudKeywords.filter((k) => k.enabled).length;
      const activeCloud = cloudKeywords.filter(
        (k) =>
          k.enabled &&
          !disabledCloudSet.has(k.id) &&
          enabledGroups.has(k.langGroup ?? 'universal')
      ).length;
      const cloudPart = config.enableCloudKeywords
        ? activeCloud === totalCloud
          ? m.rules.summary.keywordsCloudAll(activeCloud)
          : m.rules.summary.keywordsCloudPartial(activeCloud, totalCloud)
        : m.rules.summary.keywordsCloudOff;
      return `${localPart} · ${cloudPart}`;
    }
    case 'domainFilter': {
      const items = rules.domainFilter.items;
      const total = items.length;
      const active = items.filter((d) => d.enabled).length;
      if (total === 0) return m.rules.summary.domainEmpty;
      return active === total
        ? m.rules.summary.domainActive(active)
        : m.rules.summary.domainPartial(active, total);
    }
    case 'tagSpam':
      return m.rules.summary.tagSpam(
        rules.tagSpam.maxHashtags,
        rules.tagSpam.maxCashtags
      );
    case 'accountQuality': {
      const r = rules.accountQuality;
      const parts: string[] = [];
      if (r.minAccountAgeDays > 0)
        parts.push(m.rules.summary.minAge(r.minAccountAgeDays));
      if (r.blockDefaultAvatarInReplies)
        parts.push(m.rules.summary.defaultAvatar);
      parts.push(m.rules.summary.followRatio(r.maxFollowRatio));
      return parts.join(' · ');
    }
    case 'languageFilter': {
      const r = rules.languageFilter;
      if (!r.languages.length) {
        return m.rules.summary.langEmpty;
      }
      const labels = r.languages
        .map((code) => getTweetLanguageLabel(code, locale))
        .slice(0, 5);
      const sep = locale.startsWith('zh') || locale === 'ja' ? '、' : ', ';
      return m.rules.summary.langSummary(
        r.mode,
        labels.join(sep),
        r.languages.length,
        r.languages.length > 5
      );
    }
    case 'hidePromotedAds':
      return m.rules.summary.hideAds;
    case 'feedCleaner': {
      const r = rules.feedCleaner ?? createDefaultFeedCleanerConfig();
      const parts: string[] = [];
      if (r.stripDiscoverMore) parts.push(pxr.feedCleanerDiscoverMoreTitle);
      if (r.stripWhoToFollow) parts.push(pxr.feedCleanerWhoToFollowTitle);
      if (r.stripCommunitiesToJoin) parts.push(pxr.feedCleanerCommunitiesTitle);
      if (r.stripPremiumUpsells) parts.push(pxr.feedCleanerUpsellsTitle);
      return parts.length
        ? parts.join(' · ')
        : m.rules.summary.enabledSelectItems;
    }
  }
}

export function Presets({ config }: { config: FilterConfig }) {
  const { m } = useI18n();
  const presets = [
    {
      id: 'light',
      title: m.presets.lightTitle,
      icon: Feather,
      desc: m.presets.lightDesc,
    },
    {
      id: 'standard',
      title: m.presets.standardTitle,
      badge: m.presets.standardBadge,
      icon: SlidersHorizontal,
      desc: m.presets.standardDesc,
    },
    {
      id: 'strict',
      title: m.presets.strictTitle,
      icon: Sparkles,
      desc: m.presets.strictDesc,
    },
  ] as const;
  return (
    <div className="presets">
      {presets.map((p) => (
        <button
          type="button"
          className="preset"
          key={p.id}
          aria-pressed={config.preset === p.id}
          onClick={() => perform({ type: 'config.preset', preset: p.id })}
        >
          <span className="row">
            <p.icon size={16} />
            <strong>{p.title}</strong>
            {'badge' in p && p.badge && <Pill>{p.badge}</Pill>}
            {config.preset === p.id && (
              <Check className="preset-mark" size={15} />
            )}
          </span>
          <p>{p.desc}</p>
        </button>
      ))}
    </div>
  );
}

export function Presentation({
  config,
  onChanged,
}: {
  config: FilterConfig;
  onChanged?: () => void;
}) {
  const { m } = useI18n();
  return (
    <Segmented
      label={m.presets.presentationLabel}
      value={config.interceptionMode}
      options={[
        { value: 'collapse', label: m.presets.modeCollapse },
        { value: 'strip', label: m.presets.modeStrip },
      ]}
      onChange={(interceptionMode) => {
        if (interceptionMode !== config.interceptionMode) {
          perform({ type: 'config.patch', patch: { interceptionMode } });
          onChanged?.();
        }
      }}
    />
  );
}

export function rulePatch(
  key: keyof FilterRulesConfig,
  field: string,
  value: number | boolean | string | string[]
) {
  return mutate({
    type: 'config.patch',
    patch: { rules: { [key]: { [field]: value } } },
  });
}

export function RulesPage() {
  const { data } = useApp();
  const { m, locale } = useI18n();
  const pxr = usePostXRayUiI18n();
  const { config, snapshot = createDefaultCrowdSnapshot() } = data!;
  const postXRay = {
    ...createDefaultPostXRayConfig(),
    ...(config.postXRay ?? {}),
  };
  const feedCleaner =
    config.rules.feedCleaner ?? createDefaultFeedCleanerConfig();
  const hashQuery = useHashQuery();
  const focusRuleParam = hashQuery.get('focus') || hashQuery.get('rule');
  const validRuleFocus = ruleDefinitions.some((r) => r.key === focusRuleParam)
    ? focusRuleParam
    : null;
  const [expanded, setExpanded] = useState<string | null>(validRuleFocus);
  const [modeChanged, setModeChanged] = useState(false);

  const sceneModes = config.sceneModes ?? {};
  const overrideCount = SCENE_MODE_ORDER.filter(
    (scene) => sceneModes[scene] && sceneModes[scene] !== 'inherit'
  ).length;
  const hasBypassScene = SCENE_MODE_ORDER.some(
    (scene) => sceneModes[scene] === 'bypass'
  );
  const [sceneModesOpen, setSceneModesOpen] = useState(overrideCount > 0);

  useEffect(() => {
    if (validRuleFocus) {
      setExpanded(validRuleFocus);
    }
  }, [hashQuery, validRuleFocus]);

  const activeFocusId = useFocusHighlight(validRuleFocus);

  const numericFields: Partial<
    Record<
      keyof FilterRulesConfig,
      {
        field: string;
        title: string;
        unit?: string;
        min?: number;
        step?: number;
        max?: number;
      }[]
    >
  > = {
    replySpam: [
      {
        field: 'minWeightedLength',
        title: m.rules.fields.minWeightedLength.title,
        unit: m.rules.fields.minWeightedLength.unit,
        min: 1,
        max: 24,
      },
      {
        field: 'bioLinkMaxFollowers',
        title: m.rules.fields.bioLinkMaxFollowers.title,
        unit: m.rules.fields.bioLinkMaxFollowers.unit,
        min: 0,
        step: 50,
        max: 5000,
      },
      {
        field: 'blueReplyMaxFollowers',
        title: m.rules.fields.blueReplyMaxFollowers.title,
        unit: m.rules.fields.blueReplyMaxFollowers.unit,
        min: 0,
        step: 100,
        max: 20000,
      },
      {
        field: 'sniperMaxLatencySeconds',
        title: pxr.sniperMaxLatencyLabel,
        unit: pxr.sniperMaxLatencyUnit,
        min: 1,
        step: 1,
        max: 15,
      },
    ],
    grokFilter: [
      {
        field: 'maxMentionWeightedLength',
        title: m.rules.fields.maxMentionWeightedLength.title,
        unit: m.rules.fields.maxMentionWeightedLength.unit,
        min: 1,
        max: 64,
      },
    ],
    highFrequency: [
      {
        field: 'maxDailyTweets',
        title: m.rules.fields.maxDailyTweets.title,
        unit: m.rules.fields.maxDailyTweets.unit,
        min: 1,
        max: 300,
        step: 1,
      },
      {
        field: 'dailyAverageMaxFollowers',
        title: m.rules.fields.dailyAverageMaxFollowers.title,
        unit: m.rules.fields.dailyAverageMaxFollowers.unit,
        min: 0,
        step: 500,
        max: 50000,
      },
      {
        field: 'slidingWindowHours',
        title: m.rules.fields.slidingWindowHours.title,
        unit: m.rules.fields.slidingWindowHours.unit,
        min: 0.1,
        step: 0.1,
        max: 24,
      },
      {
        field: 'slidingWindowMaxTweets',
        title: m.rules.fields.slidingWindowMaxTweets.title,
        unit: m.rules.fields.slidingWindowMaxTweets.unit,
        min: 1,
        max: 60,
      },
      {
        field: 'maxTopLevelRepliesPerAuthor',
        title: m.rules.fields.maxTopLevelRepliesPerAuthor.title,
        unit: m.rules.fields.maxTopLevelRepliesPerAuthor.unit,
        min: 0,
        step: 1,
        max: 20,
      },
    ],
    crowdBlock: [
      {
        field: 'minBlockCount',
        title: m.rules.fields.minBlockCount.title,
        unit: m.rules.fields.minBlockCount.unit,
        min: 1,
        max: 20,
      },
    ],
    tagSpam: [
      {
        field: 'maxHashtags',
        title: m.rules.fields.maxHashtags.title,
        unit: m.rules.fields.maxHashtags.unit,
        max: 20,
      },
      {
        field: 'maxCashtags',
        title: m.rules.fields.maxCashtags.title,
        unit: m.rules.fields.maxCashtags.unit,
        max: 20,
      },
    ],
    accountQuality: [
      {
        field: 'minAccountAgeDays',
        title: m.rules.fields.minAccountAgeDays.title,
        unit: m.rules.fields.minAccountAgeDays.unit,
        max: 90,
      },
      {
        field: 'maxFollowRatio',
        title: m.rules.fields.maxFollowRatio.title,
        unit: m.rules.fields.maxFollowRatio.unit,
        step: 0.1,
      },
      {
        field: 'minFollowingForRatioCheck',
        title: m.rules.fields.minFollowingForRatioCheck.title,
        unit: m.rules.fields.minFollowingForRatioCheck.unit,
      },
    ],
  };

  const booleanFields: Partial<
    Record<
      keyof FilterRulesConfig,
      { field: string; title: string; desc?: string }[]
    >
  > = {
    replySpam: [
      {
        field: 'detectImpersonation',
        title: m.rules.fields.detectImpersonation,
      },
      { field: 'blockShortOrEmoji', title: m.rules.fields.blockShortOrEmoji },
      { field: 'blockBioLinkSpam', title: m.rules.fields.blockBioLinkSpam },
      {
        field: 'blockPureMediaReplies',
        title: m.rules.fields.blockPureMediaReplies,
      },
      {
        field: 'blockDuplicateReplies',
        title: m.rules.fields.blockDuplicateReplies,
      },
      {
        field: 'blockSniperReplies',
        title: pxr.sniperReplyTitle,
        desc: pxr.sniperReplyDesc,
      },
      {
        field: 'blockCrossThreadDuplicates',
        title: pxr.crossThreadDupTitle,
        desc: pxr.crossThreadDupDesc,
      },
      {
        field: 'blockAiSlopReplies',
        title: pxr.aiSlopReplyTitle,
        desc: pxr.aiSlopReplyDesc,
      },
      {
        field: 'blockBlueReplySpam',
        title: m.rules.fields.blockBlueReplySpam,
      },
      {
        field: 'blockAllLowFollowerBlueReplies',
        title: m.rules.fields.blockAllLowFollowerBlueReplies,
      },
    ],
    grokFilter: [
      {
        field: 'protectOfficialGrok',
        title: m.rules.fields.protectOfficialGrok,
      },
      {
        field: 'blockShortMentions',
        title: m.rules.fields.blockShortMentions,
      },
      {
        field: 'hideGrokReplies',
        title: m.rules.fields.hideGrokReplies,
      },
    ],
    engagementBait: [
      {
        field: 'blockCommentGiveaway',
        title: m.rules.fields.blockCommentGiveaway,
      },
      { field: 'blockFollowBack', title: m.rules.fields.blockFollowBack },
    ],
    highFrequency: [
      {
        field: 'dailyAverageEnabled',
        title: m.rules.fields.dailyAverageEnabled,
      },
      {
        field: 'dailyAverageExemptReplies',
        title: m.rules.fields.dailyAverageExemptReplies,
      },
      {
        field: 'slidingWindowEnabled',
        title: m.rules.fields.slidingWindowEnabled,
      },
    ],
    accountQuality: [
      {
        field: 'blockDefaultAvatarInReplies',
        title: m.rules.fields.blockDefaultAvatarInReplies,
      },
    ],
    feedCleaner: [
      {
        field: 'stripDiscoverMore',
        title: pxr.feedCleanerDiscoverMoreTitle,
        desc: pxr.feedCleanerDiscoverMoreDesc,
      },
      {
        field: 'stripWhoToFollow',
        title: pxr.feedCleanerWhoToFollowTitle,
        desc: pxr.feedCleanerWhoToFollowDesc,
      },
      {
        field: 'stripCommunitiesToJoin',
        title: pxr.feedCleanerCommunitiesTitle,
        desc: pxr.feedCleanerCommunitiesDesc,
      },
      {
        field: 'stripPremiumUpsells',
        title: pxr.feedCleanerUpsellsTitle,
        desc: pxr.feedCleanerUpsellsDesc,
      },
    ],
  };

  return (
    <Page
      title={m.rules.pageTitle}
      description={m.rules.pageDesc}
      action={
        <div className="row" style={{ gap: 8 }}>
          {config.preset === 'custom' ? (
            <>
              <Pill kind="neutral">{m.presets.customBadge}</Pill>
              <Button
                variant="sm"
                onClick={() =>
                  perform({ type: 'config.preset', preset: 'standard' })
                }
              >
                <RotateCcw size={13} />
                {m.presets.restoreStandard}
              </Button>
            </>
          ) : (
            <Pill>{m.presets.liveBadge}</Pill>
          )}
        </div>
      }
    >
      {!config.enabled && (
        <Banner
          kind="warning"
          action={
            <div className="row" style={{ gap: 8 }}>
              <ReloadXButton />
              <Button
                variant="primary sm"
                onClick={() =>
                  perform({ type: 'config.patch', patch: { enabled: true } })
                }
              >
                <Play size={13} />
                {m.rules.resumeCleaning}
              </Button>
            </div>
          }
        >
          {m.rules.pausedBanner}
        </Banner>
      )}

      <div className={!config.enabled ? 'stack paused-dim' : 'stack'}>
        <Panel title={m.rules.strengthTitle} description={m.rules.strengthDesc}>
          <Presets config={config} />
          <Setting
            title={m.rules.presentationTitle}
            description={m.rules.presentationDesc}
          >
            <div className="row" style={{ gap: 8 }}>
              {modeChanged && <ReloadXButton label={m.common.reloadXApply} />}
              <Presentation
                config={config}
                onChanged={() => setModeChanged(true)}
              />
            </div>
          </Setting>
          <div className="scene-modes-box">
            <button
              type="button"
              className="scene-modes-toggle"
              aria-expanded={sceneModesOpen}
              onClick={() => setSceneModesOpen((open) => !open)}
            >
              <div>
                <h3>{m.rules.sceneModes.title}</h3>
                <p className="small muted">{m.rules.sceneModes.desc}</p>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <Pill kind={overrideCount > 0 ? '' : 'neutral'}>
                  {overrideCount > 0
                    ? m.rules.sceneModes.overrideCount(overrideCount)
                    : m.rules.sceneModes.allInherit}
                </Pill>
                {sceneModesOpen ? (
                  <ChevronDown size={16} />
                ) : (
                  <ChevronRight size={16} />
                )}
              </div>
            </button>
            {sceneModesOpen && (
              <div className="scene-modes-grid">
                {SCENE_MODE_ORDER.map((sceneKey) => {
                  const currentMode: SceneModeOverride =
                    sceneModes[sceneKey] ?? 'inherit';
                  return (
                    <div
                      className="scene-modes-row"
                      key={sceneKey}
                      data-scene-mode-row={sceneKey}
                    >
                      <span className="small" style={{ fontWeight: 550 }}>
                        {m.rules.sceneModes.scenes[sceneKey]}
                      </span>
                      <Segmented<SceneModeOverride>
                        label={m.rules.sceneModes.scenes[sceneKey]}
                        value={currentMode}
                        options={[
                          {
                            value: 'inherit',
                            label: m.rules.sceneModes.modes.inherit,
                          },
                          {
                            value: 'collapse',
                            label: m.rules.sceneModes.modes.collapse,
                          },
                          {
                            value: 'strip',
                            label: m.rules.sceneModes.modes.strip,
                          },
                          {
                            value: 'bypass',
                            label: m.rules.sceneModes.modes.bypass,
                          },
                        ]}
                        onChange={(nextMode) => {
                          if (nextMode !== currentMode) {
                            perform({
                              type: 'config.patch',
                              patch: { sceneModes: { [sceneKey]: nextMode } },
                            });
                            setModeChanged(true);
                          }
                        }}
                      />
                    </div>
                  );
                })}
                {hasBypassScene && (
                  <Banner>{m.rules.sceneModes.bypassNote}</Banner>
                )}
                <Banner>{m.rules.sceneModes.bookmarksNote}</Banner>
                {overrideCount > 0 && (
                  <div className="row" style={{ justifyContent: 'flex-end' }}>
                    <Button
                      variant="ghost sm"
                      onClick={() => {
                        perform({
                          type: 'config.patch',
                          patch: {
                            sceneModes: {
                              for_you: 'inherit',
                              following: 'inherit',
                              lists: 'inherit',
                              communities: 'inherit',
                              explore: 'inherit',
                              reply: 'inherit',
                              search: 'inherit',
                            },
                          },
                        });
                        setModeChanged(true);
                      }}
                    >
                      <RotateCcw size={13} />
                      {m.rules.sceneModes.resetAllBtn}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </Panel>

        <div className="row between">
          <h2>{m.rules.dimensionsHeading}</h2>
          <span className="small muted">
            {m.rules.enabledCount(
              ruleDefinitions.filter((r) =>
                r.key === 'feedCleaner'
                  ? feedCleaner.enabled
                  : Boolean(config.rules[r.key]?.enabled)
              ).length,
              ruleDefinitions.length
            )}
          </span>
        </div>

        <div className="rule-list">
          {ruleDefinitions.map((rule) => {
            const def = m.rules.defs[rule.key];
            const open = expanded === rule.key;
            const ruleState =
              rule.key === 'feedCleaner'
                ? feedCleaner
                : config.rules[rule.key];
            const ruleEnabled = Boolean(ruleState?.enabled);
            const isFocused = activeFocusId === rule.key;
            const values = (ruleState ?? {}) as unknown as Record<
              string,
              number | boolean
            >;
            return (
              <section
                className={`rule-item${isFocused ? ' focus-highlight' : ''}`}
                key={rule.key}
                data-rule-key={rule.key}
                data-focus-id={rule.key}
                data-focused={isFocused ? 'true' : undefined}
                data-disabled={String(!ruleEnabled)}
              >
                <div className="rule-summary">
                  <button
                    type="button"
                    className="rule-open"
                    aria-expanded={open}
                    aria-controls={`rule-${rule.key}`}
                    onClick={() => setExpanded(open ? null : rule.key)}
                  >
                    <span className="rule-icon">
                      <rule.icon size={19} />
                    </span>
                    <span className="grow">
                      <h3>{def.title}</h3>
                      <span className="small muted">
                        {summarizeRule(
                          rule.key,
                          config,
                          snapshot.cloudKeywords
                        )}
                      </span>
                    </span>
                  </button>
                  <Switch
                    label={m.rules.enableRule(def.title)}
                    checked={ruleEnabled}
                    onChange={(value) =>
                      void rulePatch(rule.key, 'enabled', value).catch(
                        () => undefined
                      )
                    }
                  />
                  <button
                    type="button"
                    className="rule-chevron"
                    aria-label={m.rules.expandParams(open, def.title)}
                    aria-expanded={open}
                    onClick={() => setExpanded(open ? null : rule.key)}
                  >
                    {open ? (
                      <ChevronDown size={16} />
                    ) : (
                      <ChevronRight size={16} />
                    )}
                  </button>
                </div>
                {open && (
                  <div id={`rule-${rule.key}`} className="rule-detail stack">
                    {numericFields[rule.key] && (
                      <div className="detail-grid">
                        {numericFields[rule.key]!.map((field) => (
                          <NumberField
                            key={field.field}
                            label={field.title}
                            value={Number(values[field.field] ?? 0)}
                            min={field.min}
                            step={field.step}
                            sliderMax={field.max}
                            unit={field.unit}
                            onCommit={(value) =>
                              rulePatch(rule.key, field.field, value)
                            }
                          />
                        ))}
                      </div>
                    )}
                    {booleanFields[rule.key]?.map((field) => (
                      <Setting
                        key={field.field}
                        title={field.title}
                        description={field.desc}
                      >
                        <Switch
                          label={field.title}
                          checked={Boolean(values[field.field])}
                          onChange={(value) =>
                            void rulePatch(rule.key, field.field, value).catch(
                              () => undefined
                            )
                          }
                        />
                      </Setting>
                    ))}
                    {rule.key === 'languageFilter' && (
                      <div className="stack-sm">
                        <Setting
                          title={m.rules.langModeTitle}
                          description={m.rules.langModeDesc}
                        >
                          <Segmented
                            label={m.rules.langModeTitle}
                            value={config.rules.languageFilter.mode}
                            options={[
                              { value: 'allow', label: m.rules.langModeAllow },
                              { value: 'block', label: m.rules.langModeBlock },
                            ]}
                            onChange={(mode) => {
                              if (mode !== config.rules.languageFilter.mode) {
                                void rulePatch(
                                  'languageFilter',
                                  'mode',
                                  mode
                                ).catch(() => undefined);
                              }
                            }}
                          />
                        </Setting>
                        <div className="stack-sm" style={{ gap: 8 }}>
                          <div className="row between wrap" style={{ gap: 8 }}>
                            <span
                              className="field-label"
                              style={{ marginBottom: 0 }}
                            >
                              {config.rules.languageFilter.mode === 'allow'
                                ? m.rules.langAllowHeading
                                : m.rules.langBlockHeading}
                            </span>
                            <span className="small muted">
                              {m.rules.langSelectedCount(
                                config.rules.languageFilter.languages.length
                              )}
                            </span>
                          </div>
                          <div
                            className="lang-grid"
                            role="group"
                            aria-label={m.rules.langGridAria}
                          >
                            {TWEET_LANGUAGE_CODES.map((code) => {
                              const active =
                                config.rules.languageFilter.languages.includes(
                                  code
                                );
                              return (
                                <button
                                  type="button"
                                  key={code}
                                  className="lang-chip"
                                  aria-pressed={active}
                                  onClick={() => {
                                    const current =
                                      config.rules.languageFilter.languages;
                                    const next = active
                                      ? current.filter((c) => c !== code)
                                      : [...current, code];
                                    void rulePatch(
                                      'languageFilter',
                                      'languages',
                                      next
                                    ).catch(() => undefined);
                                  }}
                                >
                                  <span>
                                    {getTweetLanguageLabel(code, locale)}
                                  </span>
                                  <span className="lang-code">{code}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                    <Banner>{def.note}</Banner>
                    {rule.key === 'keywords' && (
                      <div>
                        <a className="btn sm" href="#/keywords">
                          {m.rules.manageKeywordsLink}
                        </a>
                      </div>
                    )}
                    {rule.key === 'domainFilter' && (
                      <div>
                        <a className="btn sm" href="#/keywords?tab=domains">
                          {m.rules.manageDomainsLink}
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>

        <Panel
          data-kxc-post-xray-panel="true"
          title={pxr.postXRaySectionTitle}
          description={pxr.postXRaySectionDesc}
        >
          <Setting title={pxr.telemetryModeLabel}>
            <Segmented<TelemetryStripMode>
              label={pxr.telemetryModeLabel}
              value={postXRay.telemetryMode}
              options={[
                {
                  value: 'signals_only',
                  label: pxr.telemetryModeSignalsOnly,
                },
                {
                  value: 'always_main',
                  label: pxr.telemetryModeAlwaysMain,
                },
                { value: 'off', label: pxr.telemetryModeOff },
              ]}
              onChange={(telemetryMode) =>
                perform({
                  type: 'config.patch',
                  patch: {
                    postXRay: { ...postXRay, telemetryMode },
                  },
                })
              }
            />
          </Setting>
          <Setting
            title={pxr.enablePositiveTitle}
            description={pxr.enablePositiveDesc}
          >
            <Switch
              label={pxr.enablePositiveTitle}
              checked={postXRay.enablePositiveSignals}
              onChange={(enablePositiveSignals) =>
                perform({
                  type: 'config.patch',
                  patch: {
                    postXRay: { ...postXRay, enablePositiveSignals },
                  },
                })
              }
            />
          </Setting>
          {postXRay.enablePositiveSignals && (
            <Setting title={pxr.sensitivityLabel}>
              <Segmented<PostSignalSensitivity>
                label={pxr.sensitivityLabel}
                value={postXRay.sensitivity}
                options={[
                  { value: 'strict', label: pxr.sensitivityStrict },
                  { value: 'balanced', label: pxr.sensitivityBalanced },
                  { value: 'broad', label: pxr.sensitivityBroad },
                ]}
                onChange={(sensitivity) =>
                  perform({
                    type: 'config.patch',
                    patch: {
                      postXRay: { ...postXRay, sensitivity },
                    },
                  })
                }
              />
            </Setting>
          )}
          <Setting
            title={pxr.enableForensicTitle}
            description={pxr.enableForensicDesc}
          >
            <Switch
              label={pxr.enableForensicTitle}
              checked={postXRay.enableForensicSignals}
              onChange={(enableForensicSignals) =>
                perform({
                  type: 'config.patch',
                  patch: {
                    postXRay: { ...postXRay, enableForensicSignals },
                  },
                })
              }
            />
          </Setting>
          <Setting
            title={pxr.captureTopSignalsTitle}
            description={pxr.captureTopSignalsDesc}
          >
            <Switch
              label={pxr.captureTopSignalsTitle}
              checked={postXRay.captureTopSignals}
              onChange={(captureTopSignals) =>
                perform({
                  type: 'config.patch',
                  patch: {
                    postXRay: { ...postXRay, captureTopSignals },
                  },
                })
              }
            />
          </Setting>
        </Panel>

        <Panel title={m.rules.exemptionsTitle} description={m.rules.exemptionsDesc}>
          <Setting
            title={m.rules.exemptFollowingTitle}
            description={m.rules.exemptFollowingDesc}
          >
            <Switch
              label={m.rules.exemptFollowingTitle}
              checked={config.exemptFollowing}
              onChange={(exemptFollowing) =>
                perform({ type: 'config.patch', patch: { exemptFollowing } })
              }
            />
          </Setting>
          <Setting
            title={m.rules.exemptFollowersTitle}
            description={m.rules.exemptFollowersDesc}
          >
            <Switch
              label={m.rules.exemptFollowersTitle}
              checked={config.exemptFollowers}
              onChange={(exemptFollowers) =>
                perform({ type: 'config.patch', patch: { exemptFollowers } })
              }
            />
          </Setting>
          <Setting
            title={m.rules.profileBadgeOnlyTitle}
            description={m.rules.profileBadgeOnlyDesc}
          >
            <Switch
              label={m.rules.profileBadgeOnlyTitle}
              checked={config.profileSceneBadgeOnly}
              onChange={(profileSceneBadgeOnly) =>
                perform({
                  type: 'config.patch',
                  patch: { profileSceneBadgeOnly },
                })
              }
            />
          </Setting>
        </Panel>

        <RulesDryRunSandbox
          config={config}
          snapshot={snapshot}
          onJumpToRule={(ruleKey) => {
            setExpanded(ruleKey);
            requestAnimationFrame(() => {
              document
                .querySelector(`[data-rule-key="${ruleKey}"]`)
                ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
            });
          }}
        />
      </div>
    </Page>
  );
}

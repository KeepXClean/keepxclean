import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpRight,
  Ban,
  Download,
  FlaskConical,
  Tag,
  UserRoundCheck,
} from 'lucide-react';
import {
  getBlockReasonLabels,
  getPostXRayMessages,
  getXRayMessages,
  inferObjectiveBlockTag,
  INLINE_NEWBIE_MAX_AGE_DAYS,
  MAX_KEYWORD_EXCLUDE_WORD_LENGTH,
  OBJECTIVE_BLOCK_REASON_TAGS,
  type AboutAccountRecord,
  type BlockReasonTag,
  type CrowdAccountEntry,
  type ExtractedAuthor,
  type FilterConfig,
  type ImpersonatedTargetInfo,
  type InterceptionDecision,
  type MatchedTarget,
  type NativeTweetActionKind,
  type QuickPeekThreadResult,
  type SupportedLocale,
  type TriggeredRuleId,
} from '@keepxclean/shared';
import {
  formatCount,
  useI18n,
  usePostXRayUiI18n,
  useXRayUiI18n,
  type ExtensionMessages,
} from '../i18n';
import { openOptions } from '../services/client';
import { mutate, useApp } from '../state/store';
import {
  PostXRayPopover,
  type PostXRayPopoverRequest,
} from './PostXRayPopover';
import {
  QuickTagPopover,
  resolveEffectiveAccountNote,
  type QuickTagRequest,
} from './QuickTagPopover';
import {
  QuickPeekPopover,
  type QuickPeekRequest,
} from './QuickPeekPopover';
import {
  Banner,
  BrandIcon,
  Button,
  Loading,
  LoadError,
  Modal,
  perform,
  Pill,
  SaveError,
  SaveStatus,
  Switch,
  ThemeCycleButton,
} from '../ui/components';
import { resolveThemeSetting } from '../ui/theme';
import { QuickControls } from '../features/quick-controls/QuickControls';
import { OnboardingCard } from '../features/quick-controls/OnboardingCard';
import { ParseHealthBanner } from '../features/quick-controls/ParseHealthBanner';
import { ImportWizard } from '../features/accounts/ImportWizard';
import { OperationToasts } from '../features/history/Operations';
import type {
  DomController,
  InlineItem,
  QuickPeekMediaTrigger,
} from './dom-controller';
import { UID } from '../services/validation';
import { PROTO_POLLUTION_KEYS } from '../services/schema';

const SAFE_QUERY_VALUE_RE = /^[a-zA-Z0-9_.:-]{1,200}$/;

const RULE_TARGET_TO_OPTIONS: Record<
  string,
  { page: string; query?: Record<string, string> }
> = {
  local_blocklist: { page: 'accounts' },
  rule_pack: { page: 'keywords', query: { tab: 'packs' } },
  keywords: { page: 'keywords', query: { tab: 'custom' } },
  domainFilter: { page: 'rules', query: { focus: 'domainFilter' } },
  crowdBlock: { page: 'rules', query: { focus: 'crowdBlock' } },
  highFrequency: { page: 'rules', query: { focus: 'highFrequency' } },
  replySpam: { page: 'rules', query: { focus: 'replySpam' } },
  engagementBait: { page: 'rules', query: { focus: 'engagementBait' } },
  tagSpam: { page: 'rules', query: { focus: 'tagSpam' } },
  accountQuality: { page: 'rules', query: { focus: 'accountQuality' } },
  languageFilter: { page: 'rules', query: { focus: 'languageFilter' } },
  hidePromotedAds: { page: 'rules', query: { focus: 'hidePromotedAds' } },
  grokFilter: { page: 'rules', query: { focus: 'grokFilter' } },
};

const RULE_ID_FALLBACK: Record<
  TriggeredRuleId,
  { page: string; query?: Record<string, string> }
> = {
  local_blocklist: { page: 'accounts' },
  crowd_block: { page: 'rules', query: { focus: 'crowdBlock' } },
  high_frequency_daily: { page: 'rules', query: { focus: 'highFrequency' } },
  high_frequency_window: { page: 'rules', query: { focus: 'highFrequency' } },
  keyword: { page: 'keywords', query: { tab: 'custom' } },
  cloud_keyword: { page: 'keywords', query: { tab: 'cloud' } },
  reply_spam: { page: 'rules', query: { focus: 'replySpam' } },
  impersonation: { page: 'rules', query: { focus: 'replySpam' } },
  engagement_bait: { page: 'rules', query: { focus: 'engagementBait' } },
  tag_spam: { page: 'rules', query: { focus: 'tagSpam' } },
  account_quality: { page: 'rules', query: { focus: 'accountQuality' } },
  language_filter: { page: 'rules', query: { focus: 'languageFilter' } },
  promoted_ad: { page: 'rules', query: { focus: 'hidePromotedAds' } },
  grok_filter: { page: 'rules', query: { focus: 'grokFilter' } },
  domain_filter: { page: 'keywords', query: { tab: 'domains' } },
  rule_pack: { page: 'keywords', query: { tab: 'packs' } },
};

function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isPrototypeKey(key: string): boolean {
  return PROTO_POLLUTION_KEYS.has(key) || hasOwn(Object.prototype, key);
}

function safeQueryVal(value?: string): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (
    !trimmed ||
    isPrototypeKey(trimmed) ||
    !SAFE_QUERY_VALUE_RE.test(trimmed)
  ) {
    return undefined;
  }
  return trimmed;
}

export function resolveAdjustRuleTarget(
  decision?: InterceptionDecision
): { page: string; query?: Record<string, string> } {
  const target = decision?.matchedTarget;
  if (target) {
    const safeId = safeQueryVal(target.id);
    switch (target.kind) {
      case 'keyword':
        return {
          page: 'keywords',
          query: { tab: 'custom', ...(safeId ? { focus: safeId } : {}) },
        };
      case 'cloud_keyword':
        return {
          page: 'keywords',
          query: { tab: 'cloud', ...(safeId ? { focus: safeId } : {}) },
        };
      case 'domain':
        return {
          page: 'keywords',
          query: { tab: 'domains', ...(safeId ? { focus: safeId } : {}) },
        };
      case 'pack_item': {
        const safePack = safeQueryVal(target.packId);
        return {
          page: 'keywords',
          query: {
            tab: 'packs',
            ...(safePack ? { pack: safePack } : {}),
            ...(safeId ? { focus: safeId } : {}),
          },
        };
      }
      case 'rule':
        if (
          typeof target.id === 'string' &&
          hasOwn(RULE_TARGET_TO_OPTIONS, target.id)
        ) {
          return RULE_TARGET_TO_OPTIONS[target.id]!;
        }
        if (safeId) {
          return { page: 'rules', query: { focus: safeId } };
        }
        break;
    }
  }
  if (
    typeof decision?.ruleId === 'string' &&
    hasOwn(RULE_ID_FALLBACK, decision.ruleId)
  ) {
    return RULE_ID_FALLBACK[decision.ruleId];
  }
  return { page: 'rules' };
}

export function isDisableableMatchedTarget(
  target?: MatchedTarget
): target is MatchedTarget {
  if (
    !target ||
    typeof target !== 'object' ||
    typeof target.id !== 'string' ||
    !target.id.trim()
  ) {
    return false;
  }
  if (
    target.kind === 'keyword' ||
    target.kind === 'cloud_keyword' ||
    target.kind === 'domain'
  ) {
    return true;
  }
  if (target.kind === 'pack_item') {
    return (
      typeof target.packId === 'string' && target.packId.trim().length > 0
    );
  }
  return false;
}

export function isExcludableMatchedTarget(
  target?: MatchedTarget,
  config?: FilterConfig
): target is MatchedTarget {
  if (
    !target ||
    typeof target !== 'object' ||
    typeof target.id !== 'string' ||
    !target.id.trim()
  ) {
    return false;
  }
  if (target.kind === 'keyword' || target.kind === 'cloud_keyword') {
    return true;
  }
  if (target.kind === 'pack_item') {
    if (typeof target.packId !== 'string' || !target.packId.trim()) {
      return false;
    }
    if (!config?.installedPacks) {
      return true;
    }
    const pack = config.installedPacks.find((p) => p.id === target.packId);
    return Boolean(pack?.keywords?.some((k) => k.id === target.id));
  }
  return false;
}

function block(
  author: ExtractedAuthor,
  tag: BlockReasonTag = 'other',
  impersonated?: ImpersonatedTargetInfo
) {
  perform({
    type: 'block.start',
    entry: {
      uid: author.restId,
      screenName: author.screenName,
      name: author.name,
      avatarUrl: author.avatarUrl,
      tag,
      addedAt: Date.now(),
    },
    followers: author.followersCount,
    ...(impersonated
      ? {
          impersonatedUid: impersonated.uid,
          impersonatedScreenName: impersonated.screenName,
          impersonatedFollowers: impersonated.followersCount,
        }
      : {}),
  });
}

export const SANDBOX_REPLAY_STORAGE_KEY = 'kxc_sandbox_replay_v1';

export async function openSandboxReplay(payload: {
  tweetId?: string;
  authorUid?: string;
  authorScreenName?: string;
  authorName?: string;
  text: string;
  cardText?: string;
  mediaAltText?: string;
  urls?: string[];
  lang?: string;
  scene?: string;
  followersCount?: number;
  favoriteCount?: number;
  dailyTweetRate?: number;
  authorBio?: string;
  isBlueVerified?: boolean;
  isReply?: boolean;
}) {
  try {
    await chrome.storage.local.set({
      [SANDBOX_REPLAY_STORAGE_KEY]: {
        ...payload,
        savedAt: Date.now(),
      },
    });
  } catch {
    // Ignore storage write errors
  }
  const safeId =
    payload.tweetId && /^\d{1,30}$/.test(payload.tweetId)
      ? payload.tweetId
      : undefined;
  await openOptions('rules', {
    action: 'replay',
    ...(safeId ? { focus: safeId } : {}),
  });
}

function formatCrowdBreakdown(
  entry: CrowdAccountEntry | undefined,
  locale: SupportedLocale
): string | undefined {
  if (!entry?.tags) return undefined;
  const labels = getBlockReasonLabels(locale);
  const parts: string[] = [];
  for (const key of OBJECTIVE_BLOCK_REASON_TAGS) {
    const val = entry.tags[key];
    if (typeof val === 'number' && val > 0) {
      parts.push(`${labels[key]} ${val}`);
    }
  }
  return parts.length > 0 ? parts.slice(0, 3).join(' · ') : undefined;
}
function whitelist(author: ExtractedAuthor) {
  perform({
    type: 'account.save',
    list: 'white',
    entry: {
      uid: author.restId,
      screenName: author.screenName,
      name: author.name,
      avatarUrl: author.avatarUrl,
      addedAt: Date.now(),
    },
  });
}
function unblock(author: ExtractedAuthor) {
  perform({
    type: 'account.delete',
    list: 'black',
    uid: author.restId,
  });
}
const NUMERIC_UID_RE = /^\d{1,25}$/;
function hasOwnUid(
  map: Record<string, unknown> | undefined,
  uid: string | undefined
): boolean {
  return Boolean(
    map &&
      uid &&
      NUMERIC_UID_RE.test(uid) &&
      Object.prototype.hasOwnProperty.call(map, uid)
  );
}
function hasActiveBlockUid(
  map: FilterConfig['localBlocklistUids'] | undefined,
  uid: string | undefined
): boolean {
  if (!hasOwnUid(map, uid)) return false;
  const entry = map![uid!];
  return Boolean(
    entry && (entry.expiresAt === undefined || entry.expiresAt > Date.now())
  );
}
function resolveActionTarget(
  item: InlineItem,
  config?: FilterConfig
): { target?: ExtractedAuthor; secondaryRelation?: 'retweet' | 'quote' } {
  const ruleId = item.decision?.ruleId;
  const hitUid = item.decision?.evidence?.find(
    (ev) => ev.key === 'hit_uid'
  )?.value;
  const candidates: Array<{
    author?: ExtractedAuthor;
    relation: 'retweet' | 'quote';
  }> = [
    { author: item.tweet?.retweetedAuthor, relation: 'retweet' },
    { author: item.tweet?.quotedAuthor, relation: 'quote' },
  ];
  for (const { author: sec, relation } of candidates) {
    if (!sec?.restId || sec.restId === item.author?.restId) continue;
    if (
      ruleId === 'local_blocklist' &&
      config &&
      !hasOwnUid(config.localBlocklistUids, item.author?.restId) &&
      hasOwnUid(config.localBlocklistUids, sec.restId)
    ) {
      return { target: sec, secondaryRelation: relation };
    }
    if (hitUid !== undefined && String(hitUid) === sec.restId) {
      return { target: sec, secondaryRelation: relation };
    }
  }
  return { target: item.author };
}
function compactReason(
  decision: InterceptionDecision | undefined,
  fallback: string
): string {
  const raw = decision?.reasonText || fallback;
  const cleaned = raw.replace(/\s*\(>\d+(?:\.\d+)?\)$/, '');
  const maxLen = /[\u3000-\u9fff\uac00-\ud7af]/.test(cleaned) ? 28 : 52;
  return cleaned.length > maxLen
    ? `${cleaned.slice(0, maxLen - 1)}…`
    : cleaned;
}
function formatAccountAge(
  days: number,
  contentMsg: ExtensionMessages['content']
): string {
  if (!Number.isFinite(days) || days <= 0) return contentMsg.ageUnknown;
  if (days < 30) return contentMsg.ageDays(Math.max(1, Math.floor(days)));
  if (days < 365)
    return contentMsg.ageMonths(Math.max(1, Math.floor(days / 30)));
  const years = (days / 365).toFixed(1).replace(/\.0$/, '');
  return contentMsg.ageYears(years);
}
function formatDailyRate(
  rate: number,
  contentMsg: ExtensionMessages['content']
): string {
  if (!Number.isFinite(rate) || rate < 0) return contentMsg.dailyRateZero;
  const formatted =
    rate >= 10 ? String(Math.round(rate)) : rate.toFixed(1).replace(/\.0$/, '');
  return contentMsg.dailyRate(formatted);
}

function Inline({
  item,
  open,
  onOpenQuickTag,
  activePostPopoverTweetId,
  onClickPostXRay,
  onQueryAboutAccount,
  onInlineToast,
  onDisableTarget,
  onAddExcludeTarget,
}: {
  item: InlineItem;
  open: () => void;
  onOpenQuickTag: (req: QuickTagRequest) => void;
  activePostPopoverTweetId?: string;
  onClickPostXRay: (req: PostXRayPopoverRequest) => void;
  onQueryAboutAccount?: (author: ExtractedAuthor) => Promise<AboutAccountRecord>;
  onInlineToast: (kind: 'success' | 'error', text: string) => void;
  onDisableTarget: (target: MatchedTarget) => void;
  onAddExcludeTarget: (target: MatchedTarget, word: string) => Promise<boolean>;
}) {
  const { data } = useApp();
  const { m, locale } = useI18n();
  const xr = useXRayUiI18n();
  const px = usePostXRayUiI18n();
  const [addingExclude, setAddingExclude] = useState(false);
  const [excludeDraft, setExcludeDraft] = useState('');
  const [savingExclude, setSavingExclude] = useState(false);
  const [profileXRayOpen, setProfileXRayOpen] = useState(false);
  const [checkingAbout, setCheckingAbout] = useState(false);

  const openTagFor = (
    el: HTMLElement | null,
    author: ExtractedAuthor,
    tweet = item.tweet,
    suggestedImpersonated =
      item.decision?.impersonatedTarget ?? item.xray?.impersonatedTarget
  ) => {
    const r = el?.getBoundingClientRect?.();
    onOpenQuickTag({
      author,
      tweet,
      suggestedImpersonated,
      ...(r && (r.width > 0 || r.height > 0)
        ? {
            anchorRect: {
              top: r.top,
              left: r.left,
              bottom: r.bottom,
              right: r.right,
            },
          }
        : {}),
    });
  };

  if (item.kind === 'nav')
    return (
      <button
        type="button"
        className="inline-nav"
        aria-label={m.content.navButton}
        aria-haspopup="dialog"
        title={m.content.navButton}
        onClick={open}
      >
        <BrandIcon size={26} />
        <span>{m.content.navButton}</span>
      </button>
    );
  if (item.kind === 'quick') {
    if (!item.author || !UID.test(item.author.restId)) return null;
    return (
      <span
        className="kxc-quick-group"
        data-grok-gap={item.hasGrokGap ? 'true' : undefined}
      >
        <Button
          variant="ghost icon"
          className="inline-quick"
          data-grok-gap="true"
          aria-label={m.content.quickBlockAria(item.author.screenName)}
          title={m.content.quickBlockTitle(item.author.screenName)}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            block(item.author!);
          }}
        >
          <Ban size={13} />
        </Button>
        <Button
          variant="ghost icon"
          className="inline-quick inline-quick-tag"
          data-grok-gap="true"
          data-kxc-action="quick-tag"
          aria-label={xr.quickTagBtnAria(item.author.screenName)}
          title={xr.quickTagBtnTitle(item.author.screenName)}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            openTagFor(e.currentTarget, item.author!);
          }}
        >
          <Tag size={12} />
        </Button>
      </span>
    );
  }
  if (item.kind === 'badge') {
    if (!item.author || !UID.test(item.author.restId)) return null;
    const effectiveNote = resolveEffectiveAccountNote(
      data?.config,
      item.author.restId
    );
    const showPills = data?.config.showInlineXRayPills !== false;
    const xm = getXRayMessages(locale);
    const pm = getPostXRayMessages(locale);
    const prevHandle = showPills ? item.xray?.previousHandles[0] : undefined;
    const impTarget = showPills ? item.xray?.impersonatedTarget : undefined;
    const isReplyNewbie =
      showPills &&
      item.tweet?.scene === 'reply' &&
      !item.tweet?.isFocalTweet &&
      item.author.accountAgeDays > 0 &&
      item.author.accountAgeDays < INLINE_NEWBIE_MAX_AGE_DAYS;

    const telemetryMode =
      data?.config.postXRay?.telemetryMode ?? 'signals_only';
    const postXRay = item.postXRay;
    const showBase = Boolean(item.showBaseTelemetry && postXRay);
    const inlineSignals =
      telemetryMode === 'off' ? [] : (postXRay?.inlineSignals ?? []);

    type StripSeg = {
      key: string;
      text: string;
      tone: 'positive' | 'warning' | 'danger' | 'muted' | 'domain';
      xrayAttr?: string;
      title?: string;
    };
    const segments: StripSeg[] = [];

    if (showBase && postXRay) {
      segments.push({
        key: 'vel',
        text: pm.velocityLabel(postXRay.velocityDisplay),
        tone: 'muted',
        title: px.metricVelocity,
      });
      segments.push({
        key: 'reach',
        text: pm.reachLabel(postXRay.reachDisplay),
        tone: 'muted',
        title: px.metricReach,
      });
      segments.push({
        key: 'save',
        text: pm.saveLabel(postXRay.bookmarkRatioDisplay),
        tone: 'muted',
        title: px.metricBookmarkRatio,
      });
    }

    if (impTarget) {
      segments.push({
        key: 'imp',
        text: `⚠️ ${xm.impersonating(impTarget.screenName)}`,
        tone: 'danger',
        xrayAttr: 'impersonation',
        title: xm.impersonating(impTarget.screenName),
      });
    }
    if (prevHandle) {
      segments.push({
        key: 'renamed',
        text: `🔄 ${xm.renamedFrom(prevHandle)}`,
        tone: 'warning',
        xrayAttr: 'renamed',
        title:
          item.xray && item.xray.previousHandles.length > 1
            ? xr.renamedHistory(
                item.xray.previousHandles.map((h) => `@${h}`).join(', ')
              )
            : xm.renamedFrom(prevHandle),
      });
    }
    if (isReplyNewbie && !impTarget) {
      segments.push({
        key: 'newbie',
        text: xm.youngDays(Math.max(1, Math.floor(item.author.accountAgeDays))),
        tone: 'warning',
        xrayAttr: 'newbie',
      });
    }

    for (const sig of inlineSignals) {
      segments.push({
        key: `sig-${sig.id}`,
        text: sig.label,
        tone:
          sig.tone === 'danger'
            ? 'danger'
            : sig.tone === 'warning'
              ? 'warning'
              : 'positive',
        xrayAttr: sig.id,
        title: sig.detail,
      });
    }

    if ((showBase || inlineSignals.length > 0) && postXRay?.primaryDomain) {
      segments.push({
        key: 'dom',
        text: `🔗 ${postXRay.primaryDomain}`,
        tone: 'domain',
        title: px.unwoundLinksTitle,
      });
    }

    if (!effectiveNote && segments.length === 0) {
      return null;
    }

    const buildPostReq = (
      el: HTMLElement | null
    ): PostXRayPopoverRequest | null => {
      if (!item.tweet || !postXRay || !item.author) return null;
      const r = el?.getBoundingClientRect?.();
      return {
        tweet: item.tweet,
        author: item.author,
        report: postXRay,
        ...(item.xray ? { xray: item.xray } : {}),
        ...(r && (r.width > 0 || r.height > 0)
          ? {
              anchorRect: {
                top: r.top,
                left: r.left,
                bottom: r.bottom,
                right: r.right,
              },
            }
          : {}),
      };
    };

    const stripNodes = segments.map((seg, idx) => (
      <span key={seg.key} className="kxc-telemetry-item">
        {idx > 0 && (
          <span className="kxc-telemetry-pipe" aria-hidden="true">
            ｜
          </span>
        )}
        <span
          className={
            seg.tone === 'positive' ||
            seg.tone === 'warning' ||
            seg.tone === 'danger'
              ? `kxc-micro-pill ${seg.tone}`
              : `kxc-telemetry-text ${seg.tone}`
          }
          data-kxc-xray-pill={seg.xrayAttr}
          title={seg.title}
        >
          {seg.text}
        </span>
      </span>
    ));

    return (
      <div
        className="kxc-subrow-bar"
        data-kxc-inline-badges="true"
        data-kxc-subrow="true"
      >
        {effectiveNote && (
          <button
            type="button"
            className="kxc-note-pill"
            data-kxc-note-pill={effectiveNote.note.color}
            title={
              effectiveNote.note.memo
                ? `${effectiveNote.note.label} — ${effectiveNote.note.memo}`
                : effectiveNote.fromPack
                  ? `${effectiveNote.note.label} (${effectiveNote.fromPack})`
                  : effectiveNote.note.label
            }
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              openTagFor(e.currentTarget, item.author!);
            }}
          >
            {effectiveNote.note.label}
          </button>
        )}
        {segments.length > 0 &&
          (telemetryMode === 'off' ? (
            <div
              className="kxc-telemetry-strip kxc-telemetry-static"
              data-kxc-telemetry-static="true"
            >
              {stripNodes}
            </div>
          ) : (
            <button
              type="button"
              className="kxc-telemetry-strip"
              data-kxc-telemetry-strip="true"
              aria-expanded={Boolean(
                item.tweet?.tweetId &&
                  activePostPopoverTweetId === item.tweet.tweetId
              )}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const req = buildPostReq(e.currentTarget);
                if (req) onClickPostXRay(req);
              }}
            >
              {stripNodes}
            </button>
          ))}
      </div>
    );
  }
  if (item.kind === 'hovercard' && item.author) {
    const author = item.author;
    const whitelisted = hasOwnUid(data?.config.whitelistUids, author.restId);
    const localBlocked = hasActiveBlockUid(
      data?.config.localBlocklistUids,
      author.restId
    );
    const effectiveNote = resolveEffectiveAccountNote(
      data?.config,
      author.restId
    );
    const crowdEntry = hasOwnUid(data?.snapshot.counts, author.restId)
      ? data?.snapshot.counts[author.restId]
      : undefined;
    const crowdCount =
      crowdEntry && crowdEntry.t !== 'other' ? crowdEntry.c : 0;
    const crowdBreakdown = formatCrowdBreakdown(crowdEntry, locale);
    const impTarget = item.xray?.impersonatedTarget;

    return (
      <div className="kxc-hovercard-dock" data-kxc-hovercard-dock="true">
        <div className="kxc-hovercard-row">
          <BrandIcon size={14} />
          <span className="profile-stat">
            {formatAccountAge(author.accountAgeDays, m.content)}
          </span>
          <span className="profile-dot">·</span>
          <span className="profile-stat">
            {formatDailyRate(author.dailyTweetRate, m.content)}
          </span>
          {item.xray && item.xray.listedCount > 0 && (
            <>
              <span className="profile-dot">·</span>
              <span className="profile-stat">
                {xr.listedStat(formatCount(item.xray.listedCount, locale))}
              </span>
            </>
          )}
        </div>

        {item.xray && item.xray.badges.length > 0 && (
          <div className="kxc-hovercard-badges">
            {item.xray.badges.slice(0, 4).map((b) => (
              <Pill
                key={b.id}
                kind={
                  b.kind === 'danger'
                    ? 'danger'
                    : b.kind === 'warning'
                      ? 'warning'
                      : b.kind === 'neutral'
                        ? 'neutral'
                        : undefined
                }
              >
                {b.label}
              </Pill>
            ))}
          </div>
        )}

        {item.xray && item.xray.previousHandles.length > 0 && (
          <div className="kxc-hovercard-meta">
            🔄{' '}
            {xr.renamedHistory(
              item.xray.previousHandles.map((h) => `@${h}`).join(', ')
            )}
          </div>
        )}

        {effectiveNote && (
          <div className="kxc-hovercard-note" data-kxc-hovercard-note="true">
            <span
              className="kxc-note-pill"
              data-kxc-note-pill={effectiveNote.note.color}
            >
              {effectiveNote.note.label}
            </span>
            {effectiveNote.note.memo && (
              <span className="small muted break">
                {effectiveNote.note.memo}
              </span>
            )}
            {effectiveNote.note.evidence?.tweetId && (
              <a
                href={`https://x.com/i/status/${encodeURIComponent(effectiveNote.note.evidence.tweetId)}`}
                target="_blank"
                rel="noreferrer"
                className="small"
                onClick={(e) => e.stopPropagation()}
              >
                {xr.evidenceLink} <ArrowUpRight size={11} />
              </a>
            )}
          </div>
        )}

        {(crowdCount > 0 || crowdEntry?.imp) && (
          <div className="kxc-hovercard-meta">
            {crowdEntry?.imp?.h ? (
              <span style={{ color: 'var(--danger)', fontWeight: 600 }}>
                ⚠️ {xr.crowdImpersonationAlert(crowdEntry.imp.h, crowdEntry.imp.c)}
              </span>
            ) : crowdBreakdown ? (
              <span>{xr.crowdVerdictSummary(crowdCount, crowdBreakdown)}</span>
            ) : (
              <span>{m.content.communityCountStat(crowdCount)}</span>
            )}
          </div>
        )}

        {item.diet && (
          <div className="kxc-hovercard-meta" data-kxc-content-diet="true">
            📊{' '}
            {px.dietLabel(
              item.diet.sampleCount,
              item.diet.originalPct,
              item.diet.retweetPct,
              item.diet.replyPct,
              item.diet.externalLinkPct
            )}
          </div>
        )}

        {(() => {
          const aboutRec = hasOwnUid(data?.aboutAccounts, author.restId)
            ? data?.aboutAccounts?.[author.restId]
            : undefined;
          if (!aboutRec) return null;
          return (
            <div
              className="kxc-hovercard-about"
              data-kxc-about-account="true"
            >
              <div className="row wrap" style={{ gap: 6 }}>
                {aboutRec.basedIn && (
                  <span>🌍 {px.basedInLabel(aboutRec.basedIn)}</span>
                )}
                {aboutRec.usernameChangeCount !== undefined && (
                  <span>
                    🔄{' '}
                    {px.officialRenamesLabel(
                      aboutRec.usernameChangeCount,
                      aboutRec.lastUsernameChangedAt
                    )}
                  </span>
                )}
                {aboutRec.verifiedSince && (
                  <span>✓ {px.verifiedSinceLabel(aboutRec.verifiedSince)}</span>
                )}
              </div>
              {aboutRec.isDormantTakeoverSuspect && (
                <div
                  style={{
                    color: 'var(--danger)',
                    fontWeight: 600,
                    marginTop: 3,
                  }}
                >
                  {px.dormantTakeoverAlert}
                </div>
              )}
            </div>
          );
        })()}

        {!item.isSelf && UID.test(author.restId) && (
          <div className="kxc-hovercard-actions">
            {onQueryAboutAccount &&
              !hasOwnUid(data?.aboutAccounts, author.restId) && (
                <Button
                  variant="ghost sm"
                  data-kxc-action="deep-check"
                  loading={checkingAbout}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (checkingAbout) return;
                    setCheckingAbout(true);
                    void onQueryAboutAccount(author)
                      .catch((err) =>
                        onInlineToast('error', (err as Error).message)
                      )
                      .finally(() => setCheckingAbout(false));
                  }}
                >
                  {checkingAbout ? px.deepCheckingBtn : px.deepCheckBtn}
                </Button>
              )}
            <Button
              variant="ghost sm"
              data-kxc-action="hovercard-tag"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                openTagFor(e.currentTarget, author);
              }}
            >
              <Tag size={12} />
              {xr.openQuickTagBtn}
            </Button>
            {!whitelisted && (
              <Button
                variant="ghost sm"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  whitelist(author);
                }}
              >
                <UserRoundCheck size={12} />
                {m.content.whitelistBtn}
              </Button>
            )}
            {!localBlocked && (
              <Button
                variant="ghost sm"
                className="profile-block-btn"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  block(
                    author,
                    impTarget ? 'impersonation' : 'other',
                    impTarget
                  );
                }}
              >
                <Ban size={12} />
                {m.content.blockBtn}
              </Button>
            )}
          </div>
        )}
      </div>
    );
  }
  if (item.kind === 'collapse') {
    const { target, secondaryRelation } = resolveActionTarget(
      item,
      data?.config
    );
    const isSecondaryTarget = Boolean(secondaryRelation);
    const relationLabel =
      secondaryRelation === 'retweet'
        ? m.content.relationRetweet
        : secondaryRelation === 'quote'
          ? m.content.relationQuote
          : undefined;
    const canManageTarget = Boolean(target && UID.test(target.restId));
    const isTargetBlocked = Boolean(
      canManageTarget && hasActiveBlockUid(data?.config.localBlocklistUids, target!.restId)
    );
    const ruleId = item.decision?.ruleId;
    const objectiveTag = inferObjectiveBlockTag(
      item.decision,
      data?.snapshot,
      data?.config
    );
    const canExcludeKeyword =
      ruleId !== 'promoted_ad' &&
      isExcludableMatchedTarget(item.decision?.matchedTarget, data?.config);
    const handle = item.author?.screenName || item.tweet?.author.screenName;
    const displayLabel =
      relationLabel && handle && target?.screenName
        ? `@${handle} ${relationLabel} @${target.screenName}`
        : handle
          ? `@${handle}`
          : m.content.collapsedFallback;

    const impTarget = item.decision?.impersonatedTarget;

    if (!item.expanded) {
      return (
        <button
          type="button"
          className="collapse-bar collapse-trigger"
          data-kxc-impersonation={impTarget ? 'true' : undefined}
          aria-expanded={false}
          title={item.decision?.reasonText}
          onClick={item.toggle}
        >
          <div className="collapse-main">
            <span className="collapse-icon">
              <BrandIcon size={14} />
            </span>
            <span className="collapse-text ellipsis">
              {displayLabel}
              <span className="collapse-sep">·</span>
              {compactReason(item.decision, m.content.matchedRuleFallback)}
            </span>
            <span className="grow" />
            <span className="collapse-hint">{m.content.expandHint}</span>
          </div>
        </button>
      );
    }

    return (
      <div
        className="collapse-bar"
        data-expanded="true"
        data-kxc-impersonation={impTarget ? 'true' : undefined}
      >
        <div className="collapse-main">
          <button
            type="button"
            className="collapse-summary"
            aria-expanded={true}
            title={m.content.collapseTooltip}
            onClick={item.toggle}
          >
            <span className="collapse-icon">
              <BrandIcon size={14} />
            </span>
            <span className="collapse-text ellipsis">
              {displayLabel}
              <span className="collapse-sep">·</span>
              {item.decision?.reasonText || m.content.matchedRuleFallback}
            </span>
          </button>
          <div className="collapse-actions">
            <button
              type="button"
              className="collapse-btn"
              onClick={item.toggle}
            >
              {m.content.collapseHint}
            </button>
            {impTarget && (impTarget.screenName || impTarget.uid) && (
              <a
                href={
                  impTarget.screenName && !impTarget.screenName.startsWith('uid:')
                    ? `https://x.com/${encodeURIComponent(impTarget.screenName)}`
                    : `https://x.com/i/user/${encodeURIComponent(impTarget.uid)}`
                }
                target="_blank"
                rel="noreferrer"
                className="collapse-btn"
                data-kxc-action="compare-real"
              >
                ↗ {xr.compareRealBtn(impTarget.screenName || impTarget.uid)}
              </a>
            )}
            {ruleId !== 'promoted_ad' && item.tweet && (
              <button
                type="button"
                className="collapse-btn"
                data-kxc-action="replay-sandbox"
                onClick={() =>
                  void openSandboxReplay({
                    tweetId: item.tweet!.tweetId,
                    authorUid: item.tweet!.author.restId,
                    authorScreenName: item.tweet!.author.screenName,
                    authorName: item.tweet!.author.name,
                    text: item.tweet!.text,
                    cardText: item.tweet!.cardText,
                    mediaAltText: item.tweet!.mediaAltText,
                    urls: item.tweet!.urls,
                    lang: item.tweet!.lang,
                    scene: item.tweet!.scene,
                    followersCount: item.tweet!.author.followersCount,
                    favoriteCount: item.tweet!.favoriteCount,
                    dailyTweetRate: item.tweet!.author.dailyTweetRate,
                    authorBio: item.tweet!.author.bio,
                    isBlueVerified: item.tweet!.author.isBlueVerified,
                    isReply: item.tweet!.isReply,
                  }).catch(() => undefined)
                }
              >
                <FlaskConical size={11} style={{ marginRight: 3 }} />
                {xr.replayInSandboxBtn}
              </button>
            )}
            {ruleId !== 'promoted_ad' && (
              <button
                type="button"
                className="collapse-btn"
                data-kxc-action="adjust"
                title={m.content.adjustRuleTitle}
                onClick={() => {
                  const dest = resolveAdjustRuleTarget(item.decision);
                  void openOptions(dest.page, dest.query).catch(
                    () => undefined
                  );
                }}
              >
                {m.content.adjustRuleBtn}
              </button>
            )}
            {canExcludeKeyword && (
              <button
                type="button"
                className="collapse-btn"
                data-kxc-action="add-exclude"
                aria-expanded={addingExclude}
                title={m.content.addExcludeTitle}
                onClick={() => setAddingExclude((prev) => !prev)}
              >
                {m.content.addExcludeBtn}
              </button>
            )}
            {ruleId !== 'promoted_ad' &&
              isDisableableMatchedTarget(item.decision?.matchedTarget) && (
              <button
                type="button"
                className="collapse-btn"
                data-kxc-action="disable"
                title={m.content.disableItemTitle}
                onClick={() => onDisableTarget(item.decision!.matchedTarget!)}
              >
                {m.content.disableItemBtn}
              </button>
            )}
            {ruleId !== 'promoted_ad' &&
              canManageTarget &&
              (ruleId === 'local_blocklist' || isTargetBlocked ? (
                <button
                  type="button"
                  className="collapse-btn"
                  title={m.content.unblockTargetTitle(target!.screenName)}
                  onClick={() => unblock(target!)}
                >
                  {isSecondaryTarget
                    ? m.content.unblockTargetSecondary(target!.screenName)
                    : m.content.unblockBtn}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="collapse-btn"
                    title={m.content.whitelistTargetTitle(target!.screenName)}
                    onClick={() => whitelist(target!)}
                  >
                    {isSecondaryTarget
                      ? m.content.whitelistTargetSecondary(target!.screenName)
                      : m.content.whitelistBtn}
                  </button>
                  <button
                    type="button"
                    className="collapse-btn danger"
                    aria-label={m.content.blockTargetAria(target!.screenName)}
                    title={m.content.blockTargetTitle(target!.screenName)}
                    onClick={() =>
                      block(
                        target!,
                        impTarget ? 'impersonation' : objectiveTag,
                        impTarget
                      )
                    }
                  >
                    {impTarget
                      ? xr.blockImpersonatorBtn
                      : isSecondaryTarget
                        ? m.content.blockTargetSecondary(target!.screenName)
                        : m.content.blockBtn}
                  </button>
                </>
              ))}
          </div>
        </div>
        {canExcludeKeyword && addingExclude && (
          <form
            className="collapse-exclude-form"
            data-kxc-exclude-inline-form="true"
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = excludeDraft.trim();
              if (!trimmed || savingExclude || !item.decision?.matchedTarget) {
                return;
              }
              setSavingExclude(true);
              void onAddExcludeTarget(item.decision.matchedTarget, trimmed)
                .then((ok) => {
                  if (ok) {
                    setExcludeDraft('');
                    setAddingExclude(false);
                  }
                })
                .finally(() => setSavingExclude(false));
            }}
          >
            <input
              autoFocus
              className="collapse-exclude-input"
              data-kxc-exclude-inline-input="true"
              aria-label={m.content.excludeInputPlaceholder}
              placeholder={m.content.excludeInputPlaceholder}
              maxLength={MAX_KEYWORD_EXCLUDE_WORD_LENGTH}
              value={excludeDraft}
              onChange={(e) => setExcludeDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setAddingExclude(false);
                  setExcludeDraft('');
                }
              }}
            />
            <button
              type="submit"
              className="collapse-btn primary-inline"
              data-kxc-exclude-inline-submit="true"
              disabled={savingExclude || !excludeDraft.trim()}
            >
              {m.content.saveExcludeBtn}
            </button>
            <button
              type="button"
              className="collapse-btn"
              onClick={() => {
                setAddingExclude(false);
                setExcludeDraft('');
              }}
            >
              {m.common.cancel}
            </button>
          </form>
        )}
      </div>
    );
  }
  if (item.kind === 'profile' && item.author) {
    const author = item.author;
    const whitelisted = hasOwnUid(data?.config.whitelistUids, author.restId);
    const localBlocked = hasActiveBlockUid(
      data?.config.localBlocklistUids,
      author.restId
    );
    const crowdEntry = hasOwnUid(data?.snapshot.counts, author.restId)
      ? data?.snapshot.counts[author.restId]
      : undefined;
    const crowdCount =
      crowdEntry && crowdEntry.t !== 'other' ? crowdEntry.c : 0;
    const badges = item.badges ?? [];
    const profilePreFillTag: BlockReasonTag =
      crowdEntry && crowdEntry.c > 0 && crowdEntry.t && crowdEntry.t !== 'other'
        ? crowdEntry.t
        : badges.length > 0
          ? 'spam'
          : 'other';
    const hasCrowdBadge = Boolean(item.hasCrowdBadge);
    const createdHint = author.createdAt
      ? m.content.createdHint(
          new Date(author.createdAt).toLocaleDateString(locale),
          author.restId
        )
      : `UID ${author.restId}`;

    const effectiveNote = resolveEffectiveAccountNote(
      data?.config,
      author.restId
    );
    const crowdBreakdown = formatCrowdBreakdown(crowdEntry, locale);
    const impTarget = item.xray?.impersonatedTarget;
    const xm = getXRayMessages(locale);

    return (
      <div className="kxc-profile-card">
        <div className="profile-badges">
          <div className="kxc-profile-summary">
            <BrandIcon size={16} />
            <span className="profile-stat" title={createdHint}>
              {formatAccountAge(author.accountAgeDays, m.content)}
            </span>
            <span className="profile-dot" aria-hidden="true">
              ·
            </span>
            <span
              className="profile-stat"
              title={m.content.totalPostsHint(
                formatCount(author.statusesCount, locale)
              )}
            >
              {formatDailyRate(author.dailyTweetRate, m.content)}
            </span>
            {item.xray && item.xray.listedCount > 0 && (
              <>
                <span className="profile-dot" aria-hidden="true">
                  ·
                </span>
                <span className="profile-stat">
                  {xr.listedStat(formatCount(item.xray.listedCount, locale))}
                </span>
              </>
            )}
            {crowdCount > 0 && !hasCrowdBadge && (
              <>
                <span className="profile-dot" aria-hidden="true">
                  ·
                </span>
                <span className="profile-stat">
                  {m.content.communityCountStat(crowdCount)}
                </span>
              </>
            )}
            {effectiveNote && (
              <button
                type="button"
                className="kxc-note-pill"
                data-kxc-note-pill={effectiveNote.note.color}
                onClick={(e) => openTagFor(e.currentTarget, author)}
              >
                {effectiveNote.note.label}
              </button>
            )}
            {impTarget && (
              <a
                href={
                  impTarget.screenName && !impTarget.screenName.startsWith('uid:')
                    ? `https://x.com/${encodeURIComponent(impTarget.screenName)}`
                    : `https://x.com/i/user/${encodeURIComponent(impTarget.uid)}`
                }
                target="_blank"
                rel="noreferrer"
                className="kxc-micro-pill danger"
                data-kxc-xray-pill="impersonation"
              >
                ⚠️ {xm.impersonating(impTarget.screenName)} ↗
              </a>
            )}
            {badges
              .filter(
                (badge) =>
                  !impTarget ||
                  !impTarget.screenName ||
                  !badge
                    .toLowerCase()
                    .includes(impTarget.screenName.toLowerCase())
              )
              .map((badge) => (
                <Pill kind="warning" key={badge}>
                  {badge}
                </Pill>
              ))}
            {whitelisted && <Pill>{m.content.inWhitelistPill}</Pill>}
            {!whitelisted &&
              !localBlocked &&
              badges.length === 0 &&
              !impTarget && (
                <span className="kxc-profile-clean-pill">
                  <span
                    className="kxc-profile-clean-dot"
                    aria-hidden="true"
                  />
                  {m.content.noAnomalyPill}
                </span>
              )}
          </div>
          <div className="kxc-profile-head-right">
            {item.isSelf && (
              <Pill kind="neutral">{m.content.currentAccountPill}</Pill>
            )}
            <button
              type="button"
              className="collapse-btn kxc-profile-xray-btn"
              data-kxc-profile-xray-toggle="true"
              aria-expanded={profileXRayOpen}
              onClick={() => setProfileXRayOpen((prev) => !prev)}
            >
              {xr.profileXRayToggle(profileXRayOpen)}
            </button>
          </div>
        </div>
        {!item.isSelf && (
          <div className="profile-actions kxc-profile-actions-row">
            {UID.test(author.restId) && (
              <Button
                variant="ghost sm"
                className="kxc-profile-action-btn"
                data-kxc-action="profile-tag"
                onClick={(e) => openTagFor(e.currentTarget, author)}
              >
                <Tag size={12.5} />
                {xr.openQuickTagBtn}
              </Button>
            )}
            {whitelisted ? (
              <Button
                variant="ghost sm"
                className="kxc-profile-action-btn kxc-profile-allow-btn is-active"
                aria-pressed={true}
                onClick={() =>
                  perform({
                    type: 'account.delete',
                    list: 'white',
                    uid: author.restId,
                  })
                }
              >
                <UserRoundCheck size={12.5} />
                {m.content.removeFromWhiteBtn}
              </Button>
            ) : (
              <Button
                variant="ghost sm"
                className="kxc-profile-action-btn kxc-profile-allow-btn"
                aria-pressed={false}
                onClick={() => whitelist(author)}
              >
                <UserRoundCheck size={12.5} />
                {m.content.whitelistBtn}
              </Button>
            )}
            {localBlocked ? (
              <Button
                variant="ghost sm"
                className="kxc-profile-action-btn profile-block-btn is-blocked"
                aria-pressed={true}
                onClick={() =>
                  perform({
                    type: 'account.delete',
                    list: 'black',
                    uid: author.restId,
                  })
                }
              >
                <Ban size={12.5} />
                {m.content.unblockBtn}
              </Button>
            ) : (
              <Button
                variant="ghost sm"
                className="kxc-profile-action-btn profile-block-btn"
                aria-pressed={false}
                aria-label={m.content.cleanThisAccountAria}
                onClick={() =>
                  block(
                    author,
                    impTarget ? 'impersonation' : profilePreFillTag,
                    impTarget
                  )
                }
              >
                <Ban size={12.5} />
                {m.content.blockBtn}
              </Button>
            )}
          </div>
        )}
        {profileXRayOpen && (
          <div className="kxc-profile-xray-drawer" data-kxc-profile-xray="true">
            <div className="row wrap" style={{ gap: 8 }}>
              <span className="small muted mono">UID {author.restId}</span>
              <span className="small muted">
                {xr.profileFollowersRatioLabel}:{' '}
                <strong>
                  {formatCount(author.friendsCount, locale)} /{' '}
                  {formatCount(author.followersCount, locale)}
                </strong>
              </span>
              {author.professionalCategory && (
                <span className="small muted">
                  {xr.profileCategoryLabel}:{' '}
                  <strong>{author.professionalCategory}</strong>
                </span>
              )}
              {author.affiliatedLabel && (
                <Pill>{xm.affiliatedTo(author.affiliatedLabel)}</Pill>
              )}
              {author.parodyLabel && (
                <Pill kind="neutral">
                  {xm.parodyDeclared(author.parodyLabel)}
                </Pill>
              )}
              {item.xray?.badges.map((b) => (
                <Pill
                  key={b.id}
                  kind={
                    b.kind === 'danger'
                      ? 'danger'
                      : b.kind === 'warning'
                        ? 'warning'
                        : b.kind === 'neutral'
                          ? 'neutral'
                          : undefined
                  }
                >
                  {b.label}
                </Pill>
              ))}
            </div>
            {item.xray && item.xray.previousHandles.length > 0 && (
              <p className="small muted" style={{ marginTop: 6 }}>
                🔄{' '}
                {xr.renamedHistory(
                  item.xray.previousHandles.map((h) => `@${h}`).join(', ')
                )}
              </p>
            )}
            {crowdBreakdown && (
              <p className="small muted" style={{ marginTop: 6 }}>
                {xr.crowdVerdictSummary(crowdCount, crowdBreakdown)}
              </p>
            )}
            {effectiveNote?.note.memo && (
              <p className="small" style={{ marginTop: 6 }}>
                📝 {effectiveNote.note.memo}
              </p>
            )}
            {item.diet && (
              <p
                className="small muted"
                style={{ marginTop: 6 }}
                data-kxc-profile-diet="true"
              >
                📊{' '}
                {px.dietLabel(
                  item.diet.sampleCount,
                  item.diet.originalPct,
                  item.diet.retweetPct,
                  item.diet.replyPct,
                  item.diet.externalLinkPct
                )}
              </p>
            )}
            {(() => {
              const aboutRec = hasOwnUid(data?.aboutAccounts, author.restId)
                ? data?.aboutAccounts?.[author.restId]
                : undefined;
              if (aboutRec) {
                return (
                  <div
                    className="small muted"
                    style={{ marginTop: 6 }}
                    data-kxc-profile-about="true"
                  >
                    {aboutRec.basedIn && (
                      <span>🌍 {px.basedInLabel(aboutRec.basedIn)} &nbsp;</span>
                    )}
                    {aboutRec.usernameChangeCount !== undefined && (
                      <span>
                        🔄{' '}
                        {px.officialRenamesLabel(
                          aboutRec.usernameChangeCount,
                          aboutRec.lastUsernameChangedAt
                        )}{' '}
                        &nbsp;
                      </span>
                    )}
                    {aboutRec.verifiedSince && (
                      <span>✓ {px.verifiedSinceLabel(aboutRec.verifiedSince)}</span>
                    )}
                    {aboutRec.isDormantTakeoverSuspect && (
                      <div style={{ color: 'var(--danger)', fontWeight: 600 }}>
                        {px.dormantTakeoverAlert}
                      </div>
                    )}
                  </div>
                );
              }
              if (onQueryAboutAccount && UID.test(author.restId)) {
                return (
                  <div style={{ marginTop: 8 }}>
                    <Button
                      variant="ghost sm"
                      className="kxc-profile-action-btn"
                      data-kxc-action="profile-deep-check"
                      loading={checkingAbout}
                      onClick={() => {
                        if (checkingAbout) return;
                        setCheckingAbout(true);
                        void onQueryAboutAccount(author)
                          .catch((err) =>
                            onInlineToast('error', (err as Error).message)
                          )
                          .finally(() => setCheckingAbout(false));
                      }}
                    >
                      {checkingAbout ? px.deepCheckingBtn : px.deepCheckBtn}
                    </Button>
                  </div>
                );
              }
              return null;
            })()}
          </div>
        )}
      </div>
    );
  }
  return null;
}
export function ContentApp({
  controller,
  onQueryAboutAccount,
  onQueryTweetDetail,
  onNativeTweetAction,
  onNativeFollowUser,
  onTriggerNativeReply,
}: {
  controller: DomController;
  onQueryAboutAccount?: (author: ExtractedAuthor) => Promise<AboutAccountRecord>;
  onQueryTweetDetail?: (
    focalTweetId: string,
    loadMode: 'auto' | 'manual',
    screenName?: string,
    cursor?: string
  ) => Promise<QuickPeekThreadResult>;
  onNativeTweetAction?: (
    tweetId: string,
    action: NativeTweetActionKind
  ) => Promise<
    | { ok: true; channel: 'dom' | 'api' }
    | { ok: false; code?: string; error: string }
  >;
  onNativeFollowUser?: (
    targetUid: string,
    follow: boolean
  ) => Promise<{ ok: true } | { ok: false; code?: string; error: string }>;
  onTriggerNativeReply?: (tweetId: string) => 'modal' | 'intent';
}) {
  const state = useApp();
  const { m } = useI18n();
  const items = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot
  );
  const xPageDark = useSyncExternalStore(
    controller.subscribeTheme,
    controller.isPageDark
  );
  const surfaceTheme = resolveThemeSetting(
    state.data?.config.theme,
    xPageDark
  );
  const [drawer, setDrawer] = useState(false),
    [importing, setImporting] = useState(false),
    [quickTagReq, setQuickTagReq] = useState<QuickTagRequest | null>(null),
    [postPopoverReq, setPostPopoverReq] =
      useState<PostXRayPopoverRequest | null>(null),
    [quickPeekNav, setQuickPeekNav] = useState<{
      current: QuickPeekRequest | null;
      history: QuickPeekRequest[];
    }>({ current: null, history: [] }),
    [inlineNotice, setInlineNotice] = useState<{
      id: number;
      kind: 'success' | 'error';
      text: string;
    } | null>(null);
  const quickPeekReq = quickPeekNav.current;
  const quickPeekHistory = quickPeekNav.history;
  const quickPeekRootTweetId =
    quickPeekHistory[0]?.tweet.tweetId ?? quickPeekReq?.tweet.tweetId ?? '';
  const quickPeekNeighbors = quickPeekRootTweetId
    ? controller.getQuickPeekNeighborsInfo(quickPeekRootTweetId)
    : { hasPrev: false, hasNext: false };

  function handleStepQuickPeek(
    direction: 'prev' | 'next',
    preserveTheatre = false
  ): boolean {
    if (!quickPeekRootTweetId) return false;
    const stepped = controller.resolveAdjacentQuickPeekTarget(
      quickPeekRootTweetId,
      direction
    );
    if (!stepped || !stepped.target.postXRay) return false;
    const t = stepped.target;
    let steppedMediaTrigger: QuickPeekMediaTrigger | undefined;
    if (
      preserveTheatre &&
      state.data?.config.quickPeek?.mediaDirectTheatre !== false
    ) {
      const autoUnmute =
        state.data?.config.quickPeek?.theatreAutoUnmute !== false;
      const focalMedia = t.tweet.mediaItems ?? [];
      const quoteMedia = t.tweet.quotedMediaItems ?? [];
      const focalVid = focalMedia.find(
        (m) => m.type === 'video' || m.type === 'animated_gif'
      );
      const focalPhoto = focalMedia.find((m) => m.type === 'photo');
      const quoteVid = quoteMedia.find(
        (m) => m.type === 'video' || m.type === 'animated_gif'
      );
      const quotePhoto = quoteMedia.find((m) => m.type === 'photo');
      if (focalVid) {
        steppedMediaTrigger = {
          kind: 'video',
          scope: 'focal',
          index: 0,
          ...(autoUnmute && focalVid.type === 'video'
            ? { autoUnmute: true }
            : {}),
        };
      } else if (focalPhoto) {
        steppedMediaTrigger = { kind: 'photo', scope: 'focal', index: 0 };
      } else if (quoteVid) {
        steppedMediaTrigger = {
          kind: 'video',
          scope: 'quote',
          index: 0,
          ...(autoUnmute && quoteVid.type === 'video'
            ? { autoUnmute: true }
            : {}),
        };
      } else if (quotePhoto) {
        steppedMediaTrigger = { kind: 'photo', scope: 'quote', index: 0 };
      }
    }
    setQuickTagReq(null);
    setQuickPeekNav((prevNav) => {
      const prev = prevNav.current;
      return {
        history: [],
        current: {
          openSeq: (prev?.openSeq ?? 0) + 1,
          cursorX: prev?.cursorX ?? 0,
          cursorY: prev?.cursorY ?? 0,
          tweet: t.tweet,
          author: t.author,
          decision: t.decision,
          xray: t.xray,
          postXRay: t.postXRay!,
          isSelf: t.isSelf,
          isCollapsedBar: t.isCollapsedBar,
          ...(t.cachedAvatarUrl ? { cachedAvatarUrl: t.cachedAvatarUrl } : {}),
          ...(t.photoCache ? { photoCache: t.photoCache } : {}),
          ...(t.quotedPhotoCache ? { quotedPhotoCache: t.quotedPhotoCache } : {}),
          ...(t.videoHandoff ? { videoHandoff: t.videoHandoff } : {}),
          ...(t.videoHandoffs ? { videoHandoffs: t.videoHandoffs } : {}),
          ...(t.quotedVideoHandoff
            ? { quotedVideoHandoff: t.quotedVideoHandoff }
            : {}),
          ...(t.quotedVideoHandoffs
            ? { quotedVideoHandoffs: t.quotedVideoHandoffs }
            : {}),
          ...(steppedMediaTrigger ? { mediaTrigger: steppedMediaTrigger } : {}),
        },
      };
    });
    return true;
  }

  async function handleQuickPeekTweetAction(
    tweetId: string,
    action: NativeTweetActionKind
  ): Promise<
    | { ok: true; channel: 'dom' | 'api' }
    | { ok: false; code?: string; error: string }
  > {
    if (onNativeTweetAction) {
      return onNativeTweetAction(tweetId, action);
    }
    const domHandled = await controller
      .tryNativeDomTweetAction(tweetId, action)
      .catch(() => false);
    if (domHandled) {
      return { ok: true, channel: 'dom' };
    }
    return { ok: false, code: 'UNAVAILABLE', error: 'Action unavailable' };
  }

  async function handleQuickPeekFollowUser(
    targetUid: string,
    follow: boolean
  ): Promise<{ ok: true } | { ok: false; code?: string; error: string }> {
    if (onNativeFollowUser) {
      return onNativeFollowUser(targetUid, follow);
    }
    return { ok: false, code: 'UNAVAILABLE', error: 'Follow unavailable' };
  }

  function handleQuickPeekReply(tweetId: string): 'modal' | 'intent' {
    if (onTriggerNativeReply) {
      return onTriggerNativeReply(tweetId);
    }
    if (controller.tryTriggerNativeReplyModal(tweetId)) {
      return 'modal';
    }
    const intentUrl = `https://x.com/intent/post?in_reply_to=${encodeURIComponent(tweetId)}`;
    void mutate({
      type: 'tabs.openBackground',
      url: intentUrl,
      active: true,
    }).catch(() => {
      window.open(intentUrl, '_blank', 'noopener,noreferrer');
    });
    return 'intent';
  }

  useEffect(() => {
    const isRightClickGesture = (e: MouseEvent): boolean => {
      if (e.button === 2) return true;
      return Boolean(
        e.button === 0 &&
          e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          typeof navigator !== 'undefined' &&
          /mac/i.test(navigator.platform || navigator.userAgent)
      );
    };

    const onRightClickPointerPhase = (e: MouseEvent) => {
      if (!isRightClickGesture(e)) return;
      if (!controller.canInterceptRightClick(e)) return;
      // Isolate X's timeline video responder from right-click / Mac Ctrl+Click press & release
      // without calling preventDefault so the browser still dispatches `contextmenu` normally.
      e.stopPropagation();
    };

    const onContextMenu = (e: MouseEvent) => {
      const target = controller.resolveQuickPeekTarget(e);
      if (!target || !target.postXRay) return;
      e.preventDefault();
      e.stopPropagation();
      setPostPopoverReq(null);
      setQuickTagReq(null);
      setQuickPeekNav((prevNav) => {
        const prev = prevNav.current;
        const nextHistory =
          prev && prev.tweet.tweetId !== target.tweet.tweetId
            ? [...prevNav.history.slice(-11), prev]
            : prevNav.history;
        return {
          history: nextHistory,
          current: {
            openSeq: (prev?.openSeq ?? 0) + 1,
            cursorX: e.clientX,
            cursorY: e.clientY,
            tweet: target.tweet,
            author: target.author,
            decision: target.decision,
            xray: target.xray,
            postXRay: target.postXRay!,
            isSelf: target.isSelf,
            isCollapsedBar: target.isCollapsedBar,
            ...(target.cachedAvatarUrl
              ? { cachedAvatarUrl: target.cachedAvatarUrl }
              : {}),
            ...(target.photoCache ? { photoCache: target.photoCache } : {}),
            ...(target.quotedPhotoCache
              ? { quotedPhotoCache: target.quotedPhotoCache }
              : {}),
            ...(target.videoHandoff ? { videoHandoff: target.videoHandoff } : {}),
            ...(target.videoHandoffs ? { videoHandoffs: target.videoHandoffs } : {}),
            ...(target.quotedVideoHandoff
              ? { quotedVideoHandoff: target.quotedVideoHandoff }
              : {}),
            ...(target.quotedVideoHandoffs
              ? { quotedVideoHandoffs: target.quotedVideoHandoffs }
              : {}),
            ...(target.mediaTrigger ? { mediaTrigger: target.mediaTrigger } : {}),
          },
        };
      });
    };
    window.addEventListener('pointerdown', onRightClickPointerPhase, true);
    window.addEventListener('mousedown', onRightClickPointerPhase, true);
    window.addEventListener('pointerup', onRightClickPointerPhase, true);
    window.addEventListener('mouseup', onRightClickPointerPhase, true);
    window.addEventListener('auxclick', onRightClickPointerPhase, true);
    window.addEventListener('contextmenu', onContextMenu, true);
    return () => {
      window.removeEventListener('pointerdown', onRightClickPointerPhase, true);
      window.removeEventListener('mousedown', onRightClickPointerPhase, true);
      window.removeEventListener('pointerup', onRightClickPointerPhase, true);
      window.removeEventListener('mouseup', onRightClickPointerPhase, true);
      window.removeEventListener('auxclick', onRightClickPointerPhase, true);
      window.removeEventListener('contextmenu', onContextMenu, true);
    };
  }, [controller]);

  useEffect(() => {
    if (
      quickPeekReq &&
      (!state.data?.config.enabled ||
        state.data?.config.quickPeek?.enabled === false)
    ) {
      setQuickPeekNav({ current: null, history: [] });
    }
  }, [
    quickPeekReq,
    state.data?.config.enabled,
    state.data?.config.quickPeek?.enabled,
  ]);

  useEffect(() => {
    if (
      postPopoverReq &&
      (drawer ||
        !state.data?.config.enabled ||
        state.data?.config.postXRay?.telemetryMode === 'off')
    ) {
      setPostPopoverReq(null);
    }
  }, [
    postPopoverReq,
    drawer,
    state.data?.config.enabled,
    state.data?.config.postXRay?.telemetryMode,
  ]);

  const handleClickPostXRay = (req: PostXRayPopoverRequest) => {
    setQuickTagReq(null);
    setPostPopoverReq((prev) =>
      prev?.tweet.tweetId === req.tweet.tweetId ? null : req
    );
  };

  useEffect(() => {
    if (!inlineNotice) return;
    const timer = setTimeout(() => {
      setInlineNotice((prev) => (prev?.id === inlineNotice.id ? null : prev));
    }, 3600);
    return () => clearTimeout(timer);
  }, [inlineNotice]);

  async function handleDisableTarget(target: MatchedTarget) {
    try {
      await mutate({ type: 'target.disable', target });
      setInlineNotice({
        id: Date.now(),
        kind: 'success',
        text: m.content.itemDisabledToast,
      });
    } catch {
      setInlineNotice({
        id: Date.now(),
        kind: 'error',
        text: m.content.itemDisableFailedToast,
      });
    }
  }

  async function handleAddExcludeTarget(
    target: MatchedTarget,
    word: string
  ): Promise<boolean> {
    try {
      await mutate({ type: 'target.addExclude', target, word });
      setInlineNotice({
        id: Date.now(),
        kind: 'success',
        text: m.content.excludeAddedToast(word),
      });
      return true;
    } catch {
      setInlineNotice({
        id: Date.now(),
        kind: 'error',
        text: m.content.excludeAddFailedToast,
      });
      return false;
    }
  }

  return (
    <>
      <div
        className="kxc-root"
        data-theme={surfaceTheme}
        style={{ background: 'transparent' }}
      >
        {items.map((item) =>
          createPortal(
            <Inline
              item={item}
              open={() => {
                setPostPopoverReq(null);
                setDrawer(true);
              }}
              onOpenQuickTag={(req) => {
                setPostPopoverReq(null);
                setQuickTagReq(req);
              }}
              activePostPopoverTweetId={postPopoverReq?.tweet.tweetId}
              onClickPostXRay={handleClickPostXRay}
              onQueryAboutAccount={onQueryAboutAccount}
              onInlineToast={(kind, text) =>
                setInlineNotice({ id: Date.now(), kind, text })
              }
              onDisableTarget={(target) => void handleDisableTarget(target)}
              onAddExcludeTarget={handleAddExcludeTarget}
            />,
            item.container,
            item.id
          )
        )}
        {postPopoverReq && !quickPeekReq && (
          <PostXRayPopover
            key={postPopoverReq.tweet.tweetId}
            request={postPopoverReq}
            isSelf={Boolean(
              state.data?.config &&
                postPopoverReq.author.restId &&
                items.some(
                  (it) =>
                    it.author?.restId === postPopoverReq.author.restId &&
                    it.isSelf
                )
            )}
            onClose={() => setPostPopoverReq(null)}
            onToast={(kind, text) =>
              setInlineNotice({ id: Date.now(), kind, text })
            }
          />
        )}
        {quickPeekReq && (
          <QuickPeekPopover
            request={quickPeekReq}
            viewerUid={controller.getViewerUid()}
            canGoBack={quickPeekHistory.length > 0}
            canStepPrev={quickPeekNeighbors.hasPrev}
            canStepNext={quickPeekNeighbors.hasNext}
            hasSubPopover={Boolean(quickTagReq)}
            onDismissSubPopover={() => setQuickTagReq(null)}
            onStepTimeline={handleStepQuickPeek}
            onNativeTweetAction={handleQuickPeekTweetAction}
            onNativeFollowUser={handleQuickPeekFollowUser}
            onTriggerNativeReply={handleQuickPeekReply}
            onSyncTweetInteraction={(tweetId, patch) => {
              controller.applySessionTweetInteraction(tweetId, patch);
            }}
            onSyncAuthorFollow={(uid, following) => {
              controller.applySessionAuthorFollow(uid, following);
            }}
            onGoBack={() => {
              setQuickTagReq(null);
              setQuickPeekNav((prevNav) => {
                if (prevNav.history.length === 0) return prevNav;
                const prevReq = prevNav.history[prevNav.history.length - 1]!;
                return {
                  history: prevNav.history.slice(0, -1),
                  current: {
                    ...prevReq,
                    openSeq: (prevNav.current?.openSeq ?? 0) + 1,
                  },
                };
              });
            }}
            onNavigateTweet={(nextTweet, savedScrollTop) => {
              const target = controller.buildQuickPeekTargetFromTweet(nextTweet);
              if (!target.postXRay) return;
              setQuickTagReq(null);
              setQuickPeekNav((prevNav) => {
                const prev = prevNav.current;
                const nextHistory =
                  prev && prev.tweet.tweetId !== target.tweet.tweetId
                    ? [...prevNav.history.slice(-11), { ...prev, savedScrollTop }]
                    : prevNav.history;
                return {
                  history: nextHistory,
                  current: {
                    openSeq: (prev?.openSeq ?? 0) + 1,
                    cursorX: prev?.cursorX ?? 0,
                    cursorY: prev?.cursorY ?? 0,
                    tweet: target.tweet,
                    author: target.author,
                    decision: target.decision,
                    xray: target.xray,
                    postXRay: target.postXRay!,
                    isSelf: target.isSelf,
                    isCollapsedBar: target.isCollapsedBar,
                  },
                };
              });
            }}
            onQueryTweetDetail={onQueryTweetDetail}
            onOpenQuickTag={(req) => setQuickTagReq(req)}
            onDisableTarget={
              isDisableableMatchedTarget(quickPeekReq.decision?.matchedTarget)
                ? (target) => void handleDisableTarget(target)
                : undefined
            }
            onReplaySandbox={(tweet) => {
              void openSandboxReplay({
                tweetId: tweet.tweetId,
                authorUid: tweet.author.restId,
                authorScreenName: tweet.author.screenName,
                authorName: tweet.author.name,
                text: tweet.text,
                cardText: tweet.cardText,
                mediaAltText: tweet.mediaAltText,
                urls: tweet.urls,
                lang: tweet.lang,
                scene: tweet.scene,
                followersCount: tweet.author.followersCount,
                favoriteCount: tweet.favoriteCount,
                dailyTweetRate: tweet.author.dailyTweetRate,
                authorBio: tweet.author.bio,
                isBlueVerified: tweet.author.isBlueVerified,
                isReply: tweet.isReply,
              }).catch(() => undefined);
            }}
            onClose={() => {
              setQuickPeekNav({ current: null, history: [] });
            }}
            onToast={(kind, text) =>
              setInlineNotice({ id: Date.now(), kind, text })
            }
          />
        )}
        {quickTagReq && (
          <QuickTagPopover
            key={`${quickTagReq.author.restId}:${quickTagReq.tweet?.tweetId ?? ''}`}
            request={quickTagReq}
            onClose={() => setQuickTagReq(null)}
            onToast={(kind, text) =>
              setInlineNotice({ id: Date.now(), kind, text })
            }
          />
        )}
        <OperationToasts />
        {inlineNotice && (
          <div
            className="toast-region"
            data-kxc-inline-toast="true"
            style={{
              bottom: state.data?.operations.length ? 120 : 20,
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.stopPropagation()}
          >
            <Banner
              kind={inlineNotice.kind}
              onDismiss={() => setInlineNotice(null)}
            >
              {inlineNotice.text}
            </Banner>
          </div>
        )}
        {state.saveError && !drawer && (
          <div className="toast-region">
            <SaveError />
          </div>
        )}
        {drawer && (
          <Modal
            title={m.content.drawerTitle}
            description={m.content.drawerDesc}
            headerAction={<ThemeCycleButton />}
            drawer
            onClose={() => setDrawer(false)}
            footer={
              <>
                <Button onClick={() => setImporting(true)}>
                  <Download size={14} />
                  {m.content.importXBlocklistBtn}
                </Button>
                <Button variant="primary" onClick={() => void openOptions()}>
                  {m.nav.fullSettings} <ArrowUpRight size={14} />
                </Button>
              </>
            }
          >
            {state.error ? (
              <LoadError error={state.error} />
            ) : !state.data ? (
              <Loading />
            ) : (
              <div className="stack" style={{ gap: 14 }}>
                <div
                  className="row between"
                  style={{
                    paddingBottom: 10,
                    borderBottom: '1px solid var(--border)',
                  }}
                >
                  <div>
                    <h3>{m.content.enableCleanTitle}</h3>
                    <p className="small muted">{m.content.enableCleanDesc}</p>
                  </div>
                  <div className="row" style={{ gap: 8 }}>
                    <SaveStatus />
                    <Switch
                      label={m.content.enableCleanTitle}
                      checked={state.data.config.enabled}
                      onChange={(enabled) =>
                        perform({ type: 'config.patch', patch: { enabled } })
                      }
                    />
                  </div>
                </div>
                <SaveError />
                <ParseHealthBanner />
                <OnboardingCard onImport={() => setImporting(true)} />
                <QuickControls drawer />
              </div>
            )}
          </Modal>
        )}
        {importing && state.data && (
          <ImportWizard onClose={() => setImporting(false)} />
        )}
      </div>
    </>
  );
}

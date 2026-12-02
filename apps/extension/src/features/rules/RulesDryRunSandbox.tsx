import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, FlaskConical, RotateCcw } from 'lucide-react';
import {
  createDefaultCrowdSnapshot,
  evaluateDryRun,
  getPostXRayMessages,
  getSuspectedSignalLabels,
  type CrowdBlockSnapshot,
  type DryRunInput,
  type FilterConfig,
  type FilterRulesConfig,
  type TimelineFeed,
  type TweetScene,
} from '@keepxclean/shared';
import {
  resolveAdjustRuleTarget,
  SANDBOX_REPLAY_STORAGE_KEY,
} from '../../content/ContentApp';
import { useI18n, usePostXRayUiI18n, useXRayUiI18n } from '../../i18n';
import { useApp } from '../../state/store';
import { Banner, Button, Field, Panel, Pill } from '../../ui/components';
import { useHashQuery } from '../../ui/useHashQuery';

export type SandboxSceneOption =
  | 'for_you'
  | 'following'
  | 'lists'
  | 'communities'
  | 'explore'
  | 'reply'
  | 'search'
  | 'profile'
  | 'bookmarks'
  | 'notifications';

const SANDBOX_SCENE_KEYS: readonly SandboxSceneOption[] = [
  'for_you',
  'following',
  'lists',
  'communities',
  'explore',
  'reply',
  'search',
  'profile',
  'bookmarks',
  'notifications',
] as const;

const DEFAULT_FOLLOWERS = '120';
const DEFAULT_LIKES = '0';
const DEFAULT_DAILY_RATE = '5';

function mapSceneOption(option: SandboxSceneOption): {
  scene: TweetScene;
  timelineFeed?: TimelineFeed;
} {
  switch (option) {
    case 'for_you':
      return { scene: 'timeline', timelineFeed: 'for_you' };
    case 'following':
      return { scene: 'timeline', timelineFeed: 'following' };
    case 'lists':
      return { scene: 'timeline', timelineFeed: 'lists' };
    case 'communities':
      return { scene: 'timeline', timelineFeed: 'communities' };
    case 'explore':
      return { scene: 'timeline', timelineFeed: 'explore' };
    case 'reply':
      return { scene: 'reply' };
    case 'search':
      return { scene: 'search' };
    case 'profile':
      return { scene: 'profile' };
    case 'bookmarks':
      return { scene: 'bookmarks' };
    case 'notifications':
      return { scene: 'notifications' };
  }
}

function parseNonNegNumber(raw: string, fallback: number): number {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const num = Number(trimmed);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

export function RulesDryRunSandbox({
  config,
  snapshot = createDefaultCrowdSnapshot(),
  onJumpToRule,
}: {
  config: FilterConfig;
  snapshot?: CrowdBlockSnapshot;
  onJumpToRule: (ruleKey: keyof FilterRulesConfig) => void;
}) {
  const { data } = useApp();
  const { m, locale } = useI18n();
  const xr = useXRayUiI18n();
  const pxr = usePostXRayUiI18n();
  const sharedPxr = useMemo(() => getPostXRayMessages(locale), [locale]);
  const hashQuery = useHashQuery();
  const s = m.rules.sandbox;
  const signalLabels = getSuspectedSignalLabels(locale);

  const [sampleText, setSampleText] = useState('');
  const [sceneOption, setSceneOption] = useState<SandboxSceneOption>('for_you');
  const [followers, setFollowers] = useState(DEFAULT_FOLLOWERS);
  const [likes, setLikes] = useState(DEFAULT_LIKES);
  const [dailyRate, setDailyRate] = useState(DEFAULT_DAILY_RATE);
  const [views, setViews] = useState('');
  const [bookmarks, setBookmarks] = useState('');
  const [bio, setBio] = useState('');
  const [quotedText, setQuotedText] = useState('');
  const [replayHandle, setReplayHandle] = useState<string | null>(null);

  const [following, setFollowing] = useState(false);
  const [followedBy, setFollowedBy] = useState(false);
  const [nestedReply, setNestedReply] = useState(false);
  const [trustedThread, setTrustedThread] = useState(false);
  const [selfThread, setSelfThread] = useState(false);
  const [ownPost, setOwnPost] = useState(false);
  const [quoteTweet, setQuoteTweet] = useState(false);
  const [blueVerified, setBlueVerified] = useState(false);
  const [replayMeta, setReplayMeta] = useState<{
    authorUid?: string;
    authorScreenName?: string;
    authorName?: string;
    cardText?: string;
    mediaAltText?: string;
    urls?: string[];
    lang?: string;
  } | null>(null);

  const replayAction = hashQuery.get('action');
  const replayFocus = hashQuery.get('focus');

  useEffect(() => {
    if (replayAction !== 'replay') return;
    let cancelled = false;
    const applyPayload = (raw: {
      authorUid?: string;
      authorScreenName?: string;
      authorName?: string;
      text?: string;
      cardText?: string;
      mediaAltText?: string;
      urls?: string[];
      lang?: string;
      scene?: string;
      isReply?: boolean;
      followersCount?: number;
      favoriteCount?: number;
      dailyTweetRate?: number;
      authorBio?: string;
      isBlueVerified?: boolean;
    }) => {
      if (cancelled) return;
      setSampleText(typeof raw.text === 'string' ? raw.text : '');
      const sc = raw.scene;
      if (
        sc === 'reply' ||
        sc === 'search' ||
        sc === 'profile' ||
        sc === 'bookmarks' ||
        sc === 'notifications'
      ) {
        setSceneOption(sc);
      } else {
        setSceneOption('for_you');
      }
      setFollowers(
        typeof raw.followersCount === 'number' && raw.followersCount >= 0
          ? String(Math.floor(raw.followersCount))
          : DEFAULT_FOLLOWERS
      );
      setLikes(
        typeof raw.favoriteCount === 'number' && raw.favoriteCount >= 0
          ? String(Math.floor(raw.favoriteCount))
          : DEFAULT_LIKES
      );
      setDailyRate(
        typeof raw.dailyTweetRate === 'number' && raw.dailyTweetRate >= 0
          ? String(Math.round(raw.dailyTweetRate * 10) / 10)
          : DEFAULT_DAILY_RATE
      );
      setBio(typeof raw.authorBio === 'string' ? raw.authorBio : '');
      setBlueVerified(Boolean(raw.isBlueVerified));
      setFollowing(false);
      setFollowedBy(false);
      setNestedReply(Boolean(raw.isReply) && sc !== 'reply');
      setTrustedThread(false);
      setSelfThread(false);
      setOwnPost(false);
      setQuoteTweet(false);
      setQuotedText('');
      setReplayHandle(raw.authorScreenName || replayFocus || 'sample');
      setReplayMeta({
        ...(typeof raw.authorUid === 'string' ? { authorUid: raw.authorUid } : {}),
        ...(typeof raw.authorScreenName === 'string'
          ? { authorScreenName: raw.authorScreenName }
          : {}),
        ...(typeof raw.authorName === 'string'
          ? { authorName: raw.authorName }
          : {}),
        ...(typeof raw.cardText === 'string' ? { cardText: raw.cardText } : {}),
        ...(typeof raw.mediaAltText === 'string'
          ? { mediaAltText: raw.mediaAltText }
          : {}),
        ...(Array.isArray(raw.urls)
          ? { urls: raw.urls.filter((u): u is string => typeof u === 'string') }
          : {}),
        ...(typeof raw.lang === 'string' ? { lang: raw.lang } : {}),
      });
    };

    const matchedLog = replayFocus
      ? (data?.logs ?? []).find(
          (l) => l.tweetId === replayFocus || l.id === replayFocus
        )
      : undefined;

    void (async () => {
      try {
        const stored = await chrome.storage.local.get(
          SANDBOX_REPLAY_STORAGE_KEY
        );
        const rec = stored[SANDBOX_REPLAY_STORAGE_KEY] as
          | Record<string, unknown>
          | undefined;
        if (rec && typeof rec === 'object') {
          if (
            !replayFocus ||
            rec.tweetId === replayFocus ||
            !matchedLog
          ) {
            applyPayload(rec as Parameters<typeof applyPayload>[0]);
            return;
          }
        }
      } catch {
        // Fallback to matched log
      }
      if (matchedLog) {
        applyPayload({
          authorUid: matchedLog.authorUid,
          authorScreenName:
            matchedLog.authorScreenName || matchedLog.authorUid,
          authorName: matchedLog.authorName,
          text: matchedLog.tweetSnippet,
          scene: matchedLog.scene,
          isReply: matchedLog.isReply,
          followersCount: matchedLog.authorFollowers,
          favoriteCount: matchedLog.favoriteCount,
          dailyTweetRate: matchedLog.authorDailyRate,
          authorBio: matchedLog.authorBio,
          isBlueVerified: matchedLog.authorIsBlue,
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [replayAction, replayFocus, data?.logs]);

  const isDirty =
    sampleText !== '' ||
    sceneOption !== 'for_you' ||
    followers !== DEFAULT_FOLLOWERS ||
    likes !== DEFAULT_LIKES ||
    dailyRate !== DEFAULT_DAILY_RATE ||
    views !== '' ||
    bookmarks !== '' ||
    bio !== '' ||
    quotedText !== '' ||
    following ||
    followedBy ||
    nestedReply ||
    trustedThread ||
    selfThread ||
    ownPost ||
    quoteTweet ||
    blueVerified;

  function resetAll() {
    setSampleText('');
    setSceneOption('for_you');
    setFollowers(DEFAULT_FOLLOWERS);
    setLikes(DEFAULT_LIKES);
    setDailyRate(DEFAULT_DAILY_RATE);
    setViews('');
    setBookmarks('');
    setBio('');
    setQuotedText('');
    setFollowing(false);
    setFollowedBy(false);
    setNestedReply(false);
    setTrustedThread(false);
    setSelfThread(false);
    setOwnPost(false);
    setQuoteTweet(false);
    setBlueVerified(false);
    setReplayHandle(null);
    setReplayMeta(null);
  }

  const hasContent =
    sampleText.trim().length > 0 ||
    bio.trim().length > 0 ||
    Boolean(replayHandle) ||
    (quoteTweet && quotedText.trim().length > 0);

  const dryRunResult = useMemo(() => {
    if (!hasContent) return null;
    const { scene, timelineFeed } = mapSceneOption(sceneOption);
    const parsedFollowers = Math.floor(parseNonNegNumber(followers, 120));
    const parsedLikes = Math.floor(parseNonNegNumber(likes, 0));
    const parsedDailyRate = parseNonNegNumber(dailyRate, 5);
    const parsedViews =
      views.trim().length > 0
        ? Math.floor(parseNonNegNumber(views, 0))
        : undefined;
    const parsedBookmarks =
      bookmarks.trim().length > 0
        ? Math.floor(parseNonNegNumber(bookmarks, 0))
        : undefined;
    const dynamicAnchors = Object.values(data?.protectedAnchors ?? {});
    const input: DryRunInput = {
      text: sampleText,
      ...(replayMeta?.cardText ? { cardText: replayMeta.cardText } : {}),
      ...(replayMeta?.mediaAltText
        ? { mediaAltText: replayMeta.mediaAltText }
        : {}),
      ...(replayMeta?.urls && replayMeta.urls.length > 0
        ? { urls: replayMeta.urls }
        : {}),
      ...(replayMeta?.lang ? { lang: replayMeta.lang } : {}),
      ...(replayMeta?.authorUid ? { authorUid: replayMeta.authorUid } : {}),
      ...(replayMeta?.authorScreenName
        ? { authorScreenName: replayMeta.authorScreenName }
        : {}),
      ...(replayMeta?.authorName ? { authorName: replayMeta.authorName } : {}),
      ...(dynamicAnchors.length > 0
        ? { protectedAnchors: dynamicAnchors }
        : {}),
      scene,
      ...(timelineFeed ? { timelineFeed } : {}),
      isReply:
        scene === 'reply' ||
        nestedReply ||
        trustedThread ||
        selfThread ||
        ownPost,
      followersCount: parsedFollowers,
      favoriteCount: parsedLikes,
      ...(parsedViews !== undefined ? { viewCount: parsedViews } : {}),
      ...(parsedBookmarks !== undefined
        ? { bookmarkCount: parsedBookmarks }
        : {}),
      dailyTweetRate: parsedDailyRate,
      statusesCount: Math.max(200, Math.ceil(parsedDailyRate * 60)),
      authorBio: bio,
      isBlueVerified: blueVerified,
      following,
      followedBy,
      isNestedReply: nestedReply,
      conversationTrusted: trustedThread,
      isSelfThread: selfThread,
      isOwnFocalPost: ownPost,
      ...(quoteTweet
        ? {
            quotedText,
            quotedAuthor: {
              restId: '999000111',
              screenName: 'quoted_account',
              name: 'Quoted Account',
              followersCount: 80,
            },
          }
        : {}),
    };
    return evaluateDryRun(input, config, snapshot);
  }, [
    hasContent,
    sceneOption,
    followers,
    likes,
    dailyRate,
    views,
    bookmarks,
    sampleText,
    bio,
    following,
    followedBy,
    nestedReply,
    trustedThread,
    selfThread,
    ownPost,
    quoteTweet,
    blueVerified,
    quotedText,
    replayMeta,
    data?.protectedAnchors,
    config,
    snapshot,
  ]);

  const adjustDest = useMemo(
    () =>
      dryRunResult?.decision.blocked
        ? resolveAdjustRuleTarget(dryRunResult.decision)
        : null,
    [dryRunResult]
  );

  const toggleItems = [
    {
      id: 'following',
      label: s.toggleFollowing,
      active: following,
      onToggle: () => setFollowing((v) => !v),
    },
    {
      id: 'followedBy',
      label: s.toggleFollowedBy,
      active: followedBy,
      onToggle: () => {
        setFollowedBy((prev) => {
          const next = !prev;
          if (next && sceneOption === 'for_you') setSceneOption('reply');
          return next;
        });
      },
    },
    {
      id: 'nestedReply',
      label: s.toggleNestedReply,
      active: nestedReply,
      onToggle: () => {
        setNestedReply((prev) => {
          const next = !prev;
          if (next && sceneOption !== 'reply') setSceneOption('reply');
          return next;
        });
      },
    },
    {
      id: 'trustedThread',
      label: s.toggleTrustedThread,
      active: trustedThread,
      onToggle: () => {
        setTrustedThread((prev) => {
          const next = !prev;
          if (next && sceneOption !== 'reply') setSceneOption('reply');
          return next;
        });
      },
    },
    {
      id: 'selfThread',
      label: s.toggleSelfThread,
      active: selfThread,
      onToggle: () => {
        setSelfThread((prev) => {
          const next = !prev;
          if (next && sceneOption !== 'reply') setSceneOption('reply');
          return next;
        });
      },
    },
    {
      id: 'ownPost',
      label: s.toggleOwnPost,
      active: ownPost,
      onToggle: () => {
        setOwnPost((prev) => {
          const next = !prev;
          if (next && sceneOption !== 'reply') setSceneOption('reply');
          return next;
        });
      },
    },
    {
      id: 'quoteTweet',
      label: s.toggleQuoteTweet,
      active: quoteTweet,
      onToggle: () => setQuoteTweet((v) => !v),
    },
    {
      id: 'blueVerified',
      label: s.toggleBlueVerified,
      active: blueVerified,
      onToggle: () => {
        setBlueVerified((prev) => {
          const next = !prev;
          if (next && sceneOption === 'for_you') setSceneOption('reply');
          return next;
        });
      },
    },
  ];

  return (
    <Panel
      data-kxc-sandbox="true"
      data-kxc-dry-run="true"
      title={s.title}
      description={s.desc}
      action={
        isDirty ? (
          <Button variant="ghost sm" onClick={resetAll}>
            <RotateCcw size={13} />
            {s.resetBtn}
          </Button>
        ) : undefined
      }
    >
      <div className="sandbox-stack">
        {replayHandle && (
          <div data-kxc-sandbox-replay-banner="true">
            <Banner onDismiss={() => setReplayHandle(null)}>
              {xr.replayingBanner(replayHandle)}
            </Banner>
          </div>
        )}
        <Field label={s.sampleTextLabel}>
          <textarea
            className="input sandbox-textarea"
            rows={3}
            data-kxc-sandbox-text="true"
            aria-label={s.sampleTextLabel}
            placeholder={s.sampleTextPlaceholder}
            value={sampleText}
            onChange={(e) => setSampleText(e.target.value)}
          />
        </Field>

        {quoteTweet && (
          <Field label={s.quotedTextLabel}>
            <input
              className="input"
              data-kxc-sandbox-quoted="true"
              aria-label={s.quotedTextLabel}
              placeholder={s.quotedTextPlaceholder}
              value={quotedText}
              onChange={(e) => setQuotedText(e.target.value)}
            />
          </Field>
        )}

        <div className="sandbox-controls-grid">
          <Field label={s.sceneLabel}>
            <select
              data-kxc-sandbox-scene="true"
              aria-label={s.sceneLabel}
              value={sceneOption}
              onChange={(e) =>
                setSceneOption(e.target.value as SandboxSceneOption)
              }
            >
              {SANDBOX_SCENE_KEYS.map((key) => (
                <option key={key} value={key}>
                  {s.scenes[key]}
                </option>
              ))}
            </select>
          </Field>

          <Field label={s.followersLabel}>
            <input
              className="input"
              type="number"
              min={0}
              step={50}
              aria-label={s.followersLabel}
              value={followers}
              onChange={(e) => setFollowers(e.target.value)}
            />
          </Field>

          <Field label={s.likesLabel}>
            <input
              className="input"
              type="number"
              min={0}
              step={5}
              aria-label={s.likesLabel}
              value={likes}
              onChange={(e) => setLikes(e.target.value)}
            />
          </Field>

          <Field label={s.dailyRateLabel}>
            <input
              className="input"
              type="number"
              min={0}
              step={5}
              aria-label={s.dailyRateLabel}
              value={dailyRate}
              onChange={(e) => setDailyRate(e.target.value)}
            />
          </Field>

          <Field label={pxr.metricReach}>
            <input
              className="input"
              type="number"
              min={0}
              step={100}
              data-kxc-sandbox-views="true"
              aria-label={pxr.metricReach}
              placeholder="Views (e.g. 5000)"
              value={views}
              onChange={(e) => setViews(e.target.value)}
            />
          </Field>

          <Field label={pxr.metricBookmarkRatio}>
            <input
              className="input"
              type="number"
              min={0}
              step={5}
              data-kxc-sandbox-bookmarks="true"
              aria-label={pxr.metricBookmarkRatio}
              placeholder="Saves (e.g. 80)"
              value={bookmarks}
              onChange={(e) => setBookmarks(e.target.value)}
            />
          </Field>
        </div>

        <Field label={s.bioLabel}>
          <input
            className="input"
            data-kxc-sandbox-bio="true"
            aria-label={s.bioLabel}
            placeholder={s.bioPlaceholder}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
          />
        </Field>

        <div className="stack-sm">
          <span className="field-label" style={{ marginBottom: 0 }}>
            {s.togglesLabel}
          </span>
          <div className="lang-grid" role="group" aria-label={s.togglesLabel}>
            {toggleItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="lang-chip"
                data-kxc-sandbox-toggle={item.id}
                aria-pressed={item.active}
                onClick={item.onToggle}
              >
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div
          className="sandbox-result"
          data-kxc-sandbox-result="true"
          data-status={
            !dryRunResult
              ? 'empty'
              : dryRunResult.decision.blocked
                ? 'blocked'
                : 'allow'
          }
        >
          {!dryRunResult ? (
            <div className="row muted small" style={{ gap: 8 }}>
              <FlaskConical size={15} />
              <span>{s.emptyPrompt}</span>
            </div>
          ) : (
            <div className="stack-sm" style={{ gap: 10 }}>
              {!config.enabled && (
                <Banner kind="warning">{s.pausedHint}</Banner>
              )}

              <div className="row between wrap" style={{ gap: 8 }}>
                <div className="row wrap" style={{ gap: 8 }}>
                  {dryRunResult.decision.blocked ? (
                    <Pill kind="danger">
                      {s.statusBlocked(
                        dryRunResult.decision.action === 'strip'
                          ? m.presets.modeStrip
                          : m.presets.modeCollapse
                      )}
                    </Pill>
                  ) : dryRunResult.decision.action === 'badge_only' ? (
                    <Pill kind="warning">{s.statusBadgeOnly}</Pill>
                  ) : (
                    <Pill>{s.statusAllow}</Pill>
                  )}

                  {dryRunResult.decision.ruleId && (
                    <Pill kind="neutral">
                      {Object.prototype.hasOwnProperty.call(
                        m.history.ruleLabels,
                        dryRunResult.decision.ruleId
                      )
                        ? m.history.ruleLabels[dryRunResult.decision.ruleId]
                        : dryRunResult.decision.ruleId}
                    </Pill>
                  )}
                </div>

                {adjustDest && (
                  <div>
                    {adjustDest.page === 'rules' &&
                    adjustDest.query?.focus ? (
                      <Button
                        variant="ghost sm"
                        onClick={() =>
                          onJumpToRule(
                            adjustDest.query!.focus as keyof FilterRulesConfig
                          )
                        }
                      >
                        {s.jumpToRuleBtn}
                      </Button>
                    ) : (
                      <a
                        className="btn ghost sm"
                        href={`#/${adjustDest.page}${
                          adjustDest.query
                            ? `?${new URLSearchParams(adjustDest.query).toString()}`
                            : ''
                        }`}
                      >
                        {s.jumpToRuleBtn} <ArrowUpRight size={13} />
                      </a>
                    )}
                  </div>
                )}
              </div>

              {dryRunResult.decision.reasonText && (
                <p className="small" style={{ margin: 0, fontWeight: 550 }}>
                  {s.matchedRuleLabel}: {dryRunResult.decision.reasonText}
                </p>
              )}

              {dryRunResult.decision.action === 'badge_only' &&
                dryRunResult.decision.riskBadges.length > 0 && (
                  <div className="row wrap" style={{ gap: 6 }}>
                    {dryRunResult.decision.riskBadges.map((badge) => (
                      <Pill kind="warning" key={badge}>
                        {badge}
                      </Pill>
                    ))}
                  </div>
                )}

              {dryRunResult.exemptionDescriptions.length > 0 && (
                <div className="stack-sm" style={{ gap: 6 }}>
                  <span className="small muted">{s.exemptionsHeading}</span>
                  <div className="row wrap" style={{ gap: 6 }}>
                    {dryRunResult.exemptionDescriptions.map((desc, idx) => (
                      <Pill
                        key={dryRunResult.activeExemptions[idx] ?? idx}
                        data-kxc-sandbox-exemption={
                          dryRunResult.activeExemptions[idx]
                        }
                      >
                        {desc}
                      </Pill>
                    ))}
                  </div>
                </div>
              )}

              {dryRunResult.decision.suspectedSignals &&
                dryRunResult.decision.suspectedSignals.length > 0 && (
                  <div className="stack-sm" style={{ gap: 6 }}>
                    <span className="small muted">{s.suspectedHeading}</span>
                    <div className="row wrap" style={{ gap: 6 }}>
                      {dryRunResult.decision.suspectedSignals.map((sig) => (
                        <Pill kind="warning" key={sig}>
                          {Object.prototype.hasOwnProperty.call(
                            signalLabels,
                            sig
                          )
                            ? signalLabels[sig]
                            : sig}
                        </Pill>
                      ))}
                    </div>
                  </div>
                )}
              {dryRunResult.postXRay && (
                <div
                  className="stack-sm"
                  data-kxc-sandbox-post-xray="true"
                  style={{ gap: 6 }}
                >
                  <span
                    className="small muted"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {pxr.popoverTitle}:{' '}
                    <strong>
                      {sharedPxr.velocityLabel(
                        dryRunResult.postXRay.velocityDisplay
                      )}{' '}
                      ｜ {sharedPxr.reachLabel(dryRunResult.postXRay.reachDisplay)}{' '}
                      ｜{' '}
                      {sharedPxr.saveLabel(
                        dryRunResult.postXRay.bookmarkRatioDisplay
                      )}
                    </strong>
                    {dryRunResult.postXRay.primaryDomain
                      ? ` ｜ 🔗 ${dryRunResult.postXRay.primaryDomain}`
                      : ''}
                  </span>
                  {dryRunResult.postXRay.signals.length > 0 && (
                    <div className="row wrap" style={{ gap: 6 }}>
                      {dryRunResult.postXRay.signals.map((sig) => (
                        <Pill
                          key={sig.id}
                          kind={
                            sig.tone === 'positive'
                              ? ''
                              : sig.tone === 'warning'
                                ? 'warning'
                                : 'neutral'
                          }
                          title={sig.detail}
                          data-kxc-sandbox-post-signal={sig.id}
                        >
                          {sig.label}
                        </Pill>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}

import { useEffect, useRef } from 'react';
import { ExternalLink, X } from 'lucide-react';
import {
  getAccountNotePresetLabels,
  TIMED_MUTE_DURATIONS_MS,
  toTopSignalEntry,
  type ExtractedAuthor,
  type ExtractedTweet,
  type PostXRayReport,
} from '@keepxclean/shared';
import { formatCount, useI18n, usePostXRayUiI18n } from '../i18n';
import { UID } from '../services/validation';
import { mutate, useApp } from '../state/store';
import { Button, Pill } from '../ui/components';

export interface PostXRayPopoverRequest {
  tweet: ExtractedTweet;
  author: ExtractedAuthor;
  report: PostXRayReport;
  pinnedOpen: boolean;
  anchorRect?: { top: number; left: number; bottom: number; right: number };
}

function formatAgeLabel(ageMinutes: number, locale: string): string {
  const isCjk =
    locale.startsWith('zh') || locale === 'ja' || locale === 'ko';
  if (ageMinutes < 1) return isCjk ? '1分钟' : '1m';
  if (ageMinutes < 60) {
    const m = Math.round(ageMinutes);
    return isCjk ? `${m}分钟` : `${m}m`;
  }
  const hours = ageMinutes / 60;
  if (hours < 24) {
    const h = Math.round(hours * 10) / 10;
    const hStr = h >= 10 ? String(Math.round(h)) : String(h).replace(/\.0$/, '');
    return isCjk ? `${hStr}小时` : `${hStr}h`;
  }
  const days = Math.round(hours / 24);
  if (days < 365) {
    return isCjk ? `${days}天` : `${days}d`;
  }
  const years = (days / 365).toFixed(1).replace(/\.0$/, '');
  return isCjk ? `${years}年` : `${years}y`;
}

export function PostXRayPopover({
  request,
  isSelf,
  onMouseEnter,
  onMouseLeave,
  onClose,
  onToast,
}: {
  request: PostXRayPopoverRequest;
  isSelf?: boolean;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onClose: () => void;
  onToast: (kind: 'success' | 'error', text: string) => void;
}) {
  const { data } = useApp();
  const { locale } = useI18n();
  const px = usePostXRayUiI18n();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const { tweet, author, report, pinnedOpen, anchorRect } = request;
  const topSignalEntry = data?.topSignals?.find(
    (s) => s.tweetId === tweet.tweetId
  );
  const isPinnedSignal = Boolean(topSignalEntry?.pinned);
  const existingNote =
    data?.config.accountNotes &&
    UID.test(author.restId) &&
    Object.prototype.hasOwnProperty.call(data.config.accountNotes, author.restId)
      ? data.config.accountNotes[author.restId]
      : undefined;
  const isGemTagged = existingNote?.presetId === 'gem';
  const domainAlreadyBlocked = Boolean(
    report.primaryDomain &&
      data?.config.rules.domainFilter.items.some(
        (d) => d.enabled && d.domain === report.primaryDomain
      )
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  const popoverStyle = (() => {
    const width = 352;
    if (!anchorRect || typeof window === 'undefined') {
      return {
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: `min(${width}px, calc(100vw - 24px))`,
      } as const;
    }
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;
    const left = Math.max(12, Math.min(anchorRect.left, vw - width - 12));
    const preferBelow = anchorRect.bottom + 8 + 340 <= vh;
    const top = preferBelow
      ? Math.max(12, anchorRect.bottom + 6)
      : Math.max(12, Math.min(anchorRect.top - 320, vh - 350));
    return {
      top: `${top}px`,
      left: `${left}px`,
      width: `min(${width}px, calc(100vw - 24px))`,
    } as const;
  })();

  const isPureRetweet = tweet.retweetedText !== undefined;
  const effectiveAuthor =
    isPureRetweet && tweet.retweetedAuthor ? tweet.retweetedAuthor : author;
  const effectiveViews = isPureRetweet
    ? Math.max(tweet.retweetedViewCount ?? 0, tweet.viewCount ?? 0)
    : (tweet.viewCount ?? 0);
  const effectiveLikes = isPureRetweet
    ? Math.max(tweet.retweetedFavoriteCount ?? 0, tweet.favoriteCount ?? 0)
    : (tweet.favoriteCount ?? 0);
  const effectiveBookmarks = isPureRetweet
    ? Math.max(tweet.retweetedBookmarkCount ?? 0, tweet.bookmarkCount ?? 0)
    : (tweet.bookmarkCount ?? 0);

  async function handlePinTopSignal() {
    try {
      if (topSignalEntry) {
        await mutate({
          type: 'topSignal.pin',
          tweetId: tweet.tweetId,
          pinned: !isPinnedSignal,
        });
      } else {
        const syntheticReport: PostXRayReport = {
          ...report,
          isBookmarkGem:
            report.isBookmarkGem ||
            (!report.isEarlyBreakout && !report.isLowReplyViral),
        };
        const created = toTopSignalEntry(tweet, syntheticReport, Date.now());
        if (created) {
          await mutate({
            type: 'topSignal.upsert',
            entries: [{ ...created, pinned: true }],
          });
        }
      }
      if (!isPinnedSignal) {
        onToast('success', px.pinnedSignalToast);
      }
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  }

  async function handleTagGem() {
    if (!UID.test(effectiveAuthor.restId)) return;
    try {
      const presetLabels = getAccountNotePresetLabels(locale);
      await mutate({
        type: 'note.save',
        note: {
          uid: effectiveAuthor.restId,
          screenName: effectiveAuthor.screenName,
          name: effectiveAuthor.name,
          avatarUrl: effectiveAuthor.avatarUrl,
          presetId: 'gem',
          label: presetLabels.gem,
          color: 'emerald',
          evidence: {
            tweetId: tweet.tweetId,
            authorScreenName: effectiveAuthor.screenName,
            snippet: (tweet.retweetedText ?? tweet.text).slice(0, 140),
            capturedAt: Date.now(),
          },
          updatedAt: Date.now(),
        },
      });
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  }

  async function handleMute24h() {
    if (!UID.test(author.restId)) return;
    try {
      await mutate({
        type: 'account.save',
        list: 'black',
        entry: {
          uid: author.restId,
          screenName: author.screenName,
          name: author.name,
          avatarUrl: author.avatarUrl,
          tag: 'other',
          addedAt: Date.now(),
          expiresAt: Date.now() + TIMED_MUTE_DURATIONS_MS['24h'],
        },
      });
      onToast('success', px.muted24hToast(author.screenName));
      onClose();
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  }

  async function handleBlockDomain(domain: string) {
    try {
      await mutate({
        type: 'domain.save',
        item: {
          id: crypto.randomUUID(),
          domain,
          enabled: true,
        },
      });
      onToast('success', px.blockedDomainToast(domain));
      onClose();
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  }

  return (
    <>
      {pinnedOpen && (
        <div
          className="kxc-popover-backdrop"
          data-kxc-post-popover-backdrop="true"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          }}
        />
      )}
      <div
        className="kxc-quick-tag-popover kxc-post-xray-popover"
        data-kxc-post-xray-popover="true"
        role="dialog"
        aria-label={px.popoverTitle}
        style={popoverStyle}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="kxc-popover-head">
          <div>
            <strong>{px.popoverTitle}</strong>
            <div className="kxc-popover-hint" style={{ marginTop: 1 }}>
              @{effectiveAuthor.screenName} ·{' '}
              {px.publishedAgo(formatAgeLabel(report.ageMinutes, locale))}
            </div>
          </div>
          <button
            type="button"
            className="kxc-popover-close"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={14} />
          </button>
        </div>

        {report.signals.length > 0 && (
          <div
            className="kxc-post-popover-signals"
            data-kxc-post-signal-list="true"
          >
            {report.signals.map((sig) => (
              <div key={sig.id} className="kxc-post-signal-row">
                <Pill
                  kind={
                    sig.tone === 'danger'
                      ? 'danger'
                      : sig.tone === 'warning'
                        ? 'warning'
                        : sig.tone === 'neutral'
                          ? 'neutral'
                          : undefined
                  }
                >
                  {sig.label}
                </Pill>
                {sig.detail && (
                  <span className="kxc-post-signal-reason">{sig.detail}</span>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="kxc-post-metrics-grid">
          <div className="kxc-post-metric-cell">
            <span className="kxc-post-metric-label">{px.metricVelocity}</span>
            <strong className="kxc-post-metric-val">
              {report.velocityDisplay}
            </strong>
            <span className="kxc-post-metric-sub">
              {formatCount(effectiveViews, locale)} views
            </span>
          </div>
          <div className="kxc-post-metric-cell">
            <span className="kxc-post-metric-label">{px.metricReach}</span>
            <strong className="kxc-post-metric-val">{report.reachDisplay}</strong>
            <span className="kxc-post-metric-sub">
              {formatCount(effectiveAuthor.followersCount ?? 0, locale)} flw
            </span>
          </div>
          <div className="kxc-post-metric-cell">
            <span className="kxc-post-metric-label">
              {px.metricBookmarkRatio}
            </span>
            <strong className="kxc-post-metric-val">
              {report.bookmarkRatioDisplay}
            </strong>
            <span className="kxc-post-metric-sub">
              {formatCount(effectiveBookmarks, locale)} /{' '}
              {formatCount(effectiveLikes, locale)}
            </span>
          </div>
          <div className="kxc-post-metric-cell">
            <span className="kxc-post-metric-label">
              {px.metricEngagementRate}
            </span>
            <strong className="kxc-post-metric-val">
              {report.engagementRateDisplay}
            </strong>
            <span className="kxc-post-metric-sub">
              💬 {formatCount(tweet.replyCount, locale)} · 🔁{' '}
              {formatCount(tweet.retweetCount ?? 0, locale)}
            </span>
          </div>
        </div>

        {report.unwoundUrls.length > 0 && (
          <div className="kxc-popover-section">
            <div className="kxc-popover-section-title">
              🔗 {px.unwoundLinksTitle}
            </div>
            <div className="kxc-unwound-list">
              {report.unwoundUrls.slice(0, 3).map((u) => (
                <div key={u.url} className="kxc-unwound-item">
                  <a
                    href={u.url}
                    target="_blank"
                    rel="noreferrer"
                    className="kxc-unwound-link ellipsis"
                    title={u.url}
                  >
                    <strong>{u.domain}</strong>
                    <span className="muted">
                      {(() => {
                        try {
                          const p = new URL(u.url);
                          const rest = `${p.pathname}${p.search}`;
                          return rest && rest !== '/' ? rest.slice(0, 44) : '';
                        } catch {
                          return '';
                        }
                      })()}
                    </span>
                    <ExternalLink size={11} style={{ flexShrink: 0 }} />
                  </a>
                  <span
                    className={`kxc-unwound-tag ${u.isAffiliate ? 'affiliate' : 'clean'}`}
                  >
                    {u.isAffiliate && u.affiliateHint
                      ? `💰 ${px.affiliateParamTag(u.affiliateHint)}`
                      : `✓ ${px.directCleanLink}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="kxc-post-popover-actions">
          <Button
            variant={isPinnedSignal ? 'primary sm' : 'ghost sm'}
            data-kxc-action="pin-top-signal"
            onClick={() => void handlePinTopSignal()}
          >
            {isPinnedSignal ? px.actionPinnedTopSignal : px.actionPinTopSignal}
          </Button>
          {!isSelf && !isGemTagged && UID.test(effectiveAuthor.restId) && (
            <Button
              variant="ghost sm"
              data-kxc-action="tag-gem-author"
              onClick={() => void handleTagGem()}
            >
              {px.actionMarkGem}
            </Button>
          )}
          {!isSelf && UID.test(author.restId) && (
            <Button
              variant="ghost sm"
              data-kxc-action="mute-author-24h"
              onClick={() => void handleMute24h()}
            >
              {px.actionMute24h}
            </Button>
          )}
          {!isSelf && report.primaryDomain && !domainAlreadyBlocked && (
            <Button
              variant="ghost sm"
              data-kxc-action="block-post-domain"
              onClick={() => void handleBlockDomain(report.primaryDomain!)}
            >
              {px.actionBlockDomain(report.primaryDomain)}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

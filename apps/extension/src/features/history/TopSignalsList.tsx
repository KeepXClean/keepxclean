import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Copy, Download, Pin, Trash2 } from 'lucide-react';
import {
  formatTopSignalsDigestMarkdown,
  getPostXRayMessages,
  type TopSignalEntry,
} from '@keepxclean/shared';
import { triggerTextFileDownload } from '../../content/quick-peek/utils';
import {
  formatCount,
  formatDateTime,
  useI18n,
  usePostXRayUiI18n,
} from '../../i18n';
import { openOptions } from '../../services/client';
import { mutate, useApp } from '../../state/store';
import { Button, Empty, Pill, SearchBox } from '../../ui/components';

type SignalFilter = 'all' | 'breakout' | 'gems' | 'low_reply' | 'pinned';

function formatCompactSignalVelocity(
  entry: TopSignalEntry,
  perMinLabel: (val: string) => string,
  perHourLabel: (val: string) => string
): string {
  const vpm = Number.isFinite(entry.viewsPerMinute) ? entry.viewsPerMinute : 0;
  if (vpm >= 10) {
    const val = vpm >= 1000 ? `${(vpm / 1000).toFixed(1)}k` : String(Math.round(vpm));
    return perMinLabel(val);
  }
  const vph = Math.round(vpm * 60);
  const val = vph >= 1000 ? `${(vph / 1000).toFixed(1)}k` : String(vph);
  return perHourLabel(val);
}

export function TopSignalsList({
  compact = false,
  drawer = false,
}: {
  compact?: boolean;
  drawer?: boolean;
}) {
  const { data } = useApp();
  const { m, locale } = useI18n();
  const pxr = usePostXRayUiI18n();
  const sharedPxr = useMemo(() => getPostXRayMessages(locale), [locale]);
  const entries = useMemo(() => data?.topSignals ?? [], [data?.topSignals]);
  const [filter, setFilter] = useState<SignalFilter>('all');
  const [query, setQuery] = useState('');
  const [digestFeedback, setDigestFeedback] = useState('');
  const digestTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );

  useEffect(() => {
    return () => {
      if (digestTimerRef.current) {
        clearTimeout(digestTimerRef.current);
      }
    };
  }, []);

  const flashDigestFeedback = (msg: string) => {
    setDigestFeedback(msg);
    if (digestTimerRef.current) {
      clearTimeout(digestTimerRef.current);
    }
    digestTimerRef.current = setTimeout(() => {
      digestTimerRef.current = undefined;
      setDigestFeedback((cur) => (cur === msg ? '' : cur));
    }, 2600);
  };

  const handleCopyDigest = async () => {
    if (filtered.length === 0) return;
    try {
      const md = formatTopSignalsDigestMarkdown(filtered);
      await navigator.clipboard.writeText(md);
      flashDigestFeedback(pxr.exportDigestCopiedToast(filtered.length));
    } catch {
      // Ignore clipboard rejection
    }
  };

  const handleDownloadDigest = () => {
    if (filtered.length === 0) return;
    const md = formatTopSignalsDigestMarkdown(filtered);
    const day = new Date().toISOString().slice(0, 10);
    triggerTextFileDownload(md, `keepxclean-top-signals-${day}.md`);
    flashDigestFeedback(pxr.exportDigestDownloadedToast(filtered.length));
  };

  const unpinnedCount = useMemo(
    () => entries.filter((e) => !e.pinned).length,
    [entries]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((item) => {
      if (filter === 'breakout' && !item.isEarlyBreakout) return false;
      if (filter === 'gems' && !item.isBookmarkGem) return false;
      if (filter === 'low_reply' && !item.isLowReplyViral) return false;
      if (filter === 'pinned' && !item.pinned) return false;
      if (
        q &&
        !`${item.authorName} ${item.authorScreenName} ${item.textSnippet} ${item.primaryDomain ?? ''}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [entries, filter, query]);

  const visible = compact ? filtered.slice(0, drawer ? 14 : 8) : filtered;

  const filterChips: { id: SignalFilter; label: string; count: number }[] = [
    { id: 'all', label: pxr.filterAll, count: entries.length },
    {
      id: 'breakout',
      label: pxr.filterBreakout,
      count: entries.filter((e) => e.isEarlyBreakout).length,
    },
    {
      id: 'gems',
      label: pxr.filterGems,
      count: entries.filter((e) => e.isBookmarkGem).length,
    },
    {
      id: 'low_reply',
      label: pxr.filterLowReply,
      count: entries.filter((e) => Boolean(e.isLowReplyViral)).length,
    },
    {
      id: 'pinned',
      label: pxr.filterPinned,
      count: entries.filter((e) => Boolean(e.pinned)).length,
    },
  ];

  return (
    <div
      className={compact ? 'stack-sm' : 'stack'}
      data-kxc-top-signals-list="true"
      data-compact={compact ? 'true' : undefined}
    >
      <div className="row between wrap" style={{ gap: 8 }}>
        <div className="lang-grid" role="group" aria-label={pxr.tabTopSignals(entries.length)}>
          {filterChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              className="lang-chip"
              data-kxc-signal-filter={chip.id}
              aria-pressed={filter === chip.id}
              onClick={() => setFilter(chip.id)}
            >
              <span>{chip.label}</span>
              <span className="lang-code">{chip.count}</span>
            </button>
          ))}
        </div>

        <div className="row" style={{ gap: 6 }}>
          {filtered.length > 0 && !compact && (
            <>
              <Button
                variant="ghost sm"
                data-kxc-export-digest="copy"
                onClick={() => void handleCopyDigest()}
              >
                <Copy size={13} />
                {pxr.exportDigestCopyBtn}
              </Button>
              <Button
                variant="ghost sm"
                data-kxc-export-digest="download"
                onClick={handleDownloadDigest}
              >
                <Download size={13} />
                {pxr.exportDigestDownloadBtn}
              </Button>
            </>
          )}
          {unpinnedCount > 0 && (
            <Button
              variant="ghost sm"
              data-kxc-clear-unpinned="true"
              onClick={() =>
                void mutate({
                  type: 'topSignal.clear',
                  keepPinned: true,
                }).catch(() => undefined)
              }
            >
              <Trash2 size={13} />
              {pxr.clearUnpinnedBtn}
            </Button>
          )}
          {compact && (
            <Button
              variant="ghost sm"
              onClick={() =>
                void openOptions('history', { tab: 'signals' }).catch(
                  () => undefined
                )
              }
            >
              {m.nav.fullSettings} <ArrowUpRight size={12} />
            </Button>
          )}
        </div>
      </div>

      {digestFeedback && (
        <div className="small" role="status" style={{ color: 'var(--accent)' }}>
          ✓ {digestFeedback}
        </div>
      )}

      {!compact && (
        <div className="row between wrap" style={{ gap: 8 }}>
          <SearchBox
            value={query}
            onChange={setQuery}
            placeholder={m.history.searchPlaceholder}
          />
          <span className="small muted">{pxr.localPrivacyNote}</span>
        </div>
      )}

      {visible.length > 0 ? (
        <div className="recent-list" data-kxc-top-signals-items="true">
          {visible.map((entry) => {
            const tweetUrl = `https://x.com/${encodeURIComponent(
              entry.authorScreenName || 'i'
            )}/status/${encodeURIComponent(entry.tweetId)}`;
            const velocityText = formatCompactSignalVelocity(
              entry,
              sharedPxr.perMin,
              sharedPxr.perHour
            );
            const reachVal =
              entry.reachRatio >= 10
                ? `${Math.round(entry.reachRatio)}×`
                : `${entry.reachRatio.toFixed(1)}×`;
            const savePct = `${Math.round(entry.bookmarkToLikeRatio * 100)}%`;

            return (
              <div
                className="recent-row"
                key={entry.tweetId}
                data-kxc-top-signal-row={entry.tweetId}
                style={{ alignItems: 'flex-start', padding: '10px 12px' }}
              >
                <div className="grow stack-sm" style={{ gap: 5, minWidth: 0 }}>
                  <div className="row wrap" style={{ gap: 6 }}>
                    <a
                      className="account-link"
                      href={tweetUrl}
                      target="_blank"
                      rel="noreferrer"
                      title={m.history.openOnXTooltip}
                    >
                      <strong className="small ellipsis">
                        {entry.authorName || `@${entry.authorScreenName}`}
                      </strong>
                      <ArrowUpRight size={12} />
                    </a>
                    {entry.authorScreenName && (
                      <span className="small muted">
                        @{entry.authorScreenName}
                      </span>
                    )}
                    {entry.isEarlyBreakout && (
                      <Pill>{pxr.filterBreakout}</Pill>
                    )}
                    {entry.isBookmarkGem && <Pill>{pxr.filterGems}</Pill>}
                    {entry.isLowReplyViral && (
                      <Pill>
                        {entry.replyCount !== undefined
                          ? sharedPxr.lowReplyViral(entry.replyCount)
                          : pxr.filterLowReply}
                      </Pill>
                    )}
                  </div>

                  <div
                    className="small muted"
                    style={{
                      fontVariantNumeric: 'tabular-nums',
                      fontSize: 11.5,
                    }}
                  >
                    <span>
                      {sharedPxr.velocityLabel(velocityText)} ｜{' '}
                      {sharedPxr.reachLabel(reachVal)} ｜{' '}
                      {sharedPxr.saveLabel(savePct)}
                    </span>
                    {entry.primaryDomain && (
                      <span> ｜ 🔗 {entry.primaryDomain}</span>
                    )}
                    {digestFeedback && (
        <div className="small" role="status" style={{ color: 'var(--accent)' }}>
          ✓ {digestFeedback}
        </div>
      )}

      {!compact && (
                      <span>
                        {' '}
                        ·{' '}
                        {formatDateTime(
                          entry.publishedAtMs || entry.capturedAtMs,
                          locale,
                          m.common.neverSynced
                        )}{' '}
                        · {formatCount(entry.viewCount, locale)} views
                      </span>
                    )}
                  </div>

                  <p
                    className="small"
                    style={{
                      margin: 0,
                      display: '-webkit-box',
                      WebkitLineClamp: compact ? 2 : 3,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      lineHeight: 1.45,
                    }}
                    title={entry.textSnippet}
                  >
                    {entry.textSnippet || m.history.noSnippet}
                  </p>
                </div>

                <div className="row" style={{ gap: 4, flexShrink: 0 }}>
                  <Button
                    variant={entry.pinned ? 'primary sm' : 'ghost sm'}
                    data-kxc-pin-signal={entry.tweetId}
                    aria-pressed={Boolean(entry.pinned)}
                    onClick={() =>
                      void mutate({
                        type: 'topSignal.pin',
                        tweetId: entry.tweetId,
                        pinned: !entry.pinned,
                      }).catch(() => undefined)
                    }
                  >
                    <Pin size={12} />
                    {entry.pinned ? pxr.unpinBtn : pxr.pinBtn}
                  </Button>
                  <Button
                    variant="ghost icon sm"
                    data-kxc-delete-signal={entry.tweetId}
                    aria-label={m.common.close}
                    onClick={() =>
                      void mutate({
                        type: 'topSignal.delete',
                        tweetId: entry.tweetId,
                      }).catch(() => undefined)
                    }
                  >
                    <Trash2 size={13} />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Empty
          title={pxr.emptyTopSignalsTitle}
          description={pxr.emptyTopSignalsDesc}
        />
      )}

      {compact && (
        <p className="small muted" style={{ margin: 0, fontSize: 11.5 }}>
          {pxr.localPrivacyNote}
        </p>
      )}
    </div>
  );
}

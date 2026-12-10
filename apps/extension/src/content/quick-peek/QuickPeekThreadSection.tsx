import type { MouseEvent as ReactMouseEvent } from 'react';
import {
  Ban,
  ChevronDown,
  Copy,
  Heart,
  MessageSquare,
  Sparkles,
  Tag,
} from 'lucide-react';
import type {
  ExtractedTweet,
  QuickPeekPlaybackRate,
  QuickPeekReplyLoadMode,
  QuickPeekThreadResult,
  SupportedLocale,
} from '@keepxclean/shared';
import { formatCount, type useQuickPeekUiI18n } from '../../i18n';
import { UID } from '../../services/validation';
import { Button, Pill } from '../../ui/components';
import type { QuickPeekLightboxState } from '../QuickPeekLightbox';
import { MediaGallery } from './QuickPeekMedia';
import { RichTweetText, UserAvatar } from './QuickPeekPrimitives';
import type {
  QuickPeekPhotoTheatreState,
  QuickPeekReplyFilter,
  QuickPeekVideoCoordinator,
} from './types';
import { formatTimestampAge, stripTrailingTcoNoise } from './utils';

export function QuickPeekThreadSection({
  locale,
  qp,
  effectiveReplies,
  cleanTweetUrl,
  focalAuthorUid,
  viewerUid,
  threadResult,
  loadingThread,
  loadingMoreReplies = false,
  loadMoreError = '',
  rateLimitedAuto,
  threadError,
  showHiddenSpam,
  replyLoadMode,
  replyFilter = 'all',
  onChangeReplyFilter,
  playbackRate = 1,
  onChangePlaybackRate,
  closeOnRightClick,
  videoCoordinator,
  canNavigateTweet,
  replyLikedMap,
  replyLikeBusyMap,
  blockedAuthorUids,
  onLoadThread,
  onLoadMoreReplies,
  onLikeReply,
  onTagReplyAuthor,
  onBlockReplyAuthor,
  onSeekVideoTimestamp,
  maxVideoDurationSec,
  activePhotoTheatreScopeKey,
  onOpenPhotoTheatre,
  onExitPhotoTheatre,
  onCopyAuthorThread,
  onCopyAuthorThreadMarkdown,
  onToggleReplyLoadMode,
  onToggleHiddenSpam,
  onNavigateTweetInPlace,
  onOpenLink,
  onOpenLightbox,
  onCinemaChange,
  onDownloadToast,
  onToast,
}: {
  locale: SupportedLocale;
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  effectiveReplies: number;
  cleanTweetUrl: string;
  focalAuthorUid?: string;
  viewerUid?: string;
  threadResult: QuickPeekThreadResult | null;
  loadingThread: boolean;
  loadingMoreReplies?: boolean;
  loadMoreError?: string;
  rateLimitedAuto: boolean;
  threadError: string;
  showHiddenSpam: boolean;
  replyLoadMode: QuickPeekReplyLoadMode;
  replyFilter?: QuickPeekReplyFilter;
  onChangeReplyFilter?: (next: QuickPeekReplyFilter) => void;
  playbackRate?: QuickPeekPlaybackRate;
  onChangePlaybackRate?: (rate: QuickPeekPlaybackRate) => void;
  closeOnRightClick: boolean;
  videoCoordinator: QuickPeekVideoCoordinator;
  canNavigateTweet: boolean;
  replyLikedMap?: Record<string, boolean>;
  replyLikeBusyMap?: Record<string, boolean>;
  blockedAuthorUids?: Set<string>;
  onLoadThread: (mode: 'manual') => void;
  onLoadMoreReplies?: () => void;
  onLikeReply?: (reply: ExtractedTweet) => void;
  onTagReplyAuthor?: (reply: ExtractedTweet, anchorEl: HTMLElement) => void;
  onBlockReplyAuthor?: (reply: ExtractedTweet) => void;
  onSeekVideoTimestamp?: (seconds: number) => void;
  maxVideoDurationSec?: number;
  activePhotoTheatreScopeKey?: string;
  onOpenPhotoTheatre?: (state: QuickPeekPhotoTheatreState) => void;
  onExitPhotoTheatre?: () => void;
  onCopyAuthorThread: () => void;
  onCopyAuthorThreadMarkdown?: () => void;
  onToggleReplyLoadMode: () => void;
  onToggleHiddenSpam: () => void;
  onNavigateTweetInPlace: (tweet: ExtractedTweet) => void;
  onOpenLink: (url: string, event?: ReactMouseEvent<HTMLAnchorElement>) => void;
  onOpenLightbox: (state: QuickPeekLightboxState) => void;
  onCinemaChange: (active: boolean, exitFn?: () => void) => void;
  onDownloadToast: () => void;
  onToast?: (kind: 'success' | 'error', text: string) => void;
}) {
  const visibleCleanReplies = (threadResult?.cleanReplies ?? []).filter(
    (rep) =>
      !(
        blockedAuthorUids &&
        rep.author.restId &&
        blockedAuthorUids.has(rep.author.restId)
      )
  );

  const opCount = focalAuthorUid
    ? visibleCleanReplies.filter((r) => r.author.restId === focalAuthorUid)
        .length
    : 0;
  const mediaCount = visibleCleanReplies.filter(
    (r) => (r.mediaItems?.length ?? 0) > 0
  ).length;
  const linkCount = visibleCleanReplies.filter(
    (r) => (r.urls?.length ?? 0) > 0 || Boolean(r.linkCard)
  ).length;

  const filteredReplies = (() => {
    if (replyFilter === 'top') {
      return [...visibleCleanReplies].sort(
        (a, b) => (b.favoriteCount ?? 0) - (a.favoriteCount ?? 0)
      );
    }
    if (replyFilter === 'op') {
      return focalAuthorUid
        ? visibleCleanReplies.filter((r) => r.author.restId === focalAuthorUid)
        : [];
    }
    if (replyFilter === 'media') {
      return visibleCleanReplies.filter(
        (r) => (r.mediaItems?.length ?? 0) > 0
      );
    }
    if (replyFilter === 'links') {
      return visibleCleanReplies.filter(
        (r) => (r.urls?.length ?? 0) > 0 || Boolean(r.linkCard)
      );
    }
    return visibleCleanReplies;
  })();

  const filterChips: Array<{
    key: QuickPeekReplyFilter;
    label: string;
    count?: number;
  }> = [
    { key: 'all', label: qp.replyFilterAll },
    { key: 'top', label: qp.replyFilterTop },
    ...(focalAuthorUid
      ? [{ key: 'op' as const, label: qp.replyFilterOp, count: opCount }]
      : []),
    { key: 'media', label: qp.replyFilterMedia, count: mediaCount },
    { key: 'links', label: qp.replyFilterLinks, count: linkCount },
  ];

  return (
    <div className="kxc-qp-thread-section" data-kxc-qp-thread="true">
      {!threadResult && !loadingThread && !threadError && (
        <>
          {rateLimitedAuto && (
            <div className="kxc-qp-rate-note">{qp.rateLimitedNotice}</div>
          )}
          <button
            type="button"
            className="kxc-qp-load-btn"
            data-kxc-qp-action="load-thread"
            onClick={() => onLoadThread('manual')}
          >
            <MessageSquare size={14} />
            <span>{qp.loadThreadBtn(effectiveReplies)}</span>
          </button>
        </>
      )}

      {loadingThread && (
        <div className="kxc-qp-loading">{qp.loadingThread}</div>
      )}

      {threadError && !loadingThread && (
        <div className="kxc-qp-error-row">
          <span>{qp.loadFailed(threadError)}</span>
          <Button variant="sm" onClick={() => onLoadThread('manual')}>
            {qp.retryBtn}
          </Button>
        </div>
      )}

      {threadResult && (
        <div className="kxc-qp-thread-results">
          {/* Author Self-Thread */}
          {threadResult.selfThread.length > 0 && (
            <div className="kxc-qp-thread-group">
              <div className="kxc-qp-section-head">
                <span className="kxc-qp-section-title">
                  🧵 {qp.selfThreadHeading(threadResult.selfThread.length)}
                </span>
                <div className="kxc-qp-section-actions">
                  <button
                    type="button"
                    className="kxc-qp-peek-chip"
                    data-kxc-qp-action="copy-thread"
                    onClick={onCopyAuthorThread}
                  >
                    <Copy size={11.5} />
                    <span>{qp.copyThreadBtn}</span>
                  </button>
                  {onCopyAuthorThreadMarkdown && (
                    <button
                      type="button"
                      className="kxc-qp-peek-chip"
                      data-kxc-qp-action="copy-thread-md"
                      onClick={onCopyAuthorThreadMarkdown}
                    >
                      <Copy size={11.5} />
                      <span>Markdown</span>
                    </button>
                  )}
                </div>
              </div>
              {threadResult.selfThread.map((st, idx) => (
                <div key={st.tweetId} className="kxc-qp-thread-item self">
                  <UserAvatar author={st.author} size={34} />
                  <div className="kxc-qp-reply-col">
                    <div className="kxc-qp-reply-meta">
                      <span className="kxc-qp-thread-step">#{idx + 2}</span>
                      <strong>
                        {st.author.name || `@${st.author.screenName}`}
                      </strong>
                      <span className="muted">@{st.author.screenName}</span>
                      {st.createdAtMs && (
                        <span className="muted">
                          · {formatTimestampAge(st.createdAtMs, locale)}
                        </span>
                      )}
                    </div>
                    <div className="kxc-qp-reply-text">
                      <RichTweetText
                        text={stripTrailingTcoNoise(
                          st.text,
                          Boolean(st.mediaItems?.length),
                          st.urlMap,
                          st.hiddenTcoUrls
                        )}
                        urlMap={st.urlMap}
                        hiddenTcoUrls={st.hiddenTcoUrls}
                        fallbackUrls={st.urls}
                        onOpenUrl={(url, e) => onOpenLink(url, e)}
                        onSeekVideoTimestamp={onSeekVideoTimestamp}
                        maxVideoDurationSec={maxVideoDurationSec}
                      />
                    </div>
                    {st.mediaItems && st.mediaItems.length > 0 && (
                      <MediaGallery
                        scopeKey={`self-${st.tweetId}`}
                        items={st.mediaItems}
                        qp={qp}
                        photoTheatreActive={
                          activePhotoTheatreScopeKey === `self-${st.tweetId}`
                        }
                        playbackRate={playbackRate}
                        onChangePlaybackRate={onChangePlaybackRate}
                        downloadPrefix={`${st.author.screenName || 'x'}-${st.tweetId}`}
                        closeOnRightClick={closeOnRightClick}
                        videoCoordinator={videoCoordinator}
                        onDownloadToast={onDownloadToast}
                        onToast={onToast}
                        onOpenLightbox={onOpenLightbox}
                        onOpenPhotoTheatre={onOpenPhotoTheatre}
                        onExitPhotoTheatre={onExitPhotoTheatre}
                        onCinemaChange={onCinemaChange}
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Purified Reader Replies */}
          <div className="kxc-qp-thread-group">
            <div className="kxc-qp-section-head">
              <span className="kxc-qp-section-title">
                💬 {qp.cleanRepliesHeading(visibleCleanReplies.length)}
              </span>
              <button
                type="button"
                className="kxc-qp-mode-chip"
                data-active={String(replyLoadMode === 'auto')}
                onClick={onToggleReplyLoadMode}
              >
                <Sparkles size={11} />
                <span>
                  {replyLoadMode === 'auto'
                    ? qp.modeToggleAuto
                    : qp.modeToggleOnDemand}
                </span>
              </button>
            </div>

            {/* Local 0-API Filter & Sort Chips */}
            {visibleCleanReplies.length > 0 && onChangeReplyFilter && (
              <div
                className="kxc-qp-reply-filters"
                data-kxc-qp-reply-filters="true"
                role="tablist"
              >
                {filterChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    role="tab"
                    aria-selected={replyFilter === chip.key}
                    className={`kxc-qp-reply-filter-chip${replyFilter === chip.key ? ' active' : ''}`}
                    data-kxc-qp-reply-filter={chip.key}
                    onClick={() => onChangeReplyFilter(chip.key)}
                  >
                    <span>{chip.label}</span>
                    {chip.count !== undefined && chip.count > 0 && (
                      <span className="kxc-qp-reply-filter-count">
                        {chip.count}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {visibleCleanReplies.length === 0 ? (
              <div className="kxc-qp-empty-replies">{qp.noCleanReplies}</div>
            ) : filteredReplies.length === 0 ? (
              <div className="kxc-qp-empty-replies">
                <span>{qp.replyFilterEmpty}</span>
                {onChangeReplyFilter && (
                  <button
                    type="button"
                    className="kxc-qp-pip-dock-link"
                    style={{ marginLeft: 8 }}
                    onClick={() => onChangeReplyFilter('all')}
                  >
                    {qp.replyFilterAll}
                  </button>
                )}
              </div>
            ) : (
              filteredReplies.map((rep) => {
                const isLiked =
                  replyLikedMap &&
                  Object.prototype.hasOwnProperty.call(
                    replyLikedMap,
                    rep.tweetId
                  )
                    ? Boolean(replyLikedMap[rep.tweetId])
                    : Boolean(rep.viewerFavorited);
                const likeDelta =
                  replyLikedMap &&
                  Object.prototype.hasOwnProperty.call(
                    replyLikedMap,
                    rep.tweetId
                  )
                    ? (isLiked ? 1 : 0) - (rep.viewerFavorited ? 1 : 0)
                    : 0;
                const displayRepLikes = Math.max(
                  0,
                  (rep.favoriteCount ?? 0) + likeDelta
                );
                const canModerateAuthor = Boolean(
                  rep.author.restId &&
                    UID.test(rep.author.restId) &&
                    (!viewerUid || rep.author.restId !== viewerUid)
                );
                const isLikeBusy = Boolean(replyLikeBusyMap?.[rep.tweetId]);

                return (
                  <div
                    key={rep.tweetId}
                    className="kxc-qp-thread-item"
                    data-kxc-qp-reply-id={rep.tweetId}
                  >
                    <UserAvatar author={rep.author} size={36} />
                    <div className="kxc-qp-reply-col">
                      <div className="kxc-qp-reply-meta">
                        <strong>
                          {rep.author.name || `@${rep.author.screenName}`}
                        </strong>
                        {rep.author.isBlueVerified && (
                          <span className="kxc-qp-blue-dot sm" title="X Blue">
                            ✓
                          </span>
                        )}
                        <span className="muted">@{rep.author.screenName}</span>
                        {rep.author.followersCount > 0 && (
                          <span className="muted">
                            · {formatCount(rep.author.followersCount, locale)}
                          </span>
                        )}
                        {rep.createdAtMs && (
                          <span className="muted">
                            · {formatTimestampAge(rep.createdAtMs, locale)}
                          </span>
                        )}
                        {displayRepLikes > 0 && !onLikeReply && (
                          <span className="kxc-qp-reply-likes">
                            ❤️ {formatCount(displayRepLikes, locale)}
                          </span>
                        )}
                        <div className="kxc-qp-reply-quick-actions">
                          {onLikeReply && (
                            <button
                              type="button"
                              className={`kxc-qp-reply-act-btn like${isLiked ? ' active' : ''}`}
                              data-kxc-qp-reply-action="like"
                              aria-pressed={isLiked}
                              disabled={isLikeBusy}
                              title={isLiked ? qp.actionUnlike : qp.actionLike}
                              aria-label={
                                isLiked ? qp.actionUnlike : qp.actionLike
                              }
                              onClick={(e) => {
                                e.stopPropagation();
                                onLikeReply(rep);
                              }}
                            >
                              <Heart
                                size={12}
                                fill={isLiked ? 'currentColor' : 'none'}
                              />
                              {displayRepLikes > 0 && (
                                <span>
                                  {formatCount(displayRepLikes, locale)}
                                </span>
                              )}
                            </button>
                          )}
                          {canModerateAuthor && onTagReplyAuthor && (
                            <button
                              type="button"
                              className="kxc-qp-reply-act-btn"
                              data-kxc-qp-reply-action="tag"
                              title={qp.tagAuthor}
                              aria-label={qp.tagAuthor}
                              onClick={(e) => {
                                e.stopPropagation();
                                onTagReplyAuthor(rep, e.currentTarget);
                              }}
                            >
                              <Tag size={12} />
                            </button>
                          )}
                          {canModerateAuthor && onBlockReplyAuthor && (
                            <button
                              type="button"
                              className="kxc-qp-reply-act-btn danger"
                              data-kxc-qp-reply-action="block"
                              title={qp.blockAuthor}
                              aria-label={qp.blockAuthor}
                              onClick={(e) => {
                                e.stopPropagation();
                                onBlockReplyAuthor(rep);
                              }}
                            >
                              <Ban size={12} />
                            </button>
                          )}
                          {canNavigateTweet && (
                            <button
                              type="button"
                              className="kxc-qp-peek-chip"
                              data-kxc-qp-action="peek-reply"
                              onClick={() => onNavigateTweetInPlace(rep)}
                            >
                              {qp.peekInsideBtn}
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="kxc-qp-reply-text">
                        <RichTweetText
                          text={stripTrailingTcoNoise(
                            rep.text,
                            Boolean(rep.mediaItems?.length),
                            rep.urlMap,
                            rep.hiddenTcoUrls
                          )}
                          urlMap={rep.urlMap}
                          hiddenTcoUrls={rep.hiddenTcoUrls}
                          fallbackUrls={rep.urls}
                          onOpenUrl={(url, e) => onOpenLink(url, e)}
                          onSeekVideoTimestamp={onSeekVideoTimestamp}
                          maxVideoDurationSec={maxVideoDurationSec}
                        />
                      </div>
                      {rep.mediaItems && rep.mediaItems.length > 0 && (
                        <MediaGallery
                          scopeKey={`reply-${rep.tweetId}`}
                          items={rep.mediaItems}
                          qp={qp}
                          photoTheatreActive={
                            activePhotoTheatreScopeKey ===
                            `reply-${rep.tweetId}`
                          }
                          playbackRate={playbackRate}
                          onChangePlaybackRate={onChangePlaybackRate}
                          downloadPrefix={`${rep.author.screenName || 'x'}-${rep.tweetId}`}
                          closeOnRightClick={closeOnRightClick}
                          videoCoordinator={videoCoordinator}
                          onDownloadToast={onDownloadToast}
                          onToast={onToast}
                          onOpenLightbox={onOpenLightbox}
                          onOpenPhotoTheatre={onOpenPhotoTheatre}
                          onExitPhotoTheatre={onExitPhotoTheatre}
                          onCinemaChange={onCinemaChange}
                        />
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {/* Manual Cursor Pagination: Load More Replies */}
            {threadResult.bottomCursor && onLoadMoreReplies && (
              <div className="kxc-qp-load-more-wrap">
                {loadMoreError && !loadingMoreReplies && (
                  <div className="kxc-qp-error-row" style={{ marginBottom: 6 }}>
                    <span>{qp.loadFailed(loadMoreError)}</span>
                  </div>
                )}
                <button
                  type="button"
                  className="kxc-qp-load-more-btn"
                  data-kxc-qp-action="load-more-replies"
                  disabled={loadingMoreReplies}
                  onClick={onLoadMoreReplies}
                >
                  <ChevronDown size={14} />
                  <span>
                    {loadingMoreReplies
                      ? qp.loadingMoreReplies
                      : qp.loadMoreRepliesBtn}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Aggregated Filtered Spam Summary */}
          {threadResult.totalHiddenCount > 0 && (
            <div className="kxc-qp-spam-summary">
              <button
                type="button"
                className="kxc-qp-spam-toggle"
                aria-expanded={showHiddenSpam}
                onClick={onToggleHiddenSpam}
              >
                {qp.hiddenSpamSummary(
                  threadResult.totalHiddenCount,
                  showHiddenSpam
                )}
              </button>
              {showHiddenSpam && (
                <div className="kxc-qp-spam-list">
                  {threadResult.hiddenReplies.map((hr) => (
                    <div key={hr.tweet.tweetId} className="kxc-qp-spam-row">
                      <UserAvatar author={hr.tweet.author} size={26} />
                      <div className="kxc-qp-reply-col">
                        <div className="kxc-qp-reply-meta">
                          <strong>@{hr.tweet.author.screenName}</strong>
                          {hr.reasonText && (
                            <Pill kind="neutral">{hr.reasonText}</Pill>
                          )}
                        </div>
                        <div className="kxc-qp-spam-snippet">
                          {hr.tweet.text.slice(0, 180)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <a
            href={cleanTweetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="kxc-qp-view-all-link"
            onClick={(e) => {
              e.stopPropagation();
              onOpenLink(cleanTweetUrl, e);
            }}
          >
            {qp.viewAllOnX}
          </a>
        </div>
      )}
    </div>
  );
}

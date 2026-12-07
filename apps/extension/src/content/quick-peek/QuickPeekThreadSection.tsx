import type { MouseEvent as ReactMouseEvent } from 'react';
import { Copy, MessageSquare, Sparkles } from 'lucide-react';
import type {
  ExtractedTweet,
  QuickPeekPlaybackRate,
  QuickPeekReplyLoadMode,
  QuickPeekThreadResult,
  SupportedLocale,
} from '@keepxclean/shared';
import { formatCount, type useQuickPeekUiI18n } from '../../i18n';
import { Button, Pill } from '../../ui/components';
import type { QuickPeekLightboxState } from '../QuickPeekLightbox';
import { MediaGallery } from './QuickPeekMedia';
import { RichTweetText, UserAvatar } from './QuickPeekPrimitives';
import type { QuickPeekVideoCoordinator } from './types';
import { formatTimestampAge, stripTrailingTcoNoise } from './utils';

export function QuickPeekThreadSection({
  locale,
  qp,
  effectiveReplies,
  cleanTweetUrl,
  threadResult,
  loadingThread,
  rateLimitedAuto,
  threadError,
  showHiddenSpam,
  replyLoadMode,
  playbackRate = 1,
  onChangePlaybackRate,
  closeOnRightClick,
  videoCoordinator,
  canNavigateTweet,
  onLoadThread,
  onCopyAuthorThread,
  onCopyAuthorThreadMarkdown,
  onToggleReplyLoadMode,
  onToggleHiddenSpam,
  onNavigateTweetInPlace,
  onOpenLink,
  onOpenLightbox,
  onCinemaChange,
  onDownloadToast,
}: {
  locale: SupportedLocale;
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  effectiveReplies: number;
  cleanTweetUrl: string;
  threadResult: QuickPeekThreadResult | null;
  loadingThread: boolean;
  rateLimitedAuto: boolean;
  threadError: string;
  showHiddenSpam: boolean;
  replyLoadMode: QuickPeekReplyLoadMode;
  playbackRate?: QuickPeekPlaybackRate;
  onChangePlaybackRate?: (rate: QuickPeekPlaybackRate) => void;
  closeOnRightClick: boolean;
  videoCoordinator: QuickPeekVideoCoordinator;
  canNavigateTweet: boolean;
  onLoadThread: (mode: 'manual') => void;
  onCopyAuthorThread: () => void;
  onCopyAuthorThreadMarkdown?: () => void;
  onToggleReplyLoadMode: () => void;
  onToggleHiddenSpam: () => void;
  onNavigateTweetInPlace: (tweet: ExtractedTweet) => void;
  onOpenLink: (url: string, event?: ReactMouseEvent<HTMLAnchorElement>) => void;
  onOpenLightbox: (state: QuickPeekLightboxState) => void;
  onCinemaChange: (active: boolean, exitFn?: () => void) => void;
  onDownloadToast: () => void;
}) {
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
                      />
                    </div>
                    {st.mediaItems && st.mediaItems.length > 0 && (
                      <MediaGallery
                        scopeKey={`self-${st.tweetId}`}
                        items={st.mediaItems}
                        qp={qp}
                        playbackRate={playbackRate}
                        onChangePlaybackRate={onChangePlaybackRate}
                        downloadPrefix={`${st.author.screenName || 'x'}-${st.tweetId}`}
                        closeOnRightClick={closeOnRightClick}
                        videoCoordinator={videoCoordinator}
                        onDownloadToast={onDownloadToast}
                        onOpenLightbox={onOpenLightbox}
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
                💬 {qp.cleanRepliesHeading(threadResult.cleanReplies.length)}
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
            {threadResult.cleanReplies.length === 0 ? (
              <div className="kxc-qp-empty-replies">{qp.noCleanReplies}</div>
            ) : (
              threadResult.cleanReplies.map((rep) => (
                <div key={rep.tweetId} className="kxc-qp-thread-item">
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
                      {rep.favoriteCount > 0 && (
                        <span className="kxc-qp-reply-likes">
                          ❤️ {formatCount(rep.favoriteCount, locale)}
                        </span>
                      )}
                      {canNavigateTweet && (
                        <button
                          type="button"
                          className="kxc-qp-peek-chip"
                          data-kxc-qp-action="peek-reply"
                          style={
                            rep.favoriteCount > 0
                              ? { marginLeft: 4 }
                              : { marginLeft: 'auto' }
                          }
                          onClick={() => onNavigateTweetInPlace(rep)}
                        >
                          {qp.peekInsideBtn}
                        </button>
                      )}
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
                      />
                    </div>
                    {rep.mediaItems && rep.mediaItems.length > 0 && (
                      <MediaGallery
                        scopeKey={`reply-${rep.tweetId}`}
                        items={rep.mediaItems}
                        qp={qp}
                        playbackRate={playbackRate}
                        onChangePlaybackRate={onChangePlaybackRate}
                        downloadPrefix={`${rep.author.screenName || 'x'}-${rep.tweetId}`}
                        closeOnRightClick={closeOnRightClick}
                        videoCoordinator={videoCoordinator}
                        onDownloadToast={onDownloadToast}
                        onOpenLightbox={onOpenLightbox}
                        onCinemaChange={onCinemaChange}
                      />
                    )}
                  </div>
                </div>
              ))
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

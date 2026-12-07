import {
  Bookmark,
  Heart,
  Lock,
  MessageCircle,
  Quote,
  Repeat2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type {
  NativeTweetActionKind,
  ReplyRestrictionKind,
  SupportedLocale,
} from '@keepxclean/shared';
import { formatCount, type useQuickPeekUiI18n } from '../../i18n';

export function QuickPeekActionsBar({
  locale,
  qp,
  replyCount,
  retweetCount,
  favoriteCount,
  bookmarkCount,
  favorited,
  retweeted,
  bookmarked,
  following,
  canFollow,
  replyRestriction,
  busyActions,
  onReply,
  onQuote,
  onTweetAction,
  onToggleFollow,
}: {
  locale: SupportedLocale;
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  replyCount: number;
  retweetCount: number;
  favoriteCount: number;
  bookmarkCount: number;
  favorited: boolean;
  retweeted: boolean;
  bookmarked: boolean;
  following: boolean;
  canFollow: boolean;
  replyRestriction?: ReplyRestrictionKind;
  busyActions: Partial<Record<'like' | 'bookmark' | 'retweet' | 'follow', boolean>>;
  onReply: () => void;
  onQuote?: () => void;
  onTweetAction: (action: NativeTweetActionKind) => void;
  onToggleFollow: () => void;
}) {
  const isBusy = (key: 'like' | 'bookmark' | 'retweet' | 'follow') =>
    Boolean(busyActions[key]);

  return (
    <div
      className="kxc-qp-native-bar"
      data-kxc-qp-native-bar="true"
      role="toolbar"
      aria-label="X actions"
    >
      <button
        type="button"
        className={`kxc-qp-native-btn reply${replyRestriction ? ' restricted' : ''}`}
        data-kxc-qp-native="reply"
        title={replyRestriction ? qp.actionReplyRestricted : qp.actionReply}
        aria-label={replyRestriction ? qp.actionReplyRestricted : qp.actionReply}
        onClick={(e) => {
          e.stopPropagation();
          onReply();
        }}
      >
        <MessageCircle size={15} />
        {replyRestriction && <Lock size={10.5} className="kxc-qp-lock-badge" />}
        <span>{replyCount > 0 ? formatCount(replyCount, locale) : qp.actionReply}</span>
      </button>

      <button
        type="button"
        className={`kxc-qp-native-btn retweet${retweeted ? ' active' : ''}`}
        data-kxc-qp-native="retweet"
        data-active={String(retweeted)}
        aria-pressed={retweeted}
        disabled={isBusy('retweet')}
        title={retweeted ? qp.actionUnretweet : qp.actionRetweet}
        aria-label={retweeted ? qp.actionUnretweet : qp.actionRetweet}
        onClick={(e) => {
          e.stopPropagation();
          onTweetAction(retweeted ? 'unretweet' : 'retweet');
        }}
      >
        <Repeat2 size={15.5} />
        <span>
          {retweetCount > 0 ? formatCount(retweetCount, locale) : qp.actionRetweet}
        </span>
      </button>

      {onQuote && (
        <button
          type="button"
          className="kxc-qp-native-btn quote"
          data-kxc-qp-native="quote"
          title={qp.actionQuote}
          aria-label={qp.actionQuote}
          onClick={(e) => {
            e.stopPropagation();
            onQuote();
          }}
        >
          <Quote size={14} />
          <span>{qp.actionQuote}</span>
        </button>
      )}

      <button
        type="button"
        className={`kxc-qp-native-btn like${favorited ? ' active' : ''}`}
        data-kxc-qp-native="like"
        data-active={String(favorited)}
        aria-pressed={favorited}
        disabled={isBusy('like')}
        title={favorited ? qp.actionUnlike : qp.actionLike}
        aria-label={favorited ? qp.actionUnlike : qp.actionLike}
        onClick={(e) => {
          e.stopPropagation();
          onTweetAction(favorited ? 'unfavorite' : 'favorite');
        }}
      >
        <Heart size={15} fill={favorited ? 'currentColor' : 'none'} />
        <span>
          {favoriteCount > 0 ? formatCount(favoriteCount, locale) : qp.actionLike}
        </span>
      </button>

      <button
        type="button"
        className={`kxc-qp-native-btn bookmark${bookmarked ? ' active' : ''}`}
        data-kxc-qp-native="bookmark"
        data-active={String(bookmarked)}
        aria-pressed={bookmarked}
        disabled={isBusy('bookmark')}
        title={bookmarked ? qp.actionUnbookmark : qp.actionBookmark}
        aria-label={bookmarked ? qp.actionUnbookmark : qp.actionBookmark}
        onClick={(e) => {
          e.stopPropagation();
          onTweetAction(bookmarked ? 'unbookmark' : 'bookmark');
        }}
      >
        <Bookmark size={15} fill={bookmarked ? 'currentColor' : 'none'} />
        <span>
          {bookmarkCount > 0
            ? formatCount(bookmarkCount, locale)
            : qp.actionBookmark}
        </span>
      </button>

      {canFollow && (
        <button
          type="button"
          className={`kxc-qp-native-btn follow${following ? ' active' : ''}`}
          data-kxc-qp-native="follow"
          data-active={String(following)}
          aria-pressed={following}
          disabled={isBusy('follow')}
          title={following ? qp.actionUnfollow : qp.actionFollow}
          aria-label={following ? qp.actionUnfollow : qp.actionFollow}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFollow();
          }}
        >
          {following ? <UserCheck size={14} /> : <UserPlus size={14} />}
          <span>{following ? qp.actionFollowing : qp.actionFollow}</span>
        </button>
      )}
    </div>
  );
}

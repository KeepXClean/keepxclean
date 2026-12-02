import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  UserCheck,
  Trash2,
  Ban,
  CheckCircle2,
  MessageSquare,
  Repeat2,
  Heart,
  BarChart3,
  Tag,
} from 'lucide-react';
import { getPostXRayMessages, resolveLocale } from '@keepxclean/shared';
import {
  formatHandle,
  type SandboxAccountNote,
  type SandboxDisplayMode,
  type SandboxNotePresetId,
  type SandboxTweet,
} from './types';

const NOTE_PRESET_DEFS: Array<{
  id: SandboxNotePresetId;
  color: SandboxAccountNote['color'];
  zhCN: string;
  zhTW: string;
  en: string;
}> = [
  { id: 'gem', color: 'emerald', zhCN: '💎 优质信源', zhTW: '💎 優質信源', en: '💎 High-Signal' },
  { id: 'clown', color: 'amber', zhCN: '🤡 乐子/反指', zhTW: '🤡 樂子/反指', en: '🤡 Contrarian' },
  { id: 'ai_matrix', color: 'violet', zhCN: '🤖 AI矩阵', zhTW: '🤖 AI矩陣', en: '🤖 AI Matrix' },
  { id: 'marketing', color: 'sky', zhCN: '📢 营销洗稿', zhTW: '📢 行銷洗稿', en: '📢 Shill / Farm' },
  { id: 'watch', color: 'rose', zhCN: '👀 待观察', zhTW: '👀 待觀察', en: '👀 Watchlist' },
];

export function formatSandboxNoteLabel(
  presetId: SandboxNotePresetId,
  locale: string
): string {
  const def = NOTE_PRESET_DEFS.find((d) => d.id === presetId) ?? NOTE_PRESET_DEFS[0];
  if (locale === 'zh-TW') return def.zhTW;
  if (locale.startsWith('zh')) return def.zhCN;
  return def.en;
}

export function XVerifiedBadge({ size = 15 }: { size?: number }) {
  return (
    <span className="tweet-verified-badge" title="Verified Account">
      <svg
        width={size}
        height={size}
        viewBox="0 0 22 22"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816z"
          fill="#1D9BF0"
        />
        <path
          d="M9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z"
          fill="#FFFFFF"
        />
      </svg>
    </span>
  );
}

export interface TweetItemProps {
  tweet: SandboxTweet;
  isFiltered: boolean;
  displayMode: SandboxDisplayMode;
  staggerIndex: number;
  onQuickClean: (tweet: SandboxTweet) => void;
  onWhitelist: (authorHandle: string) => void;
  accountNote?: SandboxAccountNote;
  onSaveNote?: (authorHandle: string, note: SandboxAccountNote | null) => void;
  showProtectionHints?: boolean;
  showDuplicateKeptHint?: boolean;
  locale?: string;
}

export function TweetItem({
  tweet,
  isFiltered,
  displayMode,
  staggerIndex,
  onQuickClean,
  onWhitelist,
  accountNote,
  onSaveNote,
  showProtectionHints = false,
  showDuplicateKeptHint = false,
  locale = 'zh-CN',
}: TweetItemProps) {
  const [expanded, setExpanded] = useState(false);
  const [xrayOpen, setXrayOpen] = useState(false);
  const [xrayPinned, setXrayPinned] = useState(false);
  const [deepChecked, setDeepChecked] = useState(false);
  const [tagMenuOpen, setTagMenuOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isFiltered || displayMode !== 'folded') {
      setExpanded(false);
    }
    setXrayOpen(false);
    setXrayPinned(false);
    setTagMenuOpen(false);
  }, [isFiltered, displayMode]);

  useEffect(() => {
    return () => {
      if (hoverCloseTimerRef.current) {
        clearTimeout(hoverCloseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!xrayOpen && !tagMenuOpen) return;
    const handleOutside = (ev: MouseEvent | PointerEvent) => {
      const target = ev.target as Node | null;
      if (target && wrapperRef.current && !wrapperRef.current.contains(target)) {
        setXrayOpen(false);
        setXrayPinned(false);
        setTagMenuOpen(false);
      }
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setXrayOpen(false);
        setXrayPinned(false);
        setTagMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [xrayOpen, tagMenuOpen]);

  const handleAvatarMouseEnter = () => {
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    setTagMenuOpen(false);
    setXrayOpen(true);
  };

  const handleAvatarMouseLeave = () => {
    if (xrayPinned) return;
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
    }
    hoverCloseTimerRef.current = setTimeout(() => {
      setXrayOpen(false);
      hoverCloseTimerRef.current = null;
    }, 90);
  };

  const handleAvatarClick = () => {
    if (hoverCloseTimerRef.current) {
      clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    setTagMenuOpen(false);
    if (xrayOpen && xrayPinned) {
      setXrayOpen(false);
      setXrayPinned(false);
    } else {
      setXrayOpen(true);
      setXrayPinned(true);
    }
  };

  const isZhTW = locale === 'zh-TW';
  const isZh = locale.startsWith('zh');
  const pxr = getPostXRayMessages(resolveLocale('auto', locale));
  const isReplyBookmarkGem = tweet.id.endsWith('-clean-1');

  // Intercepted & Hide Mode: completely collapse to 0 height
  if (isFiltered && displayMode === 'hide') {
    return (
      <div
        className={`tweet-item-wrapper hidden stagger-${staggerIndex}`}
        aria-hidden="true"
        data-tweet-id={tweet.id}
      />
    );
  }

  // Intercepted & Folded Bar Mode
  if (isFiltered && displayMode === 'folded') {
    return (
      <div
        className={`tweet-item-wrapper stagger-${staggerIndex}`}
        data-tweet-id={tweet.id}
      >
        <div
          className={`folded-bar-container collapse-bar${
            expanded ? ' expanded' : ''
          }`}
          data-expanded={expanded ? 'true' : undefined}
        >
          <button
            type="button"
            className="folded-bar-summary collapse-trigger"
            aria-expanded={expanded}
            aria-controls={`folded-detail-${tweet.id}`}
            onClick={() => setExpanded(!expanded)}
          >
            <span className="folded-bar-icon">
              <img
                src="/logo-small.svg"
                alt="KeepXClean"
                width={16}
                height={16}
              />
            </span>
            <span className="folded-bar-text">
              <span className="folded-author">
                {formatHandle(tweet.author.handle)}
              </span>
              <span className="folded-sep">·</span>
              <span className="folded-reason">
                {tweet.filterReason?.ruleName ||
                  (isZh ? '已拦截内容' : 'Filtered Content')}
              </span>
            </span>
            <span className="btn-folded-toggle">
              {expanded
                ? isZh
                  ? '收起'
                  : 'Collapse'
                : isZh
                ? '展开查看'
                : 'View'}
              {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </span>
          </button>

          {expanded && (
            <div
              id={`folded-detail-${tweet.id}`}
              className="folded-expanded-view"
            >
              <div className="folded-expanded-header">
                <div className="folded-expanded-badges">
                  {tweet.filterReason && (
                    <span className={`risk-tag ${tweet.filterReason.category}`}>
                      {tweet.filterReason.category.replace(/_/g, ' ').toUpperCase()}
                    </span>
                  )}
                  <span className="tweet-author-handle">UID {tweet.id}</span>
                </div>
                <div className="folded-expanded-actions">
                  <button
                    type="button"
                    className="btn-collapse-action"
                    onClick={() => setExpanded(false)}
                  >
                    {isZh ? '收起' : 'Collapse'}
                  </button>
                  <button
                    type="button"
                    className="btn-collapse-action primary"
                    onClick={() => onWhitelist(tweet.author.handle)}
                  >
                    <UserCheck size={12} />
                    <span>{isZh ? '加入白名单' : 'Whitelist'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-collapse-action danger"
                    onClick={() => onQuickClean(tweet)}
                  >
                    <Trash2 size={12} />
                    <span>{isZh ? '净空' : 'Clean'}</span>
                  </button>
                </div>
              </div>

              {tweet.filterReason?.evidence && (
                <div className="folded-expanded-evidence">
                  <strong>{isZh ? '命中依据：' : 'Evidence: '}</strong>
                  <span>{tweet.filterReason.evidence}</span>
                </div>
              )}

              {tweet.author.impersonatedTargetHandle && (
                <div
                  className="sandbox-impersonator-compare"
                  data-testid="sandbox-impersonator-compare"
                >
                  <span className="sandbox-imp-label">
                    {isZhTW
                      ? `🎭 真身對比：假冒 ${tweet.author.impersonatedTargetHandle}（粉絲 ${tweet.author.followersCount ?? '0'} vs 真身 ${tweet.author.impersonatedTargetFollowers ?? '48.2K'}）`
                      : isZh
                      ? `🎭 真身对比：冒充 ${tweet.author.impersonatedTargetHandle}（粉丝 ${tweet.author.followersCount ?? '0'} vs 真身 ${tweet.author.impersonatedTargetFollowers ?? '48.2K'}）`
                      : `🎭 Anchor Compare: Spoofing ${tweet.author.impersonatedTargetHandle} (${tweet.author.followersCount ?? '0'} vs real ${tweet.author.impersonatedTargetFollowers ?? '48.2K'} followers)`}
                  </span>
                  {tweet.author.previousHandle && (
                    <span className="sandbox-rename-pill">
                      {isZhTW
                        ? `🔄 曾用 ${tweet.author.previousHandle}`
                        : isZh
                        ? `🔄 曾用 ${tweet.author.previousHandle}`
                        : `🔄 Was ${tweet.author.previousHandle}`}
                    </span>
                  )}
                </div>
              )}

              {/* Reveal original tweet content */}
              <div className="tweet-card" style={{ opacity: 0.9 }}>
                <div className="tweet-avatar-col">
                  <img
                    src={tweet.author.avatar}
                    alt={tweet.author.name}
                    className="tweet-avatar"
                  />
                </div>
                <div className="tweet-content-col">
                  <div className="tweet-header-row">
                    <div className="tweet-author-info">
                      <span className="tweet-author-name">
                        {tweet.author.name}
                      </span>
                      {(tweet.author.isBlueVerified ||
                        tweet.author.isVerified) && (
                        <XVerifiedBadge size={15} />
                      )}
                      <span className="tweet-author-handle">
                        {formatHandle(tweet.author.handle)}
                      </span>
                      <span className="tweet-timestamp">
                        · {tweet.createdAt}
                      </span>
                    </div>
                  </div>
                  {isReplyBookmarkGem && (
            <div
              className="sandbox-reply-post-xray"
              data-testid="sandbox-reply-post-xray"
            >
              <span className="sandbox-post-xray-pill positive">
                {pxr.bookmarkGem('36%')}
              </span>
            </div>
          )}
          <p className="tweet-body-text">{tweet.content}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const hasPopoverOpen = xrayOpen || tagMenuOpen;

  // Normal visible X reply
  return (
    <div
      ref={wrapperRef}
      className={`tweet-item-wrapper stagger-${staggerIndex}${
        hasPopoverOpen ? ' popover-open' : ''
      }`}
      data-tweet-id={tweet.id}
    >
      <article className="tweet-card">
        <div className="tweet-avatar-col">
          <div
            className="sandbox-avatar-xray-anchor"
            onMouseEnter={handleAvatarMouseEnter}
            onMouseLeave={handleAvatarMouseLeave}
          >
            <button
              type="button"
              className="sandbox-avatar-trigger"
              aria-expanded={xrayOpen}
              aria-label={
                isZhTW
                  ? `查看 ${tweet.author.name} 帳號透視卡`
                  : isZh
                  ? `查看 ${tweet.author.name} 账号透视卡`
                  : `Inspect ${tweet.author.name} X-Ray card`
              }
              onClick={handleAvatarClick}
            >
              <img
                src={tweet.author.avatar}
                alt={tweet.author.name}
                className="tweet-avatar"
              />
            </button>
            {xrayOpen && (
              <div
                className="sandbox-xray-hovercard"
                data-testid="sandbox-xray-hovercard"
                role="region"
                aria-label={
                  isZhTW
                    ? `${tweet.author.name} 帳號透視資訊`
                    : isZh
                    ? `${tweet.author.name} 账号透视信息`
                    : `${tweet.author.name} X-Ray diagnostics`
                }
              >
                <div className="sandbox-xray-top">
                  <strong>{tweet.author.name}</strong>
                  <span>{formatHandle(tweet.author.handle)}</span>
                </div>
                <div className="sandbox-xray-metrics">
                  {tweet.author.accountAge && (
                    <span className="sandbox-xray-chip">
                      {isZhTW
                        ? `註冊 ${tweet.author.accountAge}`
                        : isZh
                        ? `注册 ${tweet.author.accountAge}`
                        : `Joined ${tweet.author.accountAge}`}
                    </span>
                  )}
                  {tweet.author.followersCount && (
                    <span className="sandbox-xray-chip">
                      {isZhTW
                        ? `粉絲 ${tweet.author.followersCount}`
                        : isZh
                        ? `粉丝 ${tweet.author.followersCount}`
                        : `${tweet.author.followersCount} followers`}
                    </span>
                  )}
                  {tweet.author.listedCount && (
                    <span className="sandbox-xray-chip positive">
                      {isZhTW
                        ? `清單收錄 ${tweet.author.listedCount}`
                        : isZh
                        ? `列表收录 ${tweet.author.listedCount}`
                        : `Listed ${tweet.author.listedCount}`}
                    </span>
                  )}
                  {tweet.author.dailyPostsRate && (
                    <span className="sandbox-xray-chip">
                      {tweet.author.dailyPostsRate}
                    </span>
                  )}
                  {tweet.author.previousHandle && (
                    <span className="sandbox-xray-chip warning">
                      {isZh
                        ? `🔄 曾用 ${tweet.author.previousHandle}`
                        : `🔄 Was ${tweet.author.previousHandle}`}
                    </span>
                  )}
                </div>
                <div
                  className="sandbox-xray-diet"
                  data-testid="sandbox-xray-diet"
                >
                  {isZhTW
                    ? '近 12 則：原創 78% · 轉推 8% · 回覆 14% ｜ 外鏈 12%'
                    : isZh
                    ? '近 12 条：原创 78% · 转推 8% · 回复 14% ｜ 外链 12%'
                    : 'Last 12: Orig 78% · RT 8% · Reply 14% ｜ Links 12%'}
                </div>
                <div className="sandbox-xray-deep-row">
                  {!deepChecked ? (
                    <button
                      type="button"
                      className="sandbox-note-preset-btn"
                      data-testid="sandbox-deep-check-btn"
                      onClick={() => setDeepChecked(true)}
                    >
                      {isZhTW
                        ? '🔍 深度驗號'
                        : isZh
                        ? '🔍 深度验号'
                        : '🔍 Deep Check'}
                    </button>
                  ) : (
                    <span
                      className="sandbox-xray-chip positive"
                      data-testid="sandbox-deep-check-result"
                    >
                      {isZhTW
                        ? '常駐地：Singapore · 官方改名 0 次'
                        : isZh
                        ? '常驻地：Singapore · 官方改名 0 次'
                        : 'Based in: Singapore · Official renames: 0'}
                    </span>
                  )}
                </div>
                {onSaveNote && (
                  <div className="sandbox-xray-note-row">
                    {NOTE_PRESET_DEFS.slice(0, 3).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={accountNote?.presetId === preset.id}
                        className={`sandbox-note-preset-btn ${
                          accountNote?.presetId === preset.id ? 'active' : ''
                        }`}
                        onClick={() =>
                          onSaveNote(
                            tweet.author.handle,
                            accountNote?.presetId === preset.id
                              ? null
                              : { presetId: preset.id, color: preset.color }
                          )
                        }
                      >
                        {isZhTW ? preset.zhTW : isZh ? preset.zhCN : preset.en}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="tweet-content-col">
          <div className="tweet-header-row">
            <div className="tweet-author-info">
              <span className="tweet-author-name">{tweet.author.name}</span>
              {tweet.author.isAuthor && (
                <span className="tweet-op-badge">OP</span>
              )}
              {(tweet.author.isBlueVerified || tweet.author.isVerified) && (
                <XVerifiedBadge size={15} />
              )}
              <span className="tweet-author-handle">
                {formatHandle(tweet.author.handle)}
              </span>
              <span className="tweet-timestamp">· {tweet.createdAt}</span>
              {accountNote && (
                <span
                  className={`sandbox-note-pill tone-${accountNote.color}`}
                  data-testid="sandbox-note-pill"
                >
                  {formatSandboxNoteLabel(accountNote.presetId, locale)}
                </span>
              )}
              {tweet.author.previousHandle && (
                <span
                  className="sandbox-rename-pill"
                  data-testid="sandbox-rename-pill"
                >
                  {isZh
                    ? `🔄 曾用 ${tweet.author.previousHandle}`
                    : `🔄 Was ${tweet.author.previousHandle}`}
                </span>
              )}
              {tweet.sponsoredTag && (
                <span className="tweet-sponsored-tag">
                  {tweet.sponsoredTag}
                </span>
              )}
              {showProtectionHints && tweet.protectedNotice && (
                <span
                  className="tweet-protected-badge"
                  data-testid="grok-protected-badge"
                >
                  <CheckCircle2 size={11} aria-hidden="true" />
                  <span>{tweet.protectedNotice}</span>
                </span>
              )}
              {showDuplicateKeptHint && tweet.duplicateNotice && (
                <span
                  className="tweet-duplicate-kept-badge"
                  data-testid="duplicate-first-kept-badge"
                >
                  {tweet.duplicateNotice}
                </span>
              )}
            </div>
            {!tweet.isOriginalPost && (
              <div className="tweet-top-actions">
                <button
                  type="button"
                  className="btn-quick-clean"
                  aria-label={
                    isZhTW
                      ? `攔截 ${formatHandle(tweet.author.handle)}`
                      : isZh
                      ? `净空拦截 ${formatHandle(tweet.author.handle)}`
                      : `Clean ${formatHandle(tweet.author.handle)}`
                  }
                  onClick={() => onQuickClean(tweet)}
                >
                  <Ban size={12} />
                  <span>{isZhTW ? '淨空' : isZh ? '净空' : 'Clean'}</span>
                </button>
                {onSaveNote && (
                  <button
                    type="button"
                    className="btn-quick-tag"
                    data-testid="sandbox-quick-tag-btn"
                    aria-expanded={tagMenuOpen}
                    aria-label={
                      isZhTW
                        ? `貼標籤 ${formatHandle(tweet.author.handle)}`
                        : isZh
                        ? `贴标签 ${formatHandle(tweet.author.handle)}`
                        : `Tag ${formatHandle(tweet.author.handle)}`
                    }
                    onClick={() => {
                      setXrayOpen(false);
                      setXrayPinned(false);
                      setTagMenuOpen((prev) => !prev);
                    }}
                  >
                    <Tag size={12} />
                  </button>
                )}
              </div>
            )}
          </div>
          {tagMenuOpen && onSaveNote && (
            <div
              className="sandbox-quick-tag-popover"
              data-testid="sandbox-quick-tag-popover"
            >
              {NOTE_PRESET_DEFS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={accountNote?.presetId === preset.id}
                  className={`sandbox-note-preset-btn ${
                    accountNote?.presetId === preset.id ? 'active' : ''
                  }`}
                  onClick={() => {
                    onSaveNote(
                      tweet.author.handle,
                      accountNote?.presetId === preset.id
                        ? null
                        : { presetId: preset.id, color: preset.color }
                    );
                    setTagMenuOpen(false);
                  }}
                >
                  {isZhTW ? preset.zhTW : isZh ? preset.zhCN : preset.en}
                </button>
              ))}
            </div>
          )}
          {isReplyBookmarkGem && (
            <div
              className="sandbox-reply-post-xray"
              data-testid="sandbox-reply-post-xray"
            >
              <span className="sandbox-post-xray-pill positive">
                {pxr.bookmarkGem('36%')}
              </span>
            </div>
          )}
          <p className="tweet-body-text">{tweet.content}</p>

          {/* Authentic X Reply Engagement Bar */}
          <div className="x-reply-metrics" aria-hidden="true">
            <span className="x-reply-metric">
              <MessageSquare size={14} />
              <span className="tabular-nums">{tweet.metrics.replies}</span>
            </span>
            <span className="x-reply-metric">
              <Repeat2 size={14} />
              <span className="tabular-nums">{tweet.metrics.retweets}</span>
            </span>
            <span className="x-reply-metric">
              <Heart size={14} />
              <span className="tabular-nums">{tweet.metrics.likes}</span>
            </span>
            <span className="x-reply-metric">
              <BarChart3 size={14} />
              <span className="tabular-nums">
                {tweet.metrics.likes * 18 + 120}
              </span>
            </span>
          </div>
        </div>
      </article>
    </div>
  );
}

import type { RefObject } from 'react';
import {
  ArrowUpRight,
  Ban,
  Bookmark,
  Check,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  Keyboard,
  Link2,
  MoreHorizontal,
  PowerOff,
  ShieldAlert,
  Sparkles,
  Tag,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  ExtractedAuthor,
  ExtractedMediaItem,
  ExtractedTweet,
  QuickPeekConfig,
  QuickPeekCopyFormat,
  QuickPeekReplyLoadMode,
  UnwoundUrlInfo,
} from '@keepxclean/shared';
import type {
  usePostXRayUiI18n,
  useQuickPeekUiI18n,
} from '../../i18n';
import type { QuickTagRequest } from '../QuickTagPopover';
import { triggerMediaDownload } from './utils';

export function QuickPeekToolbar({
  qp,
  px,
  cleanTweetUrl,
  copyFormat,
  enableShortcuts,
  mediaDirectTheatre,
  theatreAutoUnmute,
  replyLoadMode,
  closeOnRightClick,
  closeOnSpace,
  closeOnMidOrDblClick,
  closeOnMouseLeave,
  isSelf,
  hasValidUid,
  isPinnedSignal,
  effectiveAuthor,
  effectiveTweetId,
  liveTweet,
  primaryPhoto,
  primaryVideo,
  primaryUnwound,
  effectivePrimaryDomain,
  domainAlreadyBlocked,
  moreOpen,
  moreWrapRef,
  onSetMoreOpen,
  onOpenBackground,
  onCopyCleanUrl,
  onCopyFullText,
  onCopyFormatted,
  onDownloadMarkdown,
  onOpenShortcutHelp,
  onPinTopSignal,
  onOpenQuickTag,
  onBlockPermanent,
  onMute24h,
  onBlockDomain,
  onToggleReplyLoadMode,
  onPatchQuickPeek,
  onDisableQuickPeek,
  onToast,
}: {
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  px: ReturnType<typeof usePostXRayUiI18n>;
  cleanTweetUrl: string;
  copyFormat: QuickPeekCopyFormat;
  enableShortcuts: boolean;
  mediaDirectTheatre: boolean;
  theatreAutoUnmute: boolean;
  replyLoadMode: QuickPeekReplyLoadMode;
  closeOnRightClick: boolean;
  closeOnSpace: boolean;
  closeOnMidOrDblClick: boolean;
  closeOnMouseLeave: boolean;
  isSelf: boolean;
  hasValidUid: boolean;
  isPinnedSignal: boolean;
  effectiveAuthor: ExtractedAuthor;
  effectiveTweetId: string;
  liveTweet: ExtractedTweet;
  primaryPhoto?: ExtractedMediaItem;
  primaryVideo?: ExtractedMediaItem;
  primaryUnwound?: UnwoundUrlInfo;
  effectivePrimaryDomain?: string;
  domainAlreadyBlocked: boolean;
  moreOpen: boolean;
  moreWrapRef: RefObject<HTMLDivElement | null>;
  onSetMoreOpen: (next: boolean | ((prev: boolean) => boolean)) => void;
  onOpenBackground: (url: string, notify?: boolean, active?: boolean) => void;
  onCopyCleanUrl: () => void;
  onCopyFullText: () => void;
  onCopyFormatted: (mode: QuickPeekCopyFormat) => void;
  onDownloadMarkdown: () => void;
  onOpenShortcutHelp: () => void;
  onPinTopSignal: () => void;
  onOpenQuickTag: (req: QuickTagRequest) => void;
  onBlockPermanent: () => void;
  onMute24h: () => void;
  onBlockDomain: (domain: string) => void;
  onToggleReplyLoadMode: () => void;
  onPatchQuickPeek: (partial: Partial<QuickPeekConfig>) => void;
  onDisableQuickPeek: () => void;
  onToast: (kind: 'success' | 'error', text: string) => void;
}) {
  return (
    <div
      className="kxc-qp-toolbar"
      role="toolbar"
      aria-label={qp.windowTitle}
    >
      <div className="kxc-qp-tool-group">
        <button
          type="button"
          className="kxc-qp-tool-btn primary"
          data-kxc-qp-action="open-bg"
          onClick={() => onOpenBackground(cleanTweetUrl, true)}
        >
          <ArrowUpRight size={14} />
          <span>{qp.openBgTab}</span>
        </button>
        <button
          type="button"
          className="kxc-qp-tool-btn"
          data-kxc-qp-action="copy-url"
          onClick={onCopyCleanUrl}
        >
          <Link2 size={14} />
          <span>{qp.copyCleanLink}</span>
        </button>
        <button
          type="button"
          className="kxc-qp-tool-btn"
          data-kxc-qp-action="copy-text"
          data-copy-format={copyFormat}
          onClick={onCopyFullText}
        >
          <Copy size={13.5} />
          <span>
            {copyFormat === 'markdown' ? qp.copyMarkdownBtn : qp.copyPlainBtn}
          </span>
        </button>
        {primaryPhoto && (
          <button
            type="button"
            className="kxc-qp-tool-btn"
            data-kxc-qp-action="save-image"
            onClick={() => {
              onToast('success', qp.downloadingToast);
              const orig = primaryPhoto.origUrl || primaryPhoto.url;
              void triggerMediaDownload(
                orig,
                `${effectiveAuthor.screenName || 'x'}-${effectiveTweetId}.jpg`
              );
            }}
          >
            <Download size={13.5} />
            <span>{qp.downloadImage}</span>
          </button>
        )}
        {!primaryPhoto && primaryVideo?.videoUrl && (
          <button
            type="button"
            className="kxc-qp-tool-btn"
            data-kxc-qp-action="save-video"
            onClick={() => {
              onToast('success', qp.downloadingToast);
              void triggerMediaDownload(
                primaryVideo.videoUrl!,
                `${effectiveAuthor.screenName || 'x'}-${effectiveTweetId}.mp4`
              );
            }}
          >
            <Download size={13.5} />
            <span>{qp.downloadVideo}</span>
          </button>
        )}
      </div>

      <div className="kxc-qp-tool-group">
        <button
          type="button"
          className="kxc-qp-tool-btn accent"
          data-kxc-qp-action="pin-signal"
          aria-pressed={isPinnedSignal}
          onClick={onPinTopSignal}
        >
          <Bookmark size={13.5} />
          <span>
            {isPinnedSignal ? qp.pinnedSignalShort : qp.pinSignalShort}
          </span>
        </button>
        {!isSelf && hasValidUid && (
          <>
            <button
              type="button"
              className="kxc-qp-tool-btn"
              data-kxc-qp-action="quick-tag"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                onOpenQuickTag({
                  author: effectiveAuthor,
                  tweet: liveTweet,
                  anchorRect: {
                    top: rect.top,
                    left: rect.left,
                    bottom: rect.bottom,
                    right: rect.right,
                  },
                });
              }}
            >
              <Tag size={13.5} />
              <span>{qp.tagAuthor}</span>
            </button>
            <button
              type="button"
              className="kxc-qp-tool-btn danger"
              data-kxc-qp-action="block-author"
              onClick={onBlockPermanent}
            >
              <Ban size={13.5} />
              <span>{qp.blockAuthor}</span>
            </button>
          </>
        )}

        <div className="kxc-qp-more-wrap" ref={moreWrapRef}>
          <button
            type="button"
            className="kxc-qp-tool-btn icon-only"
            data-kxc-qp-action="more-menu"
            aria-expanded={moreOpen}
            aria-label={qp.moreActions}
            title={qp.moreActions}
            onClick={() => onSetMoreOpen((v) => !v)}
          >
            <MoreHorizontal size={15} />
          </button>
          {moreOpen && (
            <div className="kxc-qp-more-menu" role="menu">
              <button
                type="button"
                role="menuitem"
                className="kxc-qp-more-item"
                data-kxc-qp-action={
                  copyFormat === 'markdown' ? 'copy-plain' : 'copy-markdown'
                }
                onClick={() => {
                  onSetMoreOpen(false);
                  onCopyFormatted(
                    copyFormat === 'markdown' ? 'plain' : 'markdown'
                  );
                }}
              >
                <FileText size={14} />
                <span>
                  {copyFormat === 'markdown'
                    ? qp.copyPlainBtn
                    : qp.copyMarkdownBtn}
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="kxc-qp-more-item"
                data-kxc-qp-action="download-md"
                onClick={() => {
                  onSetMoreOpen(false);
                  onDownloadMarkdown();
                }}
              >
                <FileDown size={14} />
                <span>{qp.downloadMarkdownBtn}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="kxc-qp-more-item"
                data-kxc-qp-action="shortcut-help"
                onClick={() => {
                  onSetMoreOpen(false);
                  onOpenShortcutHelp();
                }}
              >
                <Keyboard size={14} />
                <span>{qp.shortcutsHelpBtn}</span>
              </button>
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={enableShortcuts}
                data-kxc-qp-shortcut-opt="enabled"
                className="kxc-qp-more-item"
                onClick={() =>
                  onPatchQuickPeek({ enableShortcuts: !enableShortcuts })
                }
              >
                <Keyboard size={14} />
                <span>{qp.prefShortcutsTitle}</span>
                {enableShortcuts && (
                  <Check size={14} className="kxc-qp-more-check" />
                )}
              </button>
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={copyFormat === 'markdown'}
                data-kxc-qp-copy-opt="markdown"
                className="kxc-qp-more-item"
                onClick={() =>
                  onPatchQuickPeek({
                    copyFormat:
                      copyFormat === 'markdown' ? 'plain' : 'markdown',
                  })
                }
              >
                <Copy size={14} />
                <span>{qp.copyMarkdownBtn}</span>
                {copyFormat === 'markdown' && (
                  <Check size={14} className="kxc-qp-more-check" />
                )}
              </button>

              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={replyLoadMode === 'auto'}
                className="kxc-qp-more-item"
                onClick={() => {
                  onToggleReplyLoadMode();
                  onSetMoreOpen(false);
                }}
              >
                <Sparkles size={14} />
                <span>{qp.modeToggleAuto}</span>
                {replyLoadMode === 'auto' && (
                  <Check size={14} className="kxc-qp-more-check" />
                )}
              </button>

              {primaryPhoto && primaryVideo?.videoUrl && (
                <button
                  type="button"
                  role="menuitem"
                  className="kxc-qp-more-item"
                  data-kxc-qp-action="save-video"
                  onClick={() => {
                    onSetMoreOpen(false);
                    onToast('success', qp.downloadingToast);
                    void triggerMediaDownload(
                      primaryVideo.videoUrl!,
                      `${effectiveAuthor.screenName || 'x'}-${effectiveTweetId}.mp4`
                    );
                  }}
                >
                  <Download size={14} />
                  <span>{qp.downloadVideo}</span>
                </button>
              )}

              {primaryUnwound && (
                <button
                  type="button"
                  role="menuitem"
                  className="kxc-qp-more-item"
                  data-kxc-qp-action="open-dest"
                  onClick={() => {
                    onSetMoreOpen(false);
                    onOpenBackground(primaryUnwound.url, false, true);
                  }}
                >
                  <ExternalLink size={14} />
                  <span className="ellipsis">
                    {qp.openDestLink(primaryUnwound.domain)}
                  </span>
                </button>
              )}

              {!isSelf && hasValidUid && (
                <button
                  type="button"
                  role="menuitem"
                  className="kxc-qp-more-item"
                  data-kxc-qp-action="mute-24h"
                  onClick={onMute24h}
                >
                  <VolumeX size={14} />
                  <span>{qp.mute24hLabel}</span>
                </button>
              )}

              {!isSelf && effectivePrimaryDomain && !domainAlreadyBlocked && (
                <button
                  type="button"
                  role="menuitem"
                  className="kxc-qp-more-item danger"
                  data-kxc-qp-action="block-domain"
                  onClick={() => onBlockDomain(effectivePrimaryDomain)}
                >
                  <ShieldAlert size={14} />
                  <span className="ellipsis">
                    {px.actionBlockDomain(effectivePrimaryDomain)}
                  </span>
                </button>
              )}

              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={mediaDirectTheatre}
                data-kxc-qp-theatre-opt="media-direct"
                className="kxc-qp-more-item"
                onClick={() =>
                  onPatchQuickPeek({
                    mediaDirectTheatre: !mediaDirectTheatre,
                  })
                }
              >
                <Columns2 size={14} />
                <span>{qp.prefMediaDirectTheatreTitle}</span>
                {mediaDirectTheatre && (
                  <Check size={14} className="kxc-qp-more-check" />
                )}
              </button>
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={theatreAutoUnmute}
                data-kxc-qp-theatre-opt="auto-unmute"
                className="kxc-qp-more-item"
                onClick={() =>
                  onPatchQuickPeek({
                    theatreAutoUnmute: !theatreAutoUnmute,
                  })
                }
              >
                <Volume2 size={14} />
                <span>{qp.prefTheatreAutoUnmuteTitle}</span>
                {theatreAutoUnmute && (
                  <Check size={14} className="kxc-qp-more-check" />
                )}
              </button>

              <div className="kxc-qp-more-sep" role="separator" />
              <div className="kxc-qp-more-label">
                {qp.prefCloseSchemesTitle}
              </div>
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={closeOnRightClick}
                data-kxc-qp-close-opt="right-click"
                className="kxc-qp-more-item"
                onClick={() =>
                  onPatchQuickPeek({ closeOnRightClick: !closeOnRightClick })
                }
              >
                <span>{qp.closeSchemeRightClick}</span>
                {closeOnRightClick && (
                  <Check size={14} className="kxc-qp-more-check" />
                )}
              </button>
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={closeOnSpace}
                data-kxc-qp-close-opt="space"
                className="kxc-qp-more-item"
                onClick={() =>
                  onPatchQuickPeek({ closeOnSpace: !closeOnSpace })
                }
              >
                <span>{qp.closeSchemeSpace}</span>
                {closeOnSpace && (
                  <Check size={14} className="kxc-qp-more-check" />
                )}
              </button>
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={closeOnMidOrDblClick}
                data-kxc-qp-close-opt="mid-dbl"
                className="kxc-qp-more-item"
                onClick={() =>
                  onPatchQuickPeek({
                    closeOnMidOrDblClick: !closeOnMidOrDblClick,
                  })
                }
              >
                <span>{qp.closeSchemeMidOrDbl}</span>
                {closeOnMidOrDblClick && (
                  <Check size={14} className="kxc-qp-more-check" />
                )}
              </button>
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={closeOnMouseLeave}
                data-kxc-qp-close-opt="mouse-leave"
                className="kxc-qp-more-item"
                onClick={() =>
                  onPatchQuickPeek({ closeOnMouseLeave: !closeOnMouseLeave })
                }
              >
                <span>{qp.closeSchemeMouseLeave}</span>
                {closeOnMouseLeave && (
                  <Check size={14} className="kxc-qp-more-check" />
                )}
              </button>

              <div className="kxc-qp-more-sep" role="separator" />
              <button
                type="button"
                role="menuitem"
                className="kxc-qp-more-item danger"
                data-kxc-qp-action="disable-quick-peek-menu"
                onClick={onDisableQuickPeek}
              >
                <PowerOff size={14} />
                <span>{qp.disableQuickPeekBtn}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

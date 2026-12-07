import type { MouseEvent as ReactMouseEvent } from 'react';
import { BarChart3, ExternalLink, FileCheck2 } from 'lucide-react';
import {
  inspectExternalUrl,
  isSafeTwimgMediaUrl,
  type ExtractedCommunityNote,
  type ExtractedLinkCard,
  type ExtractedPoll,
  type SupportedLocale,
} from '@keepxclean/shared';
import {
  formatCount,
  type usePostXRayUiI18n,
  type useQuickPeekUiI18n,
} from '../../i18n';
import { isSafeHttpUrl } from './utils';

export function QuickPeekCommunityNote({
  note,
  qp,
  compact = false,
  onOpenUrl,
}: {
  note: ExtractedCommunityNote;
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  compact?: boolean;
  onOpenUrl: (url: string, e: ReactMouseEvent<HTMLAnchorElement>) => void;
}) {
  if (!note.text?.trim()) return null;
  const heading = note.shortTitle?.trim() || qp.communityNoteHeading;
  const safeUrls = (note.urls ?? []).filter((u) => isSafeHttpUrl(u.url));

  return (
    <div
      className={`kxc-qp-cn-card${compact ? ' compact' : ''}`}
      data-kxc-qp-community-note="true"
      role="note"
    >
      <div className="kxc-qp-cn-head">
        <FileCheck2 size={14} style={{ flexShrink: 0 }} />
        <span>{heading}</span>
      </div>
      <div className="kxc-qp-cn-body">{note.text}</div>
      {safeUrls.length > 0 && (
        <div className="kxc-qp-cn-links">
          {safeUrls.slice(0, 4).map((u) => (
            <a
              key={u.url}
              href={u.url}
              target="_blank"
              rel="noopener noreferrer"
              className="kxc-qp-cn-link"
              onClick={(e) => onOpenUrl(u.url, e)}
            >
              <ExternalLink size={11} style={{ flexShrink: 0 }} />
              <span className="ellipsis">{u.label || u.url}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

export function QuickPeekPollCard({
  poll,
  locale,
  qp,
  compact = false,
}: {
  poll: ExtractedPoll;
  locale: SupportedLocale;
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  compact?: boolean;
}) {
  if (!poll.choices || poll.choices.length < 2) return null;
  const maxPct = Math.max(...poll.choices.map((c) => c.pct));

  return (
    <div
      className={`kxc-qp-poll-card${compact ? ' compact' : ''}`}
      data-kxc-qp-poll="true"
    >
      <div className="kxc-qp-poll-choices">
        {poll.choices.map((choice, idx) => {
          const isLeader = poll.totalVotes > 0 && choice.pct === maxPct;
          const barWidth = Math.max(0, Math.min(100, choice.pct));
          return (
            <div
              key={`${idx}-${choice.label}`}
              className={`kxc-qp-poll-row${isLeader ? ' leader' : ''}`}
              data-kxc-qp-poll-choice={String(idx)}
            >
              <div
                className="kxc-qp-poll-bar"
                style={{ width: `${barWidth}%` }}
                aria-hidden="true"
              />
              <span className="kxc-qp-poll-label">{choice.label}</span>
              <span className="kxc-qp-poll-pct">
                {Number.isInteger(choice.pct)
                  ? `${choice.pct}%`
                  : `${choice.pct.toFixed(1)}%`}
              </span>
            </div>
          );
        })}
      </div>
      <div className="kxc-qp-poll-foot">
        <BarChart3 size={12.5} style={{ flexShrink: 0 }} />
        <span>
          {qp.pollVotesSummary(
            formatCount(poll.totalVotes, locale),
            poll.isFinal
          )}
        </span>
      </div>
    </div>
  );
}

export function QuickPeekLinkCard({
  card,
  qp,
  px,
  compact = false,
  onOpenUrl,
}: {
  card: ExtractedLinkCard;
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  px: ReturnType<typeof usePostXRayUiI18n>;
  compact?: boolean;
  onOpenUrl: (url: string, e: ReactMouseEvent<HTMLAnchorElement>) => void;
}) {
  if (!card.url || !isSafeHttpUrl(card.url)) return null;
  const safeImageUrl = isSafeTwimgMediaUrl(card.imageUrl)
    ? card.imageUrl
    : undefined;
  const urlInfo = inspectExternalUrl(card.url);

  return (
    <a
      href={card.url}
      target="_blank"
      rel="noopener noreferrer"
      className={`kxc-qp-link-card${compact ? ' compact' : ''}${safeImageUrl && card.cardType === 'summary_large_image' && !compact ? ' large' : ''}`}
      data-kxc-qp-link-card="true"
      title={qp.linkCardOpenHint}
      onClick={(e) => onOpenUrl(card.url, e)}
    >
      {safeImageUrl && (
        <div className="kxc-qp-link-card-thumb">
          <img
            src={safeImageUrl}
            alt={card.imageAlt || card.title}
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        </div>
      )}
      <div className="kxc-qp-link-card-body">
        <div className="kxc-qp-link-card-domain">
          <ExternalLink size={11} style={{ flexShrink: 0 }} />
          <span className="ellipsis">{card.domain}</span>
          {urlInfo?.isAffiliate && urlInfo.affiliateHint && (
            <span className="kxc-unwound-tag affiliate">
              ⚠️ {px.affiliateParamTag(urlInfo.affiliateHint)}
            </span>
          )}
        </div>
        <div className="kxc-qp-link-card-title">{card.title}</div>
        {card.description && (
          <div className="kxc-qp-link-card-desc">{card.description}</div>
        )}
      </div>
    </a>
  );
}

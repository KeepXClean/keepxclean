import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { BookOpen, Maximize2, Minimize2 } from 'lucide-react';
import type {
  ExtractedArticle,
  ExtractedArticleBlock,
  ExtractedArticleSpan,
} from '@keepxclean/shared';
import type { useQuickPeekUiI18n } from '../../i18n';
import type {
  LightboxPhotoSlide,
  QuickPeekLightboxState,
} from '../QuickPeekLightbox';
import { hasNonEmptyTextSelection, isSafeHttpUrl } from './utils';

function renderSpanNode(
  span: ExtractedArticleSpan,
  key: string,
  onOpenUrl: (url: string, event?: ReactMouseEvent<HTMLAnchorElement>) => void
): ReactNode {
  let content: ReactNode = span.text;
  if (span.code) {
    content = <code className="kxc-qp-art-inline-code">{content}</code>;
  } else {
    if (span.strikethrough) content = <s>{content}</s>;
    if (span.italic) content = <em>{content}</em>;
    if (span.bold) content = <strong>{content}</strong>;
  }
  if (span.href && isSafeHttpUrl(span.href)) {
    const safeHref = span.href;
    return (
      <a
        key={key}
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        className="kxc-qp-entity-link"
        onClick={(e) => {
          e.stopPropagation();
          if (hasNonEmptyTextSelection(e.currentTarget)) {
            e.preventDefault();
            return;
          }
          onOpenUrl(safeHref, e);
        }}
      >
        {content}
      </a>
    );
  }
  return <span key={key}>{content}</span>;
}

function renderBlockInline(
  block: ExtractedArticleBlock,
  blockIdx: number,
  onOpenUrl: (url: string, event?: ReactMouseEvent<HTMLAnchorElement>) => void
): ReactNode {
  if (block.spans && block.spans.length > 0) {
    return block.spans.map((sp, spIdx) =>
      renderSpanNode(sp, `b${blockIdx}-s${spIdx}`, onOpenUrl)
    );
  }
  return block.text ?? '';
}

export function QuickPeekArticleView({
  article,
  qp,
  articleWide,
  loadingFull,
  canLoadFull,
  cleanTweetUrl,
  downloadPrefix,
  onToggleWide,
  onLoadFull,
  onOpenUrl,
  onOpenLightbox,
}: {
  article: ExtractedArticle;
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  articleWide: boolean;
  loadingFull: boolean;
  canLoadFull: boolean;
  cleanTweetUrl: string;
  downloadPrefix?: string;
  onToggleWide: () => void;
  onLoadFull?: () => void;
  onOpenUrl: (url: string, event?: ReactMouseEvent<HTMLAnchorElement>) => void;
  onOpenLightbox?: (state: QuickPeekLightboxState) => void;
}) {
  // Collect all clickable article photos (cover + inline media) for Lightbox gallery
  const slides: LightboxPhotoSlide[] = [];
  const coverSlideIdx =
    article.coverImageUrl && isSafeHttpUrl(article.coverImageUrl)
      ? slides.push({
          item: {
            type: 'photo',
            url: article.coverImageUrl,
            origUrl: article.coverOrigUrl || article.coverImageUrl,
            alt: article.coverAlt || article.title,
          },
          seedSrc: article.coverImageUrl,
        }) - 1
      : -1;

  const blockMediaSlideIndex = new Map<number, number>();
  article.blocks.forEach((b, idx) => {
    if (b.kind === 'media' && b.media && isSafeHttpUrl(b.media.url)) {
      const sIdx =
        slides.push({
          item: b.media,
          seedSrc: b.media.url,
          width: b.media.width,
          height: b.media.height,
        }) - 1;
      blockMediaSlideIndex.set(idx, sIdx);
    }
  });

  const openSlide = (index: number) => {
    if (!onOpenLightbox || index < 0 || index >= slides.length) return;
    onOpenLightbox({ slides, index, downloadPrefix });
  };

  // Group consecutive ul / ol blocks into semantic lists
  const renderedBlocks: ReactNode[] = [];
  let i = 0;
  while (i < article.blocks.length) {
    const blk = article.blocks[i]!;
    if (blk.kind === 'ul' || blk.kind === 'ol') {
      const listKind = blk.kind;
      const items: Array<{ blk: ExtractedArticleBlock; idx: number }> = [];
      while (i < article.blocks.length && article.blocks[i]!.kind === listKind) {
        items.push({ blk: article.blocks[i]!, idx: i });
        i += 1;
      }
      const ListTag = listKind === 'ol' ? 'ol' : 'ul';
      renderedBlocks.push(
        <ListTag
          key={`list-${items[0]!.idx}`}
          className={`kxc-qp-art-list ${listKind}`}
        >
          {items.map(({ blk: itemBlk, idx: itemIdx }) => (
            <li key={`li-${itemIdx}`}>
              {renderBlockInline(itemBlk, itemIdx, onOpenUrl)}
            </li>
          ))}
        </ListTag>
      );
      continue;
    }

    const idx = i;
    i += 1;

    if (blk.kind === 'divider') {
      renderedBlocks.push(<hr key={`hr-${idx}`} className="kxc-qp-art-hr" />);
    } else if (blk.kind === 'h1') {
      renderedBlocks.push(
        <h2 key={`h1-${idx}`} className="kxc-qp-art-h1">
          {renderBlockInline(blk, idx, onOpenUrl)}
        </h2>
      );
    } else if (blk.kind === 'h2') {
      renderedBlocks.push(
        <h3 key={`h2-${idx}`} className="kxc-qp-art-h2">
          {renderBlockInline(blk, idx, onOpenUrl)}
        </h3>
      );
    } else if (blk.kind === 'h3') {
      renderedBlocks.push(
        <h4 key={`h3-${idx}`} className="kxc-qp-art-h3">
          {renderBlockInline(blk, idx, onOpenUrl)}
        </h4>
      );
    } else if (blk.kind === 'blockquote') {
      renderedBlocks.push(
        <blockquote key={`bq-${idx}`} className="kxc-qp-art-quote">
          {renderBlockInline(blk, idx, onOpenUrl)}
        </blockquote>
      );
    } else if (blk.kind === 'code') {
      renderedBlocks.push(
        <div key={`code-${idx}`} className="kxc-qp-art-code-wrap">
          {blk.language && (
            <div className="kxc-qp-art-code-lang">{blk.language}</div>
          )}
          <pre className="kxc-qp-art-code">
            <code>{blk.text ?? ''}</code>
          </pre>
        </div>
      );
    } else if (blk.kind === 'media' && blk.media && isSafeHttpUrl(blk.media.url)) {
      const slideIdx = blockMediaSlideIndex.get(idx) ?? -1;
      renderedBlocks.push(
        <figure key={`media-${idx}`} className="kxc-qp-art-figure">
          <button
            type="button"
            className="kxc-qp-art-img-btn"
            data-kxc-qp-article-img="true"
            onClick={(e) => {
              e.stopPropagation();
              openSlide(slideIdx);
            }}
          >
            <img
              src={blk.media.url}
              alt={blk.media.alt || ''}
              loading="lazy"
              className="kxc-qp-art-img"
            />
          </button>
          {blk.media.alt && (
            <figcaption className="kxc-qp-art-caption">{blk.media.alt}</figcaption>
          )}
        </figure>
      );
    } else {
      renderedBlocks.push(
        <p key={`p-${idx}`} className="kxc-qp-art-p">
          {renderBlockInline(blk, idx, onOpenUrl)}
        </p>
      );
    }
  }

  return (
    <article
      className="kxc-qp-article-reader"
      data-kxc-qp-article="true"
      data-rich-blocks={String(article.blocks.length)}
    >
      <div className="kxc-qp-art-toolbar">
        <span className="kxc-qp-article-badge">
          <BookOpen size={11.5} />
          <span>{qp.articleBadge}</span>
        </span>
        {article.blocks.length > 0 && (
          <button
            type="button"
            className="kxc-qp-peek-chip"
            data-kxc-qp-action="article-wide"
            data-active={String(articleWide)}
            onClick={(e) => {
              e.stopPropagation();
              onToggleWide();
            }}
          >
            {articleWide ? <Minimize2 size={11.5} /> : <Maximize2 size={11.5} />}
            <span>{articleWide ? qp.articleWideExit : qp.articleWideToggle}</span>
          </button>
        )}
      </div>

      {article.coverImageUrl && isSafeHttpUrl(article.coverImageUrl) && (
        <button
          type="button"
          className="kxc-qp-art-cover-btn"
          data-kxc-qp-article-cover="true"
          onClick={(e) => {
            e.stopPropagation();
            openSlide(coverSlideIdx);
          }}
        >
          <img
            src={article.coverImageUrl}
            alt={article.coverAlt || article.title}
            className="kxc-qp-art-cover"
          />
        </button>
      )}

      <h1 className="kxc-qp-art-title">{article.title}</h1>

      {renderedBlocks.length > 0 ? (
        <div className="kxc-qp-art-body">{renderedBlocks}</div>
      ) : (
        <div className="kxc-qp-art-preview-wrap">
          {article.previewText && (
            <p className="kxc-qp-art-p muted">{article.previewText}</p>
          )}
          {loadingFull ? (
            <div className="kxc-qp-loading">{qp.articleLoadingFull}</div>
          ) : (
            canLoadFull &&
            onLoadFull && (
              <button
                type="button"
                className="kxc-qp-peek-chip"
                data-kxc-qp-action="load-article"
                onClick={(e) => {
                  e.stopPropagation();
                  onLoadFull();
                }}
              >
                <BookOpen size={12} />
                <span>{qp.articleReadFullBtn}</span>
              </button>
            )
          )}
        </div>
      )}

      {article.truncated && (
        <div className="kxc-qp-art-truncated">
          <span>{qp.articleTruncatedNotice}</span>{' '}
          <a
            href={cleanTweetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="kxc-qp-entity-link"
            onClick={(e) => {
              e.stopPropagation();
              onOpenUrl(cleanTweetUrl, e);
            }}
          >
            {qp.viewAllOnX}
          </a>
        </div>
      )}
    </article>
  );
}

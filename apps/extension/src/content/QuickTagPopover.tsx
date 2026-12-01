import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Trash2, X } from 'lucide-react';
import {
  ACCOUNT_NOTE_COLORS,
  ACCOUNT_NOTE_PRESETS,
  getAccountNotePresetLabels,
  getBlockReasonLabels,
  MAX_ACCOUNT_NOTE_LABEL_LENGTH,
  MAX_ACCOUNT_NOTE_MEMO_LENGTH,
  MAX_ACCOUNT_NOTE_SNIPPET_LENGTH,
  OBJECTIVE_BLOCK_REASON_TAGS,
  type AccountNoteColor,
  type AccountNoteEntry,
  type AccountNotePresetId,
  type ExtractedAuthor,
  type ExtractedTweet,
  type FilterConfig,
  type ImpersonatedTargetInfo,
  type ObjectiveBlockReasonTag,
} from '@keepxclean/shared';
import { useI18n, useXRayUiI18n } from '../i18n';
import { command, openOptions } from '../services/client';
import type { ResolvedAccount } from '../services/model';
import { UID, validateAccountNote } from '../services/validation';
import { mutate, useApp } from '../state/store';
import { Banner, Button } from '../ui/components';

export interface QuickTagRequest {
  author: ExtractedAuthor;
  tweet?: ExtractedTweet;
  suggestedImpersonated?: ImpersonatedTargetInfo;
  anchorRect?: { top: number; left: number; bottom: number; right: number };
}

export function resolveEffectiveAccountNote(
  config: FilterConfig | undefined,
  uid: string | undefined
): { note: AccountNoteEntry; fromPack?: string } | undefined {
  if (!config || !uid || !UID.test(uid)) return undefined;
  if (
    config.accountNotes &&
    Object.prototype.hasOwnProperty.call(config.accountNotes, uid)
  ) {
    return { note: config.accountNotes[uid]! };
  }
  for (const pack of config.installedPacks ?? []) {
    if (!pack.enabled || !pack.accountTags?.length) continue;
    const disabled = new Set(pack.disabledItemIds ?? []);
    const found = pack.accountTags.find(
      (t) => t.uid === uid && !disabled.has(t.uid)
    );
    if (found) {
      return { note: found, fromPack: pack.name };
    }
  }
  return undefined;
}

export function QuickTagPopover({
  request,
  onClose,
  onToast,
}: {
  request: QuickTagRequest;
  onClose: () => void;
  onToast: (kind: 'success' | 'error', text: string) => void;
}) {
  const { data } = useApp();
  const { m, locale } = useI18n();
  const xr = useXRayUiI18n();
  const cardRef = useRef<HTMLDivElement>(null);

  const config = data?.config;
  const { author, tweet, suggestedImpersonated, anchorRect } = request;
  const existingPersonal =
    config?.accountNotes &&
    Object.prototype.hasOwnProperty.call(config.accountNotes, author.restId)
      ? config.accountNotes[author.restId]
      : undefined;

  const presetLabels = getAccountNotePresetLabels(locale);
  const reasonLabels = getBlockReasonLabels(locale);

  const [presetId, setPresetId] = useState<AccountNotePresetId>(
    existingPersonal?.presetId ?? 'gem'
  );
  const [label, setLabel] = useState<string>(
    existingPersonal?.label ?? presetLabels.gem
  );
  const [color, setColor] = useState<AccountNoteColor>(
    existingPersonal?.color ?? 'emerald'
  );
  const [memo, setMemo] = useState<string>(existingPersonal?.memo ?? '');
  const [bindEvidence, setBindEvidence] = useState<boolean>(
    Boolean(existingPersonal?.evidence || tweet?.tweetId)
  );
  const [savingNote, setSavingNote] = useState(false);

  const [verdictTag, setVerdictTag] = useState<ObjectiveBlockReasonTag>(
    suggestedImpersonated ? 'impersonation' : 'spam'
  );
  const [impersonatedQuery, setImpersonatedQuery] = useState<string>(
    suggestedImpersonated?.screenName
      ? `@${suggestedImpersonated.screenName}`
      : ''
  );
  const [submittingVerdict, setSubmittingVerdict] = useState(false);
  const [error, setError] = useState('');

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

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
    const width = 344;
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
    const preferBelow = anchorRect.bottom + 8 + 420 <= vh;
    const top = preferBelow
      ? Math.max(12, anchorRect.bottom + 6)
      : Math.max(12, Math.min(anchorRect.top - 410, vh - 430));
    return {
      top: `${top}px`,
      left: `${left}px`,
      width: `min(${width}px, calc(100vw - 24px))`,
    } as const;
  })();

  function selectPreset(id: AccountNotePresetId, defaultColor: AccountNoteColor) {
    setPresetId(id);
    setLabel(presetLabels[id].slice(0, MAX_ACCOUNT_NOTE_LABEL_LENGTH));
    setColor(defaultColor);
  }

  async function handleSaveNote() {
    const trimmedLabel = label.trim();
    if (!trimmedLabel) return;
    setSavingNote(true);
    setError('');
    try {
      const evidence =
        bindEvidence && tweet?.tweetId && /^\d{1,30}$/.test(tweet.tweetId)
          ? {
              tweetId: tweet.tweetId,
              authorScreenName: tweet.author.screenName || author.screenName,
              snippet: (tweet.text || '').slice(0, MAX_ACCOUNT_NOTE_SNIPPET_LENGTH),
              capturedAt: Date.now(),
            }
          : bindEvidence && existingPersonal?.evidence
            ? existingPersonal.evidence
            : undefined;

      const entry = validateAccountNote({
        uid: author.restId,
        screenName: author.screenName,
        ...(author.name ? { name: author.name } : {}),
        ...(author.avatarUrl ? { avatarUrl: author.avatarUrl } : {}),
        presetId,
        label: trimmedLabel,
        color,
        ...(memo.trim() ? { memo: memo.trim() } : {}),
        ...(evidence ? { evidence } : {}),
        updatedAt: Date.now(),
      });
      await mutate({ type: 'note.save', note: entry });
      onToast('success', xr.noteSavedToast(author.screenName || author.restId));
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSavingNote(false);
    }
  }

  async function handleRemoveNote() {
    setSavingNote(true);
    setError('');
    try {
      await mutate({ type: 'note.delete', uid: author.restId });
      onToast(
        'success',
        xr.noteRemovedToast(author.screenName || author.restId)
      );
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSavingNote(false);
    }
  }

  async function handleSubmitVerdict() {
    setSubmittingVerdict(true);
    setError('');
    try {
      let impUid: string | undefined;
      let impScreenName: string | undefined;
      let impFollowers: number | undefined;

      if (verdictTag === 'impersonation' && impersonatedQuery.trim()) {
        const q = impersonatedQuery.trim();
        if (
          suggestedImpersonated &&
          (`@${suggestedImpersonated.screenName}`.toLowerCase() ===
            q.toLowerCase() ||
            suggestedImpersonated.screenName.toLowerCase() === q.toLowerCase() ||
            suggestedImpersonated.uid === q)
        ) {
          impUid = suggestedImpersonated.uid;
          impScreenName = suggestedImpersonated.screenName;
          impFollowers = suggestedImpersonated.followersCount;
        } else {
          const resolved = await command<ResolvedAccount>({
            type: 'account.resolve',
            query: q,
          });
          impUid = resolved.uid;
          impScreenName = resolved.screenName || undefined;
        }
      }

      await mutate({
        type: 'verdict.submit',
        targetUid: author.restId,
        targetScreenName: author.screenName,
        targetName: author.name,
        targetFollowers: author.followersCount,
        tag: verdictTag,
        ...(impUid
          ? {
              impersonatedUid: impUid,
              impersonatedScreenName: impScreenName,
              impersonatedFollowers: impFollowers,
            }
          : {}),
      });
      onToast('success', xr.verdictSubmittedToast);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmittingVerdict(false);
    }
  }

  return (
    <div
      className="kxc-popover-backdrop"
      data-kxc-quick-tag-backdrop="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-label={xr.popoverTitle(author.screenName || author.restId)}
        className="kxc-quick-tag-popover"
        data-kxc-quick-tag-popover="true"
        style={popoverStyle}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') e.stopPropagation();
        }}
        onKeyUp={(e) => e.stopPropagation()}
        onKeyPress={(e) => e.stopPropagation()}
      >
        <div className="kxc-popover-head">
          <div className="ellipsis">
            <strong>
              {xr.popoverTitle(author.screenName || author.restId)}
            </strong>
            {author.name && (
              <span className="small muted" style={{ marginLeft: 6 }}>
                {author.name}
              </span>
            )}
          </div>
          <button
            type="button"
            className="kxc-popover-close"
            aria-label={m.common.close}
            onClick={onClose}
          >
            <X size={14} />
          </button>
        </div>

        <div className="kxc-popover-section">
          <div className="kxc-popover-section-title">
            {xr.privateSectionTitle}
          </div>
          <p className="kxc-popover-hint">{xr.privateSectionHint}</p>

          <div className="kxc-preset-chips">
            {ACCOUNT_NOTE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="kxc-preset-chip"
                data-kxc-note-preset={preset.id}
                aria-pressed={presetId === preset.id}
                onClick={() => selectPreset(preset.id, preset.color)}
              >
                {presetLabels[preset.id]}
              </button>
            ))}
          </div>

          <div className="row" style={{ gap: 8, marginTop: 8 }}>
            <input
              className="input"
              style={{ minHeight: 30, padding: '4px 9px', fontSize: 12.5 }}
              data-kxc-note-label-input="true"
              maxLength={MAX_ACCOUNT_NOTE_LABEL_LENGTH}
              placeholder={xr.customLabelPlaceholder}
              value={label}
              onChange={(e) => {
                setLabel(e.target.value);
                setPresetId('custom');
              }}
            />
            <div className="kxc-color-dots" role="group">
              {ACCOUNT_NOTE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="kxc-color-dot"
                  data-color={c}
                  aria-label={c}
                  aria-pressed={color === c}
                  onClick={() => setColor(c)}
                />
              ))}
            </div>
          </div>

          <input
            className="input"
            style={{
              minHeight: 30,
              padding: '4px 9px',
              fontSize: 12,
              marginTop: 7,
            }}
            data-kxc-note-memo-input="true"
            maxLength={MAX_ACCOUNT_NOTE_MEMO_LENGTH}
            placeholder={xr.memoPlaceholder}
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
          />

          {(tweet?.tweetId || existingPersonal?.evidence) && (
            <label
              className="check-label"
              style={{ fontSize: 11.5, marginTop: 7 }}
            >
              <input
                type="checkbox"
                checked={bindEvidence}
                onChange={(e) => setBindEvidence(e.target.checked)}
              />
              <span className="ellipsis">{xr.bindTweetToggle}</span>
            </label>
          )}

          <div className="row between" style={{ marginTop: 9, gap: 8 }}>
            {existingPersonal ? (
              <Button
                variant="ghost sm"
                disabled={savingNote}
                data-kxc-note-remove="true"
                onClick={() => void handleRemoveNote()}
              >
                <Trash2 size={12} />
                {xr.removeNoteBtn}
              </Button>
            ) : (
              <span />
            )}
            <Button
              variant="primary sm"
              loading={savingNote}
              disabled={!label.trim()}
              data-kxc-note-save="true"
              onClick={() => void handleSaveNote()}
            >
              {xr.saveNoteBtn}
            </Button>
          </div>
        </div>

        <div className="kxc-popover-divider" />

        <div className="kxc-popover-section">
          <div className="kxc-popover-section-title">
            {xr.crowdSectionTitle}
          </div>
          {!config?.enableCrowdReport ? (
            <div
              className="row between wrap"
              style={{ gap: 6, marginTop: 4 }}
            >
              <span className="kxc-popover-hint" style={{ flex: 1 }}>
                {xr.crowdSectionDisabledHint}
              </span>
              <Button
                variant="ghost sm"
                onClick={() => {
                  onClose();
                  void openOptions('preferences');
                }}
              >
                {m.nav.preferences}
                <ExternalLink size={11} />
              </Button>
            </div>
          ) : (
            <>
              <div className="reason-options" style={{ marginTop: 6 }}>
                {OBJECTIVE_BLOCK_REASON_TAGS.map((tagKey) => (
                  <button
                    key={tagKey}
                    type="button"
                    data-kxc-verdict-chip={tagKey}
                    aria-pressed={verdictTag === tagKey}
                    onClick={() => setVerdictTag(tagKey)}
                  >
                    {reasonLabels[tagKey]}
                  </button>
                ))}
              </div>
              {verdictTag === 'impersonation' && (
                <div style={{ marginTop: 7 }}>
                  <span
                    className="small muted"
                    style={{ display: 'block', fontSize: 11, marginBottom: 3 }}
                  >
                    {xr.impersonatedInputLabel}
                  </span>
                  <input
                    className="input"
                    style={{ minHeight: 28, padding: '3px 8px', fontSize: 12 }}
                    data-kxc-impersonated-input="true"
                    placeholder={xr.impersonatedInputPlaceholder}
                    value={impersonatedQuery}
                    onChange={(e) => setImpersonatedQuery(e.target.value)}
                  />
                </div>
              )}
              <div
                className="row"
                style={{ justifyContent: 'flex-end', marginTop: 8 }}
              >
                <Button
                  variant="sm"
                  loading={submittingVerdict}
                  data-kxc-verdict-submit="true"
                  onClick={() => void handleSubmitVerdict()}
                >
                  {xr.submitVerdictBtn}
                </Button>
              </div>
            </>
          )}
        </div>

        {error && (
          <div style={{ marginTop: 8 }}>
            <Banner kind="error">{error}</Banner>
          </div>
        )}
      </div>
    </div>
  );
}

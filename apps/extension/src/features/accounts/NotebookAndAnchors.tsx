import { useState } from 'react';
import {
  ArrowUpRight,
  Download,
  Edit3,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  ACCOUNT_NOTE_COLORS,
  ACCOUNT_NOTE_PRESETS,
  BUILTIN_PROTECTED_ANCHORS,
  getAccountNotePresetLabels,
  MAX_ACCOUNT_NOTE_LABEL_LENGTH,
  MAX_ACCOUNT_NOTE_MEMO_LENGTH,
  RULE_PACK_FORMAT,
  serializeRulePack,
  type AccountNoteColor,
  type AccountNoteEntry,
  type AccountNotePresetId,
  type ProtectedAnchor,
  type RulePackPayload,
} from '@keepxclean/shared';
import {
  formatCount,
  formatDateTime,
  useI18n,
  useXRayUiI18n,
} from '../../i18n';
import { command } from '../../services/client';
import { computeAvatarDhash } from '../../services/avatar-dhash';
import type { ResolvedAccount } from '../../services/model';
import { validateAccountNote } from '../../services/validation';
import { mutate, useApp } from '../../state/store';
import {
  Banner,
  Button,
  Empty,
  Field,
  Modal,
  Panel,
  Pill,
  SearchBox,
  usePagination,
} from '../../ui/components';

function downloadPackFile(text: string, filename: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: 'application/json' })
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function accountUrl(uid: string, screenName?: string) {
  return screenName
    ? `https://x.com/${encodeURIComponent(screenName)}`
    : `https://x.com/i/user/${encodeURIComponent(uid)}`;
}

export function NoteEditorModal({
  initial,
  onClose,
  onSaved,
}: {
  initial?: AccountNoteEntry;
  onClose: () => void;
  onSaved: (note: AccountNoteEntry) => void;
}) {
  const { m, locale } = useI18n();
  const xr = useXRayUiI18n();
  const presetLabels = getAccountNotePresetLabels(locale);

  const [query, setQuery] = useState(
    initial ? (initial.screenName ? `@${initial.screenName}` : initial.uid) : ''
  );
  const [presetId, setPresetId] = useState<AccountNotePresetId>(
    initial?.presetId ?? 'gem'
  );
  const [label, setLabel] = useState(initial?.label ?? presetLabels.gem);
  const [color, setColor] = useState<AccountNoteColor>(
    initial?.color ?? 'emerald'
  );
  const [memo, setMemo] = useState(initial?.memo ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setError('');
    setPending(true);
    try {
      const resolved: ResolvedAccount = initial
        ? {
            uid: initial.uid,
            screenName: initial.screenName,
            name: initial.name,
            avatarUrl: initial.avatarUrl,
          }
        : await command<ResolvedAccount>({
            type: 'account.resolve',
            query,
          });
      const entry = validateAccountNote({
        uid: resolved.uid,
        screenName: resolved.screenName,
        ...(resolved.name ? { name: resolved.name } : {}),
        ...(resolved.avatarUrl ? { avatarUrl: resolved.avatarUrl } : {}),
        presetId,
        label: label.trim(),
        color,
        ...(memo.trim() ? { memo: memo.trim() } : {}),
        ...(initial?.evidence ? { evidence: initial.evidence } : {}),
        updatedAt: Date.now(),
      });
      await mutate({ type: 'note.save', note: entry });
      onSaved(entry);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      title={xr.privateSectionTitle}
      description={xr.privateSectionHint}
      onClose={() => {
        if (!pending) onClose();
      }}
      footer={
        <>
          <Button disabled={pending} onClick={onClose}>
            {m.common.cancel}
          </Button>
          <Button
            variant="primary"
            loading={pending}
            disabled={(!initial && !query.trim()) || !label.trim()}
            data-kxc-note-modal-save="true"
            onClick={() => void save()}
          >
            {xr.saveNoteBtn}
          </Button>
        </>
      }
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {initial ? (
          <div className="row" style={{ gap: 8 }}>
            <Pill>
              @{initial.screenName || initial.uid} · UID {initial.uid}
            </Pill>
          </div>
        ) : (
          <Field
            label={m.accounts.editor.queryLabel}
            help={m.accounts.editor.queryHelp}
          >
            <input
              autoFocus
              className="input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={m.accounts.editor.queryPlaceholder}
            />
          </Field>
        )}

        <div>
          <div className="kxc-preset-chips">
            {ACCOUNT_NOTE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className="kxc-preset-chip"
                aria-pressed={presetId === p.id}
                onClick={() => {
                  setPresetId(p.id);
                  setLabel(
                    presetLabels[p.id].slice(0, MAX_ACCOUNT_NOTE_LABEL_LENGTH)
                  );
                  setColor(p.color);
                }}
              >
                {presetLabels[p.id]}
              </button>
            ))}
          </div>
        </div>

        <div className="row" style={{ gap: 10 }}>
          <div className="grow">
            <input
              className="input"
              maxLength={MAX_ACCOUNT_NOTE_LABEL_LENGTH}
              value={label}
              placeholder={xr.customLabelPlaceholder}
              onChange={(e) => {
                setLabel(e.target.value);
                setPresetId('custom');
              }}
            />
          </div>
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

        <Field label={m.accounts.editor.noteLabel}>
          <input
            className="input"
            maxLength={MAX_ACCOUNT_NOTE_MEMO_LENGTH}
            value={memo}
            placeholder={xr.memoPlaceholder}
            onChange={(e) => setMemo(e.target.value)}
          />
        </Field>

        {error && <Banner kind="error">{error}</Banner>}
      </form>
    </Modal>
  );
}

export function ExportNotesPackModal({
  notes,
  onExported,
  onClose,
}: {
  notes: AccountNoteEntry[];
  onExported: (packName: string) => void;
  onClose: () => void;
}) {
  const { m } = useI18n();
  const xr = useXRayUiI18n();
  const [name, setName] = useState('Cyber Notebook Tags');
  const [includeMemo, setIncludeMemo] = useState(false);
  const [error, setError] = useState('');

  function handleExport() {
    setError('');
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(m.keywords.packs.exportModal.nameRequiredError);
      return;
    }
    const sanitizedTags: AccountNoteEntry[] = notes.map((n) => {
      const copy: AccountNoteEntry = {
        uid: n.uid,
        screenName: n.screenName,
        ...(n.name ? { name: n.name } : {}),
        ...(n.avatarUrl ? { avatarUrl: n.avatarUrl } : {}),
        presetId: n.presetId,
        label: n.label,
        color: n.color,
        ...(includeMemo && n.memo ? { memo: n.memo } : {}),
        updatedAt: n.updatedAt,
      };
      return copy;
    });
    const slug =
      trimmedName
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^[^a-z0-9]+/, '')
        .replace(/-+$/, '')
        .slice(0, 60) || `notes-${Date.now().toString(36)}`;
    const payload: RulePackPayload = {
      format: RULE_PACK_FORMAT,
      id: slug,
      name: trimmedName,
      description: `${trimmedName} (${sanitizedTags.length})`,
      version: '1.0.0',
      updatedAt: new Date().toISOString().slice(0, 10),
      accountTags: sanitizedTags,
    };
    try {
      const json = serializeRulePack(payload);
      downloadPackFile(json, `${slug}.kxc-pack.json`);
      onExported(trimmedName);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Modal
      title={xr.exportNotesPackBtn}
      description={xr.bannerNotes}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>{m.common.cancel}</Button>
          <Button
            variant="primary"
            disabled={notes.length === 0}
            data-kxc-export-notes-confirm="true"
            onClick={handleExport}
          >
            <Download size={14} />
            {m.keywords.packs.exportModal.downloadBtn}
          </Button>
        </>
      }
    >
      <div className="stack">
        <Field label={m.keywords.packs.exportModal.nameLabel}>
          <input
            autoFocus
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <label className="check-label">
          <input
            type="checkbox"
            data-kxc-export-include-memo="true"
            checked={includeMemo}
            onChange={(e) => setIncludeMemo(e.target.checked)}
          />
          <span>{xr.includeMemoCheckbox}</span>
        </label>
        <Banner>{xr.privateSectionHint}</Banner>
        {error && <Banner kind="error">{error}</Banner>}
      </div>
    </Modal>
  );
}

export function AnchorEditorModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (handle: string) => void;
}) {
  const { m } = useI18n();
  const xr = useXRayUiI18n();
  const [query, setQuery] = useState('');
  const [followers, setFollowers] = useState('50000');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setError('');
    setPending(true);
    try {
      const resolved = await command<ResolvedAccount>({
        type: 'account.resolve',
        query,
      });
      if (!resolved.screenName) {
        throw new Error(m.errors.invalidHandleFormat);
      }
      const flNum = Math.max(0, Math.floor(Number(followers) || 0));
      const dhash = resolved.avatarUrl
        ? await computeAvatarDhash(resolved.avatarUrl)
        : null;
      await mutate({
        type: 'anchor.save',
        anchor: {
          uid: resolved.uid,
          screenName: resolved.screenName,
          name: resolved.name || resolved.screenName,
          followersCount: flNum,
          ...(resolved.avatarUrl ? { avatarUrl: resolved.avatarUrl } : {}),
          ...(dhash ? { avatarDhash: dhash } : {}),
          pinned: true,
          updatedAt: Date.now(),
        },
      });
      onSaved(resolved.screenName);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      title={xr.pinAnchorBtn}
      description={xr.bannerAnchors}
      onClose={() => {
        if (!pending) onClose();
      }}
      footer={
        <>
          <Button disabled={pending} onClick={onClose}>
            {m.common.cancel}
          </Button>
          <Button
            variant="primary"
            loading={pending}
            disabled={!query.trim()}
            data-kxc-anchor-save="true"
            onClick={() => void save()}
          >
            {m.common.confirm}
          </Button>
        </>
      }
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field
          label={m.accounts.editor.queryLabel}
          help={m.accounts.editor.queryHelp}
        >
          <input
            autoFocus
            className="input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={m.accounts.editor.queryPlaceholder}
          />
        </Field>
        <Field label={m.rules.sandbox.followersLabel}>
          <input
            className="input"
            type="number"
            min={0}
            value={followers}
            onChange={(e) => setFollowers(e.target.value)}
          />
        </Field>
        {error && <Banner kind="error">{error}</Banner>}
      </form>
    </Modal>
  );
}

export function NotebookPanel({
  query,
  onQueryChange,
  onEditNote,
}: {
  query: string;
  onQueryChange: (q: string) => void;
  onEditNote: (note: AccountNoteEntry) => void;
}) {
  const { data } = useApp();
  const { m, locale } = useI18n();
  const xr = useXRayUiI18n();
  const [colorFilter, setColorFilter] = useState<AccountNoteColor | 'all'>(
    'all'
  );

  const notes = Object.values(data?.config.accountNotes ?? {}).sort(
    (a, b) => b.updatedAt - a.updatedAt
  );
  const filtered = notes.filter((n) => {
    if (colorFilter !== 'all' && n.color !== colorFilter) return false;
    return `${n.uid} ${n.screenName} ${n.name ?? ''} ${n.label} ${n.memo ?? ''}`
      .toLowerCase()
      .includes(query.toLowerCase());
  });
  const page = usePagination(filtered, `notes:${colorFilter}:${query}`);

  return (
    <>
      <Banner>{xr.bannerNotes}</Banner>
      <div className="row between wrap">
        <div className="row wrap" style={{ gap: 10 }}>
          <SearchBox
            value={query}
            onChange={onQueryChange}
            placeholder={m.accounts.searchPlaceholder}
          />
          <div className="kxc-color-dots" role="group">
            <button
              type="button"
              className="kxc-preset-chip"
              aria-pressed={colorFilter === 'all'}
              onClick={() => setColorFilter('all')}
            >
              {m.keywords.categories.all}
            </button>
            {ACCOUNT_NOTE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className="kxc-color-dot"
                data-color={c}
                aria-label={c}
                aria-pressed={colorFilter === c}
                onClick={() =>
                  setColorFilter((prev) => (prev === c ? 'all' : c))
                }
              />
            ))}
          </div>
        </div>
        <span className="small muted">
          {m.accounts.accountCount(formatCount(filtered.length, locale))}
        </span>
      </div>
      <Panel className="table-panel">
        {filtered.length ? (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{m.accounts.colAccount}</th>
                    <th>{m.accounts.colAddedAt}</th>
                    <th>{m.accounts.colCategoryNote}</th>
                    <th style={{ textAlign: 'right' }}>
                      {m.accounts.colActions}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((note) => (
                    <tr key={note.uid} data-kxc-note-row={note.uid}>
                      <td>
                        <div className="cell-main">
                          <a
                            className="account-link"
                            href={accountUrl(note.uid, note.screenName)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <span className="ellipsis">
                              {note.name ||
                                (note.screenName
                                  ? `@${note.screenName}`
                                  : `UID ${note.uid}`)}
                            </span>
                            <ArrowUpRight size={13} />
                          </a>
                          <p className="small muted mono">
                            {note.screenName
                              ? `@${note.screenName} · ${note.uid}`
                              : `UID ${note.uid}`}
                          </p>
                        </div>
                      </td>
                      <td className="small muted">
                        {formatDateTime(
                          note.updatedAt,
                          locale,
                          m.common.neverSynced
                        )}
                      </td>
                      <td>
                        <div className="stack-sm" style={{ gap: 4 }}>
                          <div className="row wrap" style={{ gap: 6 }}>
                            <span
                              className="kxc-note-pill"
                              data-kxc-note-pill={note.color}
                            >
                              {note.label}
                            </span>
                            {note.evidence?.tweetId && (
                              <a
                                href={`https://x.com/i/status/${encodeURIComponent(note.evidence.tweetId)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="small"
                              >
                                {xr.evidenceLink} <ArrowUpRight size={11} />
                              </a>
                            )}
                          </div>
                          {note.memo && (
                            <span className="small muted break">
                              {note.memo}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="table-actions">
                          <Button
                            variant="ghost icon sm"
                            aria-label="Edit"
                            onClick={() => onEditNote(note)}
                          >
                            <Edit3 size={14} />
                          </Button>
                          <Button
                            variant="ghost icon sm"
                            aria-label={m.accounts.removeAria(note.uid)}
                            onClick={() =>
                              void mutate({
                                type: 'note.delete',
                                uid: note.uid,
                              })
                            }
                          >
                            <Trash2 size={15} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {page.control}
          </>
        ) : (
          <Empty title={xr.emptyNotesTitle} description={xr.emptyNotesDesc} />
        )}
      </Panel>
    </>
  );
}

export function ProtectedAnchorsPanel({
  query,
  onQueryChange,
}: {
  query: string;
  onQueryChange: (q: string) => void;
}) {
  const { data } = useApp();
  const { m, locale } = useI18n();
  const xr = useXRayUiI18n();

  const dynamicMap = data?.protectedAnchors ?? {};
  const mergedMap = new Map<
    string,
    ProtectedAnchor & { isBuiltin?: boolean; isDynamic?: boolean }
  >();
  for (const b of BUILTIN_PROTECTED_ANCHORS) {
    mergedMap.set(b.uid, { ...b, isBuiltin: true });
  }
  for (const [uid, dyn] of Object.entries(dynamicMap)) {
    const prev = mergedMap.get(uid);
    mergedMap.set(uid, {
      ...prev,
      ...dyn,
      isBuiltin: Boolean(prev?.isBuiltin),
      isDynamic: true,
    });
  }

  const allAnchors = [...mergedMap.values()].sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) {
      return Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    }
    return b.followersCount - a.followersCount;
  });

  const filtered = allAnchors.filter((a) =>
    `${a.uid} ${a.screenName} ${a.name}`
      .toLowerCase()
      .includes(query.toLowerCase())
  );
  const page = usePagination(filtered, `anchors:${query}`);

  return (
    <>
      <Banner>{xr.bannerAnchors}</Banner>
      <div className="row between wrap">
        <SearchBox
          value={query}
          onChange={onQueryChange}
          placeholder={m.accounts.searchPlaceholder}
        />
        <span className="small muted">
          {m.accounts.accountCount(formatCount(filtered.length, locale))}
        </span>
      </div>
      <Panel className="table-panel">
        {filtered.length ? (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{m.accounts.colAccount}</th>
                    <th>{m.rules.sandbox.followersLabel}</th>
                    <th>{m.accounts.colCategoryNote}</th>
                    <th style={{ textAlign: 'right' }}>
                      {m.accounts.colActions}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((anchor) => (
                    <tr key={anchor.uid} data-kxc-anchor-row={anchor.uid}>
                      <td>
                        <div className="row" style={{ gap: 8 }}>
                          <ShieldCheck
                            size={16}
                            style={{ color: 'var(--green)' }}
                          />
                          <div className="cell-main">
                            <a
                              className="account-link"
                              href={accountUrl(anchor.uid, anchor.screenName)}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <span className="ellipsis">
                                {anchor.name || `@${anchor.screenName}`}
                              </span>
                              <ArrowUpRight size={13} />
                            </a>
                            <p className="small muted mono">
                              @{anchor.screenName} · {anchor.uid}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td>
                        <strong>
                          {formatCount(anchor.followersCount, locale)}
                        </strong>
                      </td>
                      <td>
                        <div className="row wrap" style={{ gap: 6 }}>
                          {anchor.pinned && <Pill>{xr.anchorPinnedPill}</Pill>}
                          {anchor.isBuiltin && (
                            <Pill kind="neutral">{xr.anchorBuiltinPill}</Pill>
                          )}
                          {!anchor.pinned && !anchor.isBuiltin && (
                            <Pill kind="neutral">{xr.anchorAutoPill}</Pill>
                          )}
                          {anchor.avatarDhash && (
                            <Pill>{xr.anchorDhashPill}</Pill>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="table-actions">
                          {anchor.isDynamic && !anchor.isBuiltin && (
                            <Button
                              variant="ghost icon sm"
                              aria-label={m.accounts.removeAria(anchor.uid)}
                              onClick={() =>
                                void mutate({
                                  type: 'anchor.delete',
                                  uid: anchor.uid,
                                })
                              }
                            >
                              <Trash2 size={15} />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {page.control}
          </>
        ) : (
          <Empty
            title={xr.emptyAnchorsTitle}
            description={xr.emptyAnchorsDesc}
          />
        )}
      </Panel>
    </>
  );
}

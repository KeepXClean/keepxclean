import { Keyboard, X } from 'lucide-react';
import type { useQuickPeekUiI18n } from '../../i18n';

export function QuickPeekShortcutHelp({
  qp,
  onClose,
}: {
  qp: ReturnType<typeof useQuickPeekUiI18n>;
  onClose: () => void;
}) {
  const groups: Array<{
    title: string;
    rows: Array<{ keys: string[]; desc: string }>;
  }> = [
    {
      title: qp.shortcutGroupNav,
      rows: [
        { keys: ['J', 'K'], desc: qp.shortcutStepNextPrev },
        { keys: ['Alt', '←'], desc: qp.shortcutBackHistory },
        { keys: ['Esc'], desc: qp.shortcutCloseWindow },
        { keys: ['?'], desc: qp.shortcutShowHelp },
      ],
    },
    {
      title: qp.shortcutGroupActions,
      rows: [
        { keys: ['L'], desc: qp.shortcutLike },
        { keys: ['B'], desc: qp.shortcutBookmark },
        { keys: ['T'], desc: qp.shortcutRetweet },
        { keys: ['R'], desc: qp.shortcutReply },
        { keys: ['C'], desc: qp.shortcutCopyMarkdown },
        { keys: ['S'], desc: qp.shortcutPinSignal },
      ],
    },
    {
      title: qp.shortcutGroupMedia,
      rows: [
        { keys: ['W'], desc: qp.shortcutWideMode },
        { keys: ['M'], desc: qp.shortcutMuteVideo },
        { keys: ['F'], desc: qp.shortcutFullscreenVideo },
        { keys: ['Shift', '←/→'], desc: qp.shortcutSeekVideo },
      ],
    },
  ];

  return (
    <div
      className="kxc-qp-shortcut-backdrop"
      data-kxc-qp-shortcut-help="true"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        className="kxc-qp-shortcut-card"
        role="dialog"
        aria-modal="true"
        aria-label={qp.shortcutsHelpTitle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="kxc-qp-shortcut-head">
          <div className="kxc-qp-shortcut-title">
            <Keyboard size={15} />
            <span>{qp.shortcutsHelpTitle}</span>
          </div>
          <button
            type="button"
            className="kxc-qp-icon-btn"
            aria-label={qp.closeWindow}
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>
        <p className="kxc-qp-shortcut-desc">{qp.shortcutsHelpDesc}</p>
        <div className="kxc-qp-shortcut-grid">
          {groups.map((group) => (
            <div key={group.title} className="kxc-qp-shortcut-group">
              <div className="kxc-qp-shortcut-group-title">{group.title}</div>
              {group.rows.map((row) => (
                <div key={row.desc} className="kxc-qp-shortcut-row">
                  <span className="kxc-qp-shortcut-keys">
                    {row.keys.map((k) => (
                      <kbd key={k}>{k}</kbd>
                    ))}
                  </span>
                  <span className="kxc-qp-shortcut-label">{row.desc}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

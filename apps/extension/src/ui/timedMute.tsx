import {
  TIMED_MUTE_DURATIONS_MS,
  type TimedMutePreset,
} from '@keepxclean/shared';
import { formatDateTime, useI18n, type ExtensionMessages } from '../i18n';
import { Pill, Segmented } from './components';

export const TIMED_MUTE_PRESETS: readonly TimedMutePreset[] = [
  'permanent',
  '24h',
  '7d',
  '30d',
];

export function computeExpiresAt(
  preset: TimedMutePreset,
  nowMs = Date.now()
): number | undefined {
  if (preset === 'permanent') return undefined;
  return nowMs + TIMED_MUTE_DURATIONS_MS[preset];
}

export function inferTimedMutePreset(
  expiresAt?: number,
  nowMs = Date.now()
): TimedMutePreset {
  if (!expiresAt || !Number.isFinite(expiresAt)) return 'permanent';
  const remaining = expiresAt - nowMs;
  if (remaining <= 36 * 3_600_000) return '24h';
  if (remaining <= 14 * 86_400_000) return '7d';
  return '30d';
}

export function formatExpiryRemaining(
  expiresAt: number,
  common: ExtensionMessages['common'],
  nowMs = Date.now()
): { expired: boolean; text: string } {
  const diff = expiresAt - nowMs;
  if (diff <= 0) {
    return { expired: true, text: common.expiredBadge };
  }
  if (diff >= 86_400_000) {
    return {
      expired: false,
      text: common.expiresInBadge(
        common.remainingDays(Math.ceil(diff / 86_400_000))
      ),
    };
  }
  if (diff >= 3_600_000) {
    return {
      expired: false,
      text: common.expiresInBadge(
        common.remainingHours(Math.ceil(diff / 3_600_000))
      ),
    };
  }
  return {
    expired: false,
    text: common.expiresInBadge(
      common.remainingMinutes(Math.max(1, Math.ceil(diff / 60_000)))
    ),
  };
}

export function TimedMuteSelector({
  value,
  onChange,
  label,
}: {
  value: TimedMutePreset;
  onChange: (next: TimedMutePreset) => void;
  label?: string;
}) {
  const { m } = useI18n();
  return (
    <Segmented<TimedMutePreset>
      label={label ?? m.common.timedMuteLabel}
      value={value}
      options={TIMED_MUTE_PRESETS.map((preset) => ({
        value: preset,
        label: m.common.timedMute[preset],
      }))}
      onChange={onChange}
    />
  );
}

export function ExpiryPill({
  expiresAt,
  onMakePermanent,
}: {
  expiresAt?: number;
  onMakePermanent?: () => void;
}) {
  const { m, locale } = useI18n();
  if (expiresAt === undefined || !Number.isFinite(expiresAt)) return null;
  const { expired, text } = formatExpiryRemaining(expiresAt, m.common);
  const exactTitle = formatDateTime(expiresAt, locale, '');

  if (onMakePermanent) {
    return (
      <span className="row" style={{ gap: 4 }}>
        <Pill
          kind={expired ? 'warning' : 'neutral'}
          data-kxc-expiry-pill="true"
          title={exactTitle}
        >
          {text}
        </Pill>
        <button
          type="button"
          className="collapse-btn"
          data-kxc-make-permanent="true"
          title={m.common.timedMute.permanent}
          onClick={onMakePermanent}
        >
          {m.common.timedMute.permanent}
        </button>
      </span>
    );
  }

  return (
    <Pill
      kind={expired ? 'warning' : 'neutral'}
      data-kxc-expiry-pill="true"
      title={exactTitle}
    >
      {text}
    </Pill>
  );
}

import React from 'react';
import { Img, staticFile } from 'remotion';
import { C } from './brand';

export type Tw = {
  name: string;
  handle: string;
  text: string;
  time?: string;
  avatar: { bg: string; fg: string; initials?: string; logo?: boolean };
  badge?: 'blue' | 'gold';
  promoted?: boolean;
};

export const Avatar: React.FC<{ a: Tw['avatar']; size: number }> = ({ a, size }) =>
  a.logo ? (
    <Img src={staticFile('logo.svg')} style={{ width: size, height: size, borderRadius: size, flexShrink: 0 }} />
  ) : (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size,
        background: a.bg,
        color: a.fg,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 700,
        fontSize: size * 0.4,
        flexShrink: 0,
      }}
    >
      {a.initials}
    </div>
  );

export const Badge: React.FC<{ kind: 'blue' | 'gold'; size: number }> = ({ kind, size }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" style={{ flexShrink: 0 }}>
    <path
      d="M12 1.8l2.3 1.9 3-.3.9 2.9 2.7 1.4-.6 2.9 1.5 2.6-2.1 2.1.1 3-2.9.7-1.6 2.6-2.8-1-2.8 1-1.6-2.6-2.9-.7.1-3-2.1-2.1 1.5-2.6-.6-2.9 2.7-1.4.9-2.9 3 .3z"
      fill={kind === 'blue' ? C.blue : C.gold}
    />
    <path d="M7.8 12.3l2.8 2.8 5.6-5.8" stroke="#fff" strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** A compact, X-like post card. Purely illustrative — not X's real UI. */
export const TweetCard: React.FC<{ tw: Tw; width: number; fontSize?: number; style?: React.CSSProperties; lines?: number; bare?: boolean }> = ({
  tw,
  width,
  fontSize = 22,
  style,
  lines = 3,
  bare,
}) => {
  const av = Math.round(fontSize * 2.2);
  return (
    <div
      style={{
        width,
        display: 'flex',
        gap: fontSize * 0.6,
        padding: bare ? 0 : `${fontSize * 0.75}px ${fontSize * 0.85}px`,
        background: bare ? 'transparent' : C.surface,
        borderRadius: bare ? 0 : fontSize * 0.7,
        border: bare ? 'none' : `1px solid ${C.border}`,
        boxShadow: bare ? 'none' : '0 18px 40px -12px rgba(23,43,36,0.18), 0 2px 6px rgba(23,43,36,0.06)',
        boxSizing: 'border-box',
        ...style,
      }}
    >
      <Avatar a={tw.avatar} size={av} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: fontSize * 0.92, whiteSpace: 'nowrap', overflow: 'hidden' }}>
          <span style={{ fontWeight: 700, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis' }}>{tw.name}</span>
          {tw.badge ? <Badge kind={tw.badge} size={fontSize * 0.95} /> : null}
          <span style={{ color: C.muted, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {tw.handle}
            {tw.time ? ` · ${tw.time}` : ''}
          </span>
        </div>
        <div
          style={{
            fontSize,
            lineHeight: 1.38,
            color: C.text,
            marginTop: 2,
            display: '-webkit-box',
            WebkitLineClamp: lines,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {tw.text}
        </div>
        {tw.promoted ? (
          <div style={{ fontSize: fontSize * 0.72, color: C.muted, marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
            <svg width={fontSize * 0.7} height={fontSize * 0.7} viewBox="0 0 24 24">
              <path d="M4 20L20 4M9 4h11v11" stroke={C.muted} strokeWidth={2.4} fill="none" strokeLinecap="round" />
            </svg>
            Promoted
          </div>
        ) : null}
      </div>
    </div>
  );
};

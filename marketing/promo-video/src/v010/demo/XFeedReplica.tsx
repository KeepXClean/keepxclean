import React from 'react';
import { Img, staticFile } from 'remotion';
import type { DemoCopy } from './i18n';

const ActionRow: React.FC<{ stats: [string, string, string, string] }> = ({ stats }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 12,
      maxWidth: 480,
      color: '#536471',
      fontSize: 13.5,
      fontWeight: 500,
      fontVariantNumeric: 'tabular-nums',
    }}
  >
    <span>💬 {stats[0]}</span>
    <span>🔁 {stats[1]}</span>
    <span>♡ {stats[2]}</span>
    <span>📊 {stats[3]}</span>
    <span style={{ display: 'inline-flex', gap: 12 }}>
      <span>🔖</span>
      <span>↗</span>
    </span>
  </div>
);

const CircleAvatar: React.FC<{ bg: string; label: string; size?: number }> = ({ bg, label, size = 42 }) => (
  <div
    style={{
      width: size,
      height: size,
      borderRadius: 999,
      background: bg,
      color: '#ffffff',
      fontSize: Math.round(size * 0.42),
      fontWeight: 800,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    }}
  >
    {label}
  </div>
);

/**
 * Authentic light-mode x.com/home 3-column desktop replica.
 * Uses strictly geometric nav icons (no official X trademark paths) and real photographic media.
 */
export const XFeedReplica: React.FC<{
  copy: DemoCopy;
  scrollY: number;
  highlightVideo?: boolean;
  videoClockStr: string;
  videoChapter0123: boolean;
  frame: number;
}> = ({ copy, scrollY, highlightVideo, videoClockStr, videoChapter0123, frame }) => {
  const navIcons = ['⌂', '⌕', '🔔', '✉', '🔖', '○'];
  const kbScale = 1.02 + 0.02 * Math.sin(frame * 0.018);

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: '#ffffff',
        display: 'flex',
        justifyContent: 'center',
        overflow: 'hidden',
        color: '#0f1419',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif',
      }}
    >
      {/* Left X Navigation Rail */}
      <div
        style={{
          width: 264,
          padding: '18px 22px',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          flexShrink: 0,
        }}
      >
        <div
          style={{
            width: 42,
            height: 42,
            borderRadius: 999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 22,
            fontWeight: 900,
            color: '#0f1419',
            marginBottom: 8,
          }}
        >
          ✕
        </div>
        {copy.xNav.map((label, idx) => (
          <div
            key={label}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              padding: '11px 14px',
              borderRadius: 999,
              fontSize: 19,
              fontWeight: idx === 0 ? 800 : 500,
              color: '#0f1419',
              background: idx === 0 ? '#f7f9f9' : 'transparent',
            }}
          >
            <span style={{ width: 24, textAlign: 'center', fontSize: 19 }}>{navIcons[idx]}</span>
            <span>{label}</span>
          </div>
        ))}
        <div
          style={{
            marginTop: 14,
            height: 48,
            borderRadius: 999,
            background: '#0f1419',
            color: '#ffffff',
            fontSize: 17,
            fontWeight: 800,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {copy.xPostBtn}
        </div>
      </div>

      {/* Center X Timeline Column (640px) */}
      <div
        style={{
          width: 640,
          borderLeft: '1px solid #eff3f4',
          borderRight: '1px solid #eff3f4',
          position: 'relative',
          overflow: 'hidden',
          background: '#ffffff',
          flexShrink: 0,
        }}
      >
        {/* Sticky For You / Following Header */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 54,
            background: 'rgba(255,255,255,0.9)',
            backdropFilter: 'blur(8px)',
            borderBottom: '1px solid #eff3f4',
            display: 'flex',
            zIndex: 4,
          }}
        >
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 16,
              fontWeight: 800,
              color: '#0f1419',
              position: 'relative',
            }}
          >
            {copy.xTabForYou}
            <div
              style={{
                position: 'absolute',
                bottom: 0,
                width: 64,
                height: 4,
                borderRadius: 99,
                background: '#1d9bf0',
              }}
            />
          </div>
          <div
            style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 16,
              fontWeight: 600,
              color: '#536471',
            }}
          >
            {copy.xTabFollowing}
          </div>
        </div>

        {/* Scrollable Tweets Feed */}
        <div style={{ paddingTop: 54, transform: `translateY(${-scrollY}px)` }}>
          {/* Tweet #41 Above */}
          <div style={{ padding: '16px 18px', borderBottom: '1px solid #eff3f4', display: 'flex', gap: 12 }}>
            <CircleAvatar bg={copy.tweetAbove.avatarBg} label={copy.tweetAbove.initials} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15 }}>
                <span style={{ fontWeight: 800 }}>{copy.tweetAbove.name}</span>
                <span style={{ color: '#536471' }}>
                  {copy.tweetAbove.handle} · {copy.tweetAbove.time}
                </span>
              </div>
              <div style={{ fontSize: 16, lineHeight: 1.48, marginTop: 4 }}>{copy.tweetAbove.text}</div>
              <ActionRow stats={copy.tweetAbove.stats} />
            </div>
          </div>

          {/* Tweet #42 Target Video Tweet */}
          <div
            style={{
              padding: '16px 18px',
              borderBottom: '1px solid #eff3f4',
              display: 'flex',
              gap: 12,
              background: highlightVideo ? '#f5fbf8' : '#ffffff',
              transition: 'background 0.2s ease',
            }}
          >
            <CircleAvatar bg={copy.videoTweet.avatarBg} label={copy.videoTweet.initials} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15 }}>
                <span style={{ fontWeight: 800 }}>{copy.videoTweet.name}</span>
                <span style={{ color: '#536471' }}>
                  {copy.videoTweet.handle} · {copy.videoTweet.time}
                </span>
              </div>
              <div style={{ fontSize: 16, lineHeight: 1.48, marginTop: 4, marginBottom: 12 }}>
                {copy.videoTweet.text}
              </div>

              {/* Authentic X 16:9 Embedded Video Card */}
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: 312,
                  borderRadius: 16,
                  overflow: 'hidden',
                  border: highlightVideo ? '2px solid #13865f' : '1px solid #cfd9de',
                  background: '#0b1210',
                  boxShadow: highlightVideo ? '0 0 0 4px rgba(19, 134, 95, 0.16)' : 'none',
                }}
              >
                <Img
                  src={staticFile(videoChapter0123 ? 'demo-media/video-0123.jpg' : 'demo-media/video-intro.jpg')}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    transform: `scale(${kbScale})`,
                  }}
                />
                {/* Authentic X subtle bottom gradient + duration pill + mute speaker */}
                <div
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: 68,
                    background: 'linear-gradient(180deg, transparent, rgba(0,0,0,0.58))',
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    left: 12,
                    bottom: 12,
                    background: 'rgba(15, 20, 25, 0.78)',
                    color: '#ffffff',
                    fontSize: 12.5,
                    fontWeight: 700,
                    padding: '3px 8px',
                    borderRadius: 6,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {videoClockStr}
                </div>
                <div
                  style={{
                    position: 'absolute',
                    right: 12,
                    bottom: 12,
                    width: 28,
                    height: 28,
                    borderRadius: 99,
                    background: 'rgba(15, 20, 25, 0.78)',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 13,
                  }}
                >
                  🔇
                </div>
              </div>

              <ActionRow stats={copy.videoTweet.stats} />
            </div>
          </div>

          {/* Tweet #43 Next Photo Tweet (2-photo grid visible below #42!) */}
          <div style={{ padding: '16px 18px', borderBottom: '1px solid #eff3f4', display: 'flex', gap: 12 }}>
            <CircleAvatar bg={copy.photoTweet.avatarBg} label={copy.photoTweet.initials} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 15 }}>
                <span style={{ fontWeight: 800 }}>{copy.photoTweet.name}</span>
                <span style={{ color: '#536471' }}>
                  {copy.photoTweet.handle} · {copy.photoTweet.time}
                </span>
              </div>
              <div style={{ fontSize: 16, lineHeight: 1.48, marginTop: 4, marginBottom: 10 }}>
                {copy.photoTweet.text}
              </div>
              <div
                style={{
                  display: 'flex',
                  gap: 3,
                  height: 224,
                  borderRadius: 16,
                  overflow: 'hidden',
                  border: '1px solid #cfd9de',
                }}
              >
                <div style={{ flex: 1, overflow: 'hidden' }}>
                  <Img src={staticFile('demo-media/photo-1.jpg')} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
                <div style={{ flex: 1, overflow: 'hidden' }}>
                  <Img src={staticFile('demo-media/photo-2.jpg')} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
              </div>
              <ActionRow stats={copy.photoTweet.stats} />
            </div>
          </div>
        </div>
      </div>

      {/* Right X Explore / Trends Sidebar */}
      <div
        style={{
          width: 344,
          padding: '12px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          flexShrink: 0,
        }}
      >
        <div
          style={{
            height: 42,
            borderRadius: 999,
            background: '#eff3f4',
            padding: '0 18px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            color: '#536471',
            fontSize: 15,
          }}
        >
          <span>⌕</span>
          <span>{copy.xSearchPlaceholder}</span>
        </div>

        <div
          style={{
            borderRadius: 16,
            border: '1px solid #eff3f4',
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div style={{ fontSize: 19, fontWeight: 850 }}>{copy.xTrendsTitle}</div>
          {copy.xTrends.map((tr) => (
            <div key={tr.title} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 12.5, color: '#536471' }}>{tr.cat}</span>
              <span style={{ fontSize: 15, fontWeight: 800, color: '#0f1419' }}>{tr.title}</span>
              <span style={{ fontSize: 12.5, color: '#536471' }}>{tr.count}</span>
            </div>
          ))}
        </div>

        <div
          style={{
            borderRadius: 16,
            border: '1px solid #eff3f4',
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <div style={{ fontSize: 19, fontWeight: 850 }}>{copy.xWhoTitle}</div>
          {[
            { name: copy.photoTweet.name, handle: copy.photoTweet.handle, bg: copy.photoTweet.avatarBg, i: copy.photoTweet.initials },
            { name: copy.textTweet.name, handle: copy.textTweet.handle, bg: copy.textTweet.avatarBg, i: copy.textTweet.initials },
          ].map((u) => (
            <div key={u.handle} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <CircleAvatar bg={u.bg} label={u.i} size={38} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14.5, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {u.name}
                </div>
                <div style={{ fontSize: 13, color: '#536471' }}>{u.handle}</div>
              </div>
              <span
                style={{
                  background: '#0f1419',
                  color: '#ffffff',
                  fontSize: 13,
                  fontWeight: 700,
                  padding: '6px 14px',
                  borderRadius: 999,
                }}
              >
                {copy.xFollowBtn}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

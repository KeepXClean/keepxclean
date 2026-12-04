import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../locales';

const EN_WEBM_SOURCE = '/promo/keepxclean-promo-web.webm';
const EN_MP4_SOURCE = '/promo/keepxclean-promo-web.mp4';
const EN_POSTER_SOURCE = '/promo/keepxclean-promo-poster.jpg';

const ZH_WEBM_SOURCE = '/promo/keepxclean-promo-web-zh.webm';
const ZH_MP4_SOURCE = '/promo/keepxclean-promo-web-zh.mp4';
const ZH_POSTER_SOURCE = '/promo/keepxclean-promo-poster-zh.jpg';

/**
 * 42-second bilingual promo video (source: marketing/promo-video).
 * Serves native Chinese video for zh-CN / zh-TW and English video for global locales.
 * Muted autoplay loop; respects prefers-reduced-motion by pausing and exposing controls.
 */
export function PromoVideo() {
  const { locale, t } = useI18n();
  const copy = t.promoVideo;
  const isZhVideo = locale === 'zh-CN' || locale === 'zh-TW';
  const webmSource = isZhVideo ? ZH_WEBM_SOURCE : EN_WEBM_SOURCE;
  const mp4Source = isZhVideo ? ZH_MP4_SOURCE : EN_MP4_SOURCE;
  const posterSource = isZhVideo ? ZH_POSTER_SOURCE : EN_POSTER_SOURCE;

  const videoRef = useRef<HTMLVideoElement>(null);
  const [failedWebmSource, setFailedWebmSource] = useState<string | null>(null);
  const source = failedWebmSource === webmSource ? mp4Source : webmSource;
  const [showControls, setShowControls] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let active = true;
    let attempt = 0;
    const apply = () => {
      const currentAttempt = ++attempt;
      video.autoplay = !reduce?.matches;
      if (reduce?.matches) {
        video.pause();
        setShowControls(true);
      } else {
        setShowControls(false);
        void video.play()?.catch(() => {
          // A rejected request from an old source/preference must not affect its replacement.
          if (active && currentAttempt === attempt) setShowControls(true);
        });
      }
    };
    apply();
    reduce?.addEventListener?.('change', apply);
    return () => {
      active = false;
      reduce?.removeEventListener?.('change', apply);
    };
  }, [source]);

  const handleMediaError = () => {
    // <source> alternatives do not recover from a decoder error after selection.
    // Try the independent H.264 encode once per locale source; never loop between failing sources.
    setShowControls(true);
    if (source === webmSource) setFailedWebmSource(webmSource);
  };

  return (
    <div className="promo-video">
      <div className="m5-section-header">
        <span className="m5-badge">{copy.badge}</span>
        <h2 className="m5-title">{copy.title}</h2>
        <p className="m5-desc">{copy.sub}</p>
      </div>
      <div className="promo-video-frame">
        <video
          ref={videoRef}
          className="promo-video-media"
          src={source}
          controls={showControls}
          onError={handleMediaError}
          muted
          loop
          playsInline
          preload="metadata"
          poster={posterSource}
          aria-label={copy.ariaLabel}
          width={1280}
          height={720}
        />
      </div>
    </div>
  );
}

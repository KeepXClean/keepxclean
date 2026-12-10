import React from 'react';
import { AbsoluteFill, Audio, Composition, registerRoot, Sequence, staticFile } from 'remotion';
import { FONT, Punch } from './brand';
import { COPY, type Locale } from './i18n';
import { CleanScene } from './scenes/Clean';
import { NoiseScene } from './scenes/Noise';
import { OutroScene } from './scenes/Outro';
import { QuickPeekScene } from './scenes/QuickPeek';
import { RevealScene } from './scenes/Reveal';
import { TrustScene } from './scenes/Trust';
import { XRayScene } from './scenes/XRay';
import { DURATION, FPS, SECTIONS } from './timing';
import { PromoV010 } from './v010/PromoV010';
import { V010_DURATION } from './v010/timing';
import { DemoV010 } from './v010/demo/DemoV010';
import { V010_DEMO_DURATION } from './v010/demo/V010DemoScene';

export interface PromoProps {
  locale?: Locale;
  withAudio?: boolean;
}

export const Promo: React.FC<PromoProps> = ({ locale = 'zh', withAudio = true }) => {
  const copy = COPY[locale] ?? COPY.zh;
  return (
    <AbsoluteFill style={{ fontFamily: FONT, background: '#f7f9f8', WebkitFontSmoothing: 'antialiased' }}>
      <Sequence from={SECTIONS.noise.from} durationInFrames={SECTIONS.noise.dur} name="01-Noise">
        <NoiseScene copy={copy} />
      </Sequence>
      <Sequence from={SECTIONS.reveal.from} durationInFrames={SECTIONS.reveal.dur} name="02-Reveal">
        <RevealScene copy={copy} />
      </Sequence>
      <Sequence from={SECTIONS.clean.from} durationInFrames={SECTIONS.clean.dur} name="03-Clean-Impersonation">
        <Punch>
          <CleanScene copy={copy} />
        </Punch>
      </Sequence>
      <Sequence from={SECTIONS.xray.from} durationInFrames={SECTIONS.xray.dur} name="04-XRay-Radar-Notebook">
        <Punch>
          <XRayScene copy={copy} />
        </Punch>
      </Sequence>
      <Sequence from={SECTIONS.quickPeek.from} durationInFrames={SECTIONS.quickPeek.dur} name="05-QuickPeek-SplitTheatre">
        <Punch>
          <QuickPeekScene copy={copy} />
        </Punch>
      </Sequence>
      <Sequence from={SECTIONS.trust.from} durationInFrames={SECTIONS.trust.dur} name="06-Speed-Trust">
        <Punch>
          <TrustScene copy={copy} />
        </Punch>
      </Sequence>
      <Sequence from={SECTIONS.outro.from} durationInFrames={SECTIONS.outro.dur} name="07-Outro">
        <OutroScene copy={copy} />
      </Sequence>
      {withAudio ? <Audio src={staticFile('music.wav')} /> : null}
    </AbsoluteFill>
  );
};

const Root: React.FC = () => (
  <>
    <Composition
      id="PromoZH"
      component={Promo}
      durationInFrames={DURATION}
      fps={FPS}
      width={1920}
      height={1080}
      defaultProps={{ locale: 'zh', withAudio: true }}
    />
    <Composition
      id="PromoEN"
      component={Promo}
      durationInFrames={DURATION}
      fps={FPS}
      width={1920}
      height={1080}
      defaultProps={{ locale: 'en', withAudio: true }}
    />
    {/* Backward-compatible default ID pointing to EN master */}
    <Composition
      id="Promo"
      component={Promo}
      durationInFrames={DURATION}
      fps={FPS}
      width={1920}
      height={1080}
      defaultProps={{ locale: 'en', withAudio: true }}
    />
    {/* v0.10.0 Quick Peek Media Split-Theatre X Promo (32 s) */}
    <Composition
      id="V010QuickPeekZH"
      component={PromoV010}
      durationInFrames={V010_DURATION}
      fps={FPS}
      width={1920}
      height={1080}
      defaultProps={{ locale: 'zh', withAudio: true }}
    />
    <Composition
      id="V010QuickPeekEN"
      component={PromoV010}
      durationInFrames={V010_DURATION}
      fps={FPS}
      width={1920}
      height={1080}
      defaultProps={{ locale: 'en', withAudio: true }}
    />
    {/* v0.10.0 Authentic Screen-Studio Product Demo (39 s) */}
    <Composition
      id="V010DemoZH"
      component={DemoV010}
      durationInFrames={V010_DEMO_DURATION}
      fps={FPS}
      width={1920}
      height={1080}
      defaultProps={{ locale: 'zh' }}
    />
    <Composition
      id="V010DemoEN"
      component={DemoV010}
      durationInFrames={V010_DEMO_DURATION}
      fps={FPS}
      width={1920}
      height={1080}
      defaultProps={{ locale: 'en' }}
    />
  </>
);

registerRoot(Root);

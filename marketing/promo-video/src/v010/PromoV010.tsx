import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { FONT, Punch } from '../brand';
import type { Locale } from '../i18n';
import { V010_COPY } from './i18n';
import { V010HookScene } from './scenes/V010Hook';
import { V010OutroScene } from './scenes/V010Outro';
import { V010RevealScene } from './scenes/V010Reveal';
import { V010ShowcaseScene } from './scenes/V010Showcase';
import { V010_SECTIONS } from './timing';

export interface PromoV010Props {
  locale?: Locale;
  withAudio?: boolean;
}

export const PromoV010: React.FC<PromoV010Props> = ({ locale = 'zh', withAudio = true }) => {
  const copy = V010_COPY[locale] ?? V010_COPY.zh;
  return (
    <AbsoluteFill style={{ fontFamily: FONT, background: '#f7f9f8', WebkitFontSmoothing: 'antialiased' }}>
      <Sequence from={V010_SECTIONS.hook.from} durationInFrames={V010_SECTIONS.hook.dur} name="01-V010-Hook">
        <V010HookScene copy={copy} />
      </Sequence>
      <Sequence from={V010_SECTIONS.reveal.from} durationInFrames={V010_SECTIONS.reveal.dur} name="02-V010-Reveal">
        <V010RevealScene copy={copy} />
      </Sequence>
      <Sequence from={V010_SECTIONS.showcase.from} durationInFrames={V010_SECTIONS.showcase.dur} name="03-V010-QuickPeek-Showcase">
        <Punch>
          <V010ShowcaseScene copy={copy} />
        </Punch>
      </Sequence>
      <Sequence from={V010_SECTIONS.outro.from} durationInFrames={V010_SECTIONS.outro.dur} name="04-V010-Outro">
        <V010OutroScene copy={copy} />
      </Sequence>
      {withAudio ? <Audio src={staticFile('music-v010.wav')} /> : null}
    </AbsoluteFill>
  );
};

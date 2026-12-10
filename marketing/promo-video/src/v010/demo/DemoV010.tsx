import React from 'react';
import { AbsoluteFill, Audio, staticFile } from 'remotion';
import { DEMO_COPY } from './i18n';
import { V010DemoScene } from './V010DemoScene';

export const DemoV010: React.FC<{ locale: 'zh' | 'en' }> = ({ locale }) => {
  const copy = DEMO_COPY[locale];
  return (
    <AbsoluteFill>
      <Audio src={staticFile('demo-audio-v010.wav')} volume={0.95} />
      <V010DemoScene copy={copy} />
    </AbsoluteFill>
  );
};

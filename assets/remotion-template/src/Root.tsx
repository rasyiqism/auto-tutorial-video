import React from 'react';
import { Composition } from 'remotion';
import generated from './timeline.generated.json';
import { TutorialComposition } from './TutorialComposition';
import type { Layout, Timeline } from './types';

const timeline = generated as unknown as Timeline;
const fps = timeline.fps || 30;
const durationInFrames = Math.max(1, timeline.totalFrames || 1);
const width = timeline.viewport?.width || 1920;
const height = timeline.viewport?.height || 1080;

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="Tutorial"
        component={TutorialComposition}
        durationInFrames={durationInFrames}
        fps={fps}
        width={width}
        height={height}
        defaultProps={{ timeline, layout: 'horizontal' as Layout }}
      />
      <Composition
        id="TutorialVertical"
        component={TutorialComposition}
        durationInFrames={durationInFrames}
        fps={fps}
        width={1080}
        height={1920}
        defaultProps={{ timeline, layout: 'vertical' as Layout }}
      />
    </>
  );
};

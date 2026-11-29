import React from 'react';
import {
  AbsoluteFill, Audio, Freeze, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig,
} from 'remotion';
import { CaptionOverlay } from './CaptionOverlay';
import { ShotScene } from './ShotScene';
import { SyntheticCursor } from './SyntheticCursor';
import { ZoomViewport } from './ZoomViewport';
import type { Layout, Scene, Timeline } from './types';

const SceneSequence: React.FC<{
  scene: Scene;
  fps: number;
  layout: Layout;
}> = ({ scene, fps, layout }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const clipFrames = Math.max(1, scene.clipFrames || Math.round((scene.clipDurationMs / 1000) * fps));
  const effectiveFrames = Math.max(clipFrames, scene.effectiveFrames || clipFrames);
  const localMs = (frame / fps) * 1000;
  const audioFrames = Math.round(((scene.audioDurationMs || 0) / 1000) * fps);

  return (
    <AbsoluteFill style={{ backgroundColor: '#0b1020' }}>
      {scene.audioFile ? (
        <Audio
          src={staticFile(scene.audioFile)}
          startFrom={0}
          endAt={Math.min(audioFrames || effectiveFrames, effectiveFrames)}
        />
      ) : null}
      {scene.shots?.length ? (
        <ShotScene scene={scene} fps={fps} />
      ) : (
        <ZoomViewport scene={scene} fps={fps} width={width} height={height}>
          <Freeze frame={clipFrames - 1}>
            {scene.videoClip ? (
              <OffthreadVideo
                src={staticFile(scene.videoClip)}
                startFrom={0}
                endAt={clipFrames}
                volume={0}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : null}
          </Freeze>
          <SyntheticCursor scene={scene} fps={fps} width={width} height={height} />
        </ZoomViewport>
      )}
      <CaptionOverlay scene={scene} layout={layout} localMs={localMs} />
      {layout === 'vertical' ? (
        <div
          style={{
            position: 'absolute',
            top: 40,
            left: 0,
            width: '100%',
            color: '#e8edf7',
            fontFamily: 'system-ui, sans-serif',
            fontSize: 34,
            fontWeight: 600,
            textAlign: 'center',
            padding: '0 60px',
          }}
        >
          {scene.title}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

export const TutorialComposition: React.FC<{
  timeline: Timeline;
  layout?: Layout;
}> = ({ timeline, layout = 'horizontal' }) => {
  const fps = timeline.fps || 30;
  const { width, height } = useVideoConfig();
  const nativeWidth = timeline.viewport?.width || width;
  const nativeHeight = timeline.viewport?.height || height;
  const verticalScale = Math.min(width / nativeWidth, (height * 0.52) / nativeHeight);
  const stageStyle: React.CSSProperties = layout === 'vertical'
    ? {
      position: 'absolute',
      width: nativeWidth,
      height: nativeHeight,
      top: 150,
      left: 0,
      transform: `scale(${verticalScale})`,
      transformOrigin: 'top left',
      overflow: 'hidden',
      borderRadius: 12,
      boxShadow: '0 20px 60px rgba(0,0,0,.45)',
    }
    : { position: 'absolute', inset: 0, overflow: 'hidden' };

  return (
    <AbsoluteFill style={{ backgroundColor: '#070b16', fontFamily: 'system-ui, sans-serif' }}>
      <AbsoluteFill style={stageStyle}>
        {(timeline.scenes || []).map((scene) => (
          <Sequence
            key={scene.id}
            from={scene.startFrame || 0}
            durationInFrames={Math.max(1, scene.effectiveFrames || 1)}
          >
            <SceneSequence scene={scene} fps={fps} layout={layout} />
          </Sequence>
        ))}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

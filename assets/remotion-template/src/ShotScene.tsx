import React from 'react';
import {
  AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig,
} from 'remotion';
import { SyntheticCursor } from './SyntheticCursor';
import type { Scene, Shot } from './types';

const SHADE = 'rgba(3, 7, 18, 0.5)';
const RING = '2px solid rgba(129, 140, 248, 0.95)';

function focusPoint(shot: Shot, width: number, height: number) {
  if (typeof shot.x === 'number' && typeof shot.y === 'number') {
    return { x: shot.x, y: shot.y };
  }
  if (shot.bbox) {
    return { x: shot.bbox.x + shot.bbox.width / 2, y: shot.bbox.y + shot.bbox.height / 2 };
  }
  return { x: width / 2, y: height / 2 };
}

const ShotLayer: React.FC<{
  shot: Shot;
  scene: Scene;
  fps: number;
  holdUntilMs: number;
  showCursor: boolean;
}> = ({ shot, scene, fps, holdUntilMs, showCursor }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const localMs = (frame / fps) * 1000;
  const durationMs = Math.max(1, shot.durationMs);
  const layerEndMs = Math.max(shot.tMs + durationMs, holdUntilMs);
  const fadeMs = Math.min(280, (layerEndMs - shot.tMs) / 3);

  const opacity = interpolate(
    localMs,
    [shot.tMs, shot.tMs + fadeMs, layerEndMs - fadeMs, layerEndMs],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );
  if (opacity <= 0.001 || !shot.file) return null;

  const motion = shot.motion || (shot.zoom ? 'zoom' : 'none');
  const rampMs = Math.max(1, Math.min(durationMs * 0.7, shot.zoom?.durationMs || durationMs * 0.6));
  const progress = interpolate(localMs, [shot.tMs, shot.tMs + rampMs], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const targetScale = shot.zoom?.scale || (motion === 'none' ? 1 : 1.1);
  const scale = motion === 'none' ? 1 : 1 + (targetScale - 1) * progress;
  const focus = focusPoint(shot, width, height);
  let dx = progress * (width / 2 - focus.x * scale);
  let dy = progress * (height / 2 - focus.y * scale);
  if (motion === 'pan') dx += (1 - progress) * width * 0.06;
  if (motion === 'rise') dy += (1 - progress) * 42;

  const ringOpacity = shot.bbox ? progress : 0;
  const shadeOpacity = motion === 'spotlight' ? progress * 0.92 : 0;
  const labelOpacity = interpolate(
    localMs,
    [shot.tMs, shot.tMs + Math.min(400, durationMs / 2)],
    [0, 1],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );

  const bbox = shot.bbox;
  const pad = 12;
  const shadeTop = bbox ? Math.max(0, bbox.y - pad) : 0;
  const shadeBottom = bbox ? Math.max(0, height - (bbox.y + bbox.height + pad)) : 0;
  const shadeLeft = bbox ? Math.max(0, bbox.x - pad) : 0;
  const shadeRight = bbox ? Math.max(0, width - (bbox.x + bbox.width + pad)) : 0;
  const bandHeight = bbox ? Math.min(height, bbox.height + pad * 2) : 0;

  return (
    <AbsoluteFill
      style={{
        opacity,
        transformOrigin: '0 0',
        transform: `translate(${dx}px, ${dy}px) scale(${scale})`,
        willChange: 'transform, opacity',
      }}
    >
      <Img
        src={staticFile(shot.file)}
        style={{ width: '100%', height: '100%', objectFit: 'cover', userSelect: 'none' }}
      />

      {bbox ? (
        <AbsoluteFill style={{ pointerEvents: 'none' }}>
          <div style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: shadeTop, background: SHADE, opacity: shadeOpacity }} />
          <div style={{ position: 'absolute', left: 0, top: height - shadeBottom, width: '100%', height: shadeBottom, background: SHADE, opacity: shadeOpacity }} />
          <div style={{ position: 'absolute', left: 0, top: shadeTop, width: shadeLeft, height: bandHeight, background: SHADE, opacity: shadeOpacity }} />
          <div style={{ position: 'absolute', left: width - shadeRight, top: shadeTop, width: shadeRight, height: bandHeight, background: SHADE, opacity: shadeOpacity }} />
          <div
            style={{
              position: 'absolute',
              left: bbox.x - pad,
              top: bbox.y - pad,
              width: bbox.width + pad * 2,
              height: bbox.height + pad * 2,
              border: RING,
              borderRadius: 16,
              boxShadow: '0 0 36px rgba(99, 102, 241, 0.42)',
              opacity: ringOpacity,
            }}
          />
        </AbsoluteFill>
      ) : null}

      {shot.label ? (
        <div
          style={{
            position: 'absolute',
            left: 40,
            top: 36,
            padding: '10px 20px',
            borderRadius: 999,
            background: 'rgba(8, 12, 24, 0.82)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            color: '#eef2ff',
            fontFamily: 'system-ui, sans-serif',
            fontSize: 26,
            fontWeight: 600,
            opacity: labelOpacity,
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.3)',
          }}
        >
          {shot.label}
        </div>
      ) : null}

      {showCursor ? <SyntheticCursor scene={scene} fps={fps} width={width} height={height} /> : null}
    </AbsoluteFill>
  );
};

export const ShotScene: React.FC<{ scene: Scene; fps: number }> = ({ scene, fps }) => {
  const frame = useCurrentFrame();
  const shots = scene.shots || [];
  if (!shots.length) return null;
  const localMs = (frame / fps) * 1000;
  let active = 0;
  shots.forEach((shot, index) => {
    if (localMs >= shot.tMs) active = index;
  });

  return (
    <AbsoluteFill style={{ backgroundColor: '#0b1020', overflow: 'hidden' }}>
      {shots.map((shot, index) => {
        const next = shots[index + 1];
        const holdUntilMs = Math.max(shot.tMs + shot.durationMs, next ? next.tMs : shot.tMs + shot.durationMs);
        return (
          <ShotLayer
            key={`${shot.name || 'shot'}-${index}`}
            shot={shot}
            scene={scene}
            fps={fps}
            holdUntilMs={holdUntilMs}
            showCursor={index === active}
          />
        );
      })}
    </AbsoluteFill>
  );
};

import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import type { Scene } from './types';

type ZoomEvent = {
  startMs: number;
  x: number;
  y: number;
  scale: number;
  durationMs: number;
  releaseMs: number;
};

function zoomState(scene: Scene, fps: number, frame: number, width: number, height: number) {
  const events: ZoomEvent[] = (scene.events || [])
    .filter((event) => event.zoom && typeof event.x === 'number' && typeof event.y === 'number')
    .map((event) => {
      const durationMs = Math.max(1, event.zoom?.durationMs || 700);
      return {
        startMs: event.tMs || 0,
        x: Number(event.x),
        y: Number(event.y),
        scale: Math.max(1, event.zoom?.scale || 1.6),
        durationMs,
        releaseMs: Math.min(durationMs, 300),
      };
    })
    .sort((a, b) => a.startMs - b.startMs);

  if (!events.length) return { scale: 1, dx: 0, dy: 0 };

  const currentMs = (frame / fps) * 1000;
  let active = events[0];
  for (const event of events) {
    if (event.startMs <= currentMs) active = event;
    else break;
  }

  const startFrame = (active.startMs / 1000) * fps;
  const rampFrames = (active.durationMs / 1000) * fps;
  const releaseFrames = (active.releaseMs / 1000) * fps;
  const next = events.find((event) => event.startMs > active.startMs);
  const holdEndFrame = next
    ? (next.startMs / 1000) * fps - releaseFrames
    : ((scene.effectiveDurationMs || 0) / 1000) * fps - releaseFrames;

  const zoomIn = interpolate(frame, [startFrame, startFrame + rampFrames], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });
  const zoomOut = interpolate(frame, [holdEndFrame, holdEndFrame + releaseFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.ease),
  });
  const progress = Math.min(zoomIn, zoomOut);
  const scale = 1 + (active.scale - 1) * progress;
  const blend = active.scale > 1 ? (scale - 1) / (active.scale - 1) : 0;
  const dx = blend * (width / 2 - active.x * active.scale);
  const dy = blend * (height / 2 - active.y * active.scale);

  return { scale, dx, dy };
}

export const ZoomViewport: React.FC<{
  scene: Scene;
  fps: number;
  width: number;
  height: number;
  children: React.ReactNode;
}> = ({ scene, fps, width, height, children }) => {
  const frame = useCurrentFrame();
  const { scale, dx, dy } = zoomState(scene, fps, frame, width, height);

  return (
    <AbsoluteFill
      style={{
        transformOrigin: '0 0',
        transform: `translate(${dx}px, ${dy}px) scale(${scale})`,
        willChange: 'transform',
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

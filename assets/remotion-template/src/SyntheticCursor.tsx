import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import type { Scene } from './types';

type Point = { frame: number; x: number; y: number };

export const SyntheticCursor: React.FC<{
  scene: Scene;
  fps: number;
  width?: number;
  height?: number;
}> = ({ scene, fps, width = 1920, height = 1080 }) => {
  const frame = useCurrentFrame();
  const viewportWidth = width;
  const viewportHeight = height;
  const points: Point[] = [
    {
      frame: 0,
      x: scene.cursorStart?.x ?? viewportWidth / 2,
      y: scene.cursorStart?.y ?? viewportHeight / 2,
    },
    ...(scene.events || [])
      .filter((event) => typeof event.x === 'number' && typeof event.y === 'number')
      .map((event) => ({ frame: ((event.tMs || 0) / 1000) * fps, x: event.x as number, y: event.y as number })),
  ].sort((a, b) => a.frame - b.frame);

  let x = points[0].x;
  let y = points[0].y;
  for (let index = 0; index < points.length - 1; index += 1) {
    const from = points[index];
    const to = points[index + 1];
    if (frame < from.frame) break;
    if (frame <= to.frame) {
      const progress = interpolate(frame, [from.frame, to.frame], [0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
      x = from.x + (to.x - from.x) * progress;
      y = from.y + (to.y - from.y) * progress;
      break;
    }
    x = to.x;
    y = to.y;
  }

  const lastClick = [...(scene.events || [])]
    .filter((event) => event.type === 'click' && typeof event.x === 'number')
    .reverse()
    .find((event) => frame >= ((event.tMs || 0) / 1000) * fps);
  const clickFrame = lastClick ? ((lastClick.tMs || 0) / 1000) * fps : -1000;
  const pulse = interpolate(frame, [clickFrame, clickFrame + Math.max(1, fps * 0.25)], [1.28, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: 0,
        height: 0,
        transform: `translate(${x}px, ${y}px)`,
      }}
    >
      <svg
        width="44"
        height="44"
        viewBox="0 0 44 44"
        style={{
          position: 'absolute',
          left: -2,
          top: -2,
          transform: `scale(${pulse})`,
          transformOrigin: '4px 2px',
          filter: 'drop-shadow(0 3px 6px rgba(0,0,0,.55))',
        }}
      >
        <path
          d="M5 2 L5 36 L14.5 27 L21 41 L27 38 L20.5 24.5 L33 24 Z"
          fill="#ffffff"
          stroke="#111827"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

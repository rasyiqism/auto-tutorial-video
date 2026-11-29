import React from 'react';
import { buildCaptions } from './captions';
import type { Layout, Scene } from './types';

export const CaptionOverlay: React.FC<{
  scene: Scene;
  layout: Layout;
  localMs: number;
}> = ({ scene, layout, localMs }) => {
  const duration = scene.audioDurationMs || scene.effectiveDurationMs || 0;
  const captions = scene.captions?.length ? scene.captions : buildCaptions(scene.narration || '', duration);
  const active = captions.find((caption) => localMs >= caption.startMs && localMs < caption.endMs);
  if (!active) return null;

  const vertical = layout === 'vertical';
  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        bottom: vertical ? 170 : 72,
        transform: 'translateX(-50%)',
        maxWidth: vertical ? '86%' : '76%',
        padding: vertical ? '14px 26px' : '16px 30px',
        borderRadius: 16,
        background: 'rgba(8, 12, 24, 0.78)',
        border: '1px solid rgba(255,255,255,0.12)',
        color: '#f8fafc',
        fontFamily: 'system-ui, sans-serif',
        fontSize: vertical ? 40 : 46,
        fontWeight: 600,
        lineHeight: 1.35,
        textAlign: 'center',
        boxShadow: '0 12px 32px rgba(0,0,0,.35)',
      }}
    >
      {active.text}
    </div>
  );
};

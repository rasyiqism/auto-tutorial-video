export type BoundingBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type ZoomConfig = {
  scale: number;
  durationMs: number;
};

export type TimelineEvent = {
  type: string;
  tMs: number;
  x?: number | null;
  y?: number | null;
  bbox?: BoundingBox | null;
  zoom?: ZoomConfig | null;
  moveDurationMs?: number;
};

export type Caption = {
  text: string;
  startMs: number;
  endMs: number;
};

export type Shot = {
  name: string;
  label?: string;
  file: string | null;
  tMs: number;
  durationMs: number;
  motion?: string;
  x?: number | null;
  y?: number | null;
  bbox?: BoundingBox | null;
  zoom?: ZoomConfig | null;
};

export type Scene = {
  id: string;
  title: string;
  mode?: string;
  shots?: Shot[];
  videoClip: string | null;
  clipDurationMs: number;
  clipFrames: number;
  narration: string;
  audioFile: string | null;
  audioDurationMs: number;
  effectiveDurationMs: number;
  effectiveFrames: number;
  freezeLastFrameMs: number;
  startFrame: number;
  endFrame: number;
  events: TimelineEvent[];
  captions: Caption[];
  cursorStart?: { x: number; y: number };
};

export type Timeline = {
  project: string;
  fps: number;
  viewport: { width: number; height: number };
  totalFrames: number;
  scenes: Scene[];
};

export type Layout = 'horizontal' | 'vertical';

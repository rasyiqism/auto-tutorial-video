# Architecture

`auto-tutorial-video` is a pipeline of small CLIs connected by JSON files. The agent orchestrates them; the CLIs stay black-box so they work the same in OpenCode, Claude Code, Cursor, Codex, and other agent harnesses.

```mermaid
flowchart LR
  F[flow.json] --> R[record.mjs]
  S[state.json] --> R
  R --> REC[recording.json]
  R --> MEDIA[WebM clips or PNG shots]
  ST[storyboard.json] --> T[tts.mjs]
  T --> AUD[audio.json + audio files]
  REC --> Y[sync.mjs]
  AUD --> Y
  Y --> TL[timeline.json]
  MEDIA --> TL
  TL --> D[render.mjs]
  D --> OUT[MP4 / vertical / GIF / SRT]
```

## Contracts

| File | Producer | Consumer | Purpose |
| --- | --- | --- | --- |
| `state.json` | `auth.mjs` | `record.mjs` | Playwright storage state from the user's manual login |
| `flow.json` | User/agent | `record.mjs` | URLs, scenes, steps, motion hints, redaction rules |
| `recording.json` | `record.mjs` | `sync.mjs` | Clip durations or shot metadata plus event coordinates |
| `storyboard.json` | User/agent | `tts.mjs` | Narration text per scene |
| `audio.json` | `tts.mjs` | `sync.mjs` | Measured audio durations and file paths |
| `timeline.json` | `sync.mjs` | `render.mjs` | Single source of truth for pacing and layout |

`timeline.json` is intentionally the only editable handoff between capture and render. Changing narration or a camera move does not require re-recording the browser.

## Two capture modes

- **Video mode**: `record.mjs` records WebM clips. `ZoomViewport` applies camera moves to the video. Best for faithful click-by-click walkthroughs.
- **Shots mode**: `record.mjs` captures full-viewport PNGs at explicit states. `sync.mjs` scales shot timing to the narration. `ShotScene.tsx` adds zoom, pan, spotlight, rise, crossfade, labels, and cursor. Best for SaaS-style product demos.

A single flow can mix both modes per scene.

## Render pipeline

`render.mjs` resolves every relative path in `timeline.json`, hardlinks or copies the assets into `assets/remotion-template/public/assets/`, and regenerates `src/timeline.generated.json`. Remotion then renders the `Tutorial` or `TutorialVertical` composition.

Hardlinks are preferred over symlinks so Remotion's static server can always resolve assets. GIF export uses the Remotion gif codec (frame-sampled) instead of h264.

## Extension points

- New browser step: `scripts/record.mjs` → `runStep()`.
- New TTS provider: `scripts/tts.mjs` → `generate*()`.
- New timeline field: `scripts/sync.mjs` and `assets/remotion-template/src/types.ts` must agree.
- New motion style: `assets/remotion-template/src/ShotScene.tsx`.

Every CLI prints JSON on stdout and logs on stderr so an agent can check `ok` without parsing progress text.

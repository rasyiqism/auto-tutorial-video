# Timeline and flow schemas

## flow.json

```json
{
  "project": "onboarding-dashboard",
  "url": "https://app.example.com",
  "viewport": { "width": 1920, "height": 1080 },
  "waitUntil": "networkidle",
  "loginPatterns": ["/login", "/signin"],
  "redaction": {
    "selectors": [".account-email", "[data-testid=token]"],
    "patterns": ["[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}"]
  },
  "scenes": [
    {
      "id": "scene-01",
      "title": "Membuka Menu Pengaturan",
      "narration": "Pertama, buka menu pengaturan.",
      "startUrl": "https://app.example.com/dashboard",
      "steps": [
        { "type": "click", "selector": "text=Settings", "zoom": { "scale": 1.6, "durationMs": 700 } },
        { "type": "type", "selector": "input[name=query]", "text": "laporan" },
        { "type": "scroll", "selector": ".results", "deltaY": 400 },
        { "type": "wait", "ms": 500 },
        { "type": "assert", "urlIncludes": "/settings" }
      ]
    }
  ]
}
```

Supported steps: `navigate`, `click`, `type`, `scroll`, `wait`, `press`, `select`, `assert`, `screenshot`. `click`, `type`, `select` and `scroll` (with selector) log `x`, `y`, and `bbox`.

For SaaS-style motion, set `"mode": "shots"` in `flow.json` or pass `--mode shots`. The `screenshot` step captures a full-viewport PNG and records a focus box from `selector`/`focusSelector`. Any step may set `"capture": true` to capture after the action. See `references/saas-demo-mode.md`.

## storyboard.json

```json
{
  "scenes": [
    { "id": "scene-01", "narration": "Pertama, buka menu pengaturan." }
  ]
}
```

## timeline.json

`sync.mjs` is the only writer. It computes:

- `clipFrames = round(clipDurationMs / 1000 * fps)`
- `effectiveDurationMs = max(clipDurationMs, audioDurationMs + padding)`
- `effectiveFrames = round(effectiveDurationMs / 1000 * fps)`
- `freezeLastFrameMs = effectiveDurationMs - clipDurationMs` (minimum 800ms when audio is present)
- `startFrame` / `endFrame` cumulative across scenes
- For shots-mode scenes, `videoClip` is `null`, `mode` is `shots`, and `shots[]` holds PNG paths, `tMs`, `durationMs`, `motion`, `zoom`, `x`/`y`, and `bbox`. Shot and event times are scaled to the final `effectiveDurationMs`.

```json
{
  "project": "onboarding-dashboard",
  "fps": 30,
  "viewport": { "width": 1920, "height": 1080 },
  "totalFrames": 114,
  "scenes": [
    {
      "id": "scene-01",
      "title": "Membuka Menu Pengaturan",
      "videoClip": "./captures/scene-01.webm",
      "clipDurationMs": 1800,
      "clipFrames": 54,
      "narration": "Pertama, buka menu pengaturan di pojok kanan atas.",
      "audioFile": "./audio/scene-01.wav",
      "audioDurationMs": 3400,
      "effectiveDurationMs": 3800,
      "effectiveFrames": 114,
      "freezeLastFrameMs": 2000,
      "startFrame": 0,
      "endFrame": 114,
      "events": [
        {
          "type": "click",
          "tMs": 950,
          "x": 1780,
          "y": 64,
          "bbox": { "x": 1740, "y": 44, "width": 80, "height": 40 },
          "zoom": { "scale": 1.6, "durationMs": 700 }
        }
      ],
      "captions": [
        { "text": "Pertama, buka menu pengaturan", "startMs": 0, "endMs": 3400 }
      ]
    }
  ]
}
```

A shots-mode scene replaces `videoClip` with a `shots` array:

```json
{
  "id": "scene-02",
  "mode": "shots",
  "videoClip": null,
  "shots": [
    {
      "name": "katalog",
      "label": "Katalog produk",
      "file": "./captures/scene-02-katalog.png",
      "tMs": 0,
      "durationMs": 2600,
      "motion": "zoom",
      "x": 1420,
      "y": 520,
      "bbox": { "x": 760, "y": 260, "width": 1080, "height": 620 },
      "zoom": { "scale": 1.35, "durationMs": 800 }
    }
  ]
}
```

Paths are relative to the directory containing `timeline.json`. `render.mjs` resolves them, links them into the Remotion template's `public/assets/`, and regenerates `src/timeline.generated.json`.

To revise a single scene, change its `narration` in `timeline.json`, then run `tts.mjs --timeline timeline.json --scene scene-01`, `sync.mjs`, and `render.mjs` again. No browser session is needed.

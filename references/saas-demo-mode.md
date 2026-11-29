# SaaS demo mode (screenshot-driven motion)

Use this mode when the user wants an After Effects-style product demo: the UI must look exactly like the real site, but the presentation should use camera moves, spotlights, reveals, crossfades, and a synthetic cursor instead of raw screen recording.

The pixels come from real Playwright screenshots, so the interface is not redrawn. Remotion only animates the captured states.

## Commands

```sh
node scripts/record.mjs --flow flow-saas-demo.json --state .auth/state.json --out-dir captures --mode shots
node scripts/tts.mjs --story storyboard.json --out-dir audio --provider elevenlabs --voice <voice-id>
node scripts/sync.mjs --recording captures/recording.json --audio audio/audio.json --out timeline.json
node scripts/render.mjs --timeline timeline.json --out out/demo.mp4
```

`--mode shots` can also be set once as `"mode": "shots"` in `flow.json`. A scene may override it with its own `"mode"`, so a single flow can mix video and shots.

## Flow steps

```json
{
  "type": "screenshot",
  "name": "katalog",
  "label": "Katalog produk",
  "selector": "#product-table",
  "motion": "zoom",
  "zoom": { "scale": 1.35, "durationMs": 800 },
  "durationMs": 2600
}
```

Add `"capture": true` to any action step to capture a shot right after that action:

```json
{
  "type": "click",
  "selector": "button[data-filter=digital]",
  "capture": true,
  "name": "filter",
  "label": "Filter digital",
  "focusSelector": "#product-table tbody",
  "motion": "pan"
}
```

| Key | Meaning |
| --- | --- |
| `name` | Shot identifier and output filename suffix. |
| `label` | Small animated label at the top-left of the shot. |
| `selector` | On a `screenshot` step, the element to focus/measure. |
| `focusSelector` | On `capture: true` steps, the element to focus after the action. Falls back to the action's `selector`. |
| `motion` | `zoom`, `pan`, `spotlight`, `rise`, or `none`. Default: `zoom` when a focus box exists, otherwise `none`. |
| `zoom` | `{ "scale": 1.35, "durationMs": 800 }`. Use `null` to disable zoom. |
| `durationMs` | How long this shot occupies the shot clock. Default: `flow.shotDurationMs` or `--shot-duration-ms` (2200ms). |
| `holdMs` | Extra logical time before this shot, for staged action timing. |
| `type: "wait"` | Its `ms` also advances the shot clock. |

`sync.mjs` scales every shot and event to `max(shot clock, audio + padding)`. Narration therefore controls the final pacing; no shot timing math is needed by hand.

## Motion vocabulary

- `zoom`: eases into the selected element's bounding box.
- `pan`: eases into the box while drifting horizontally from the side.
- `spotlight`: dims the surrounding UI and draws a soft ring around the box.
- `rise`: lifts the screenshot upward with a slight scale, good for section reveals.
- `none`: crossfade only.

All modes keep the original screenshot pixels. The ring, shade, label, and cursor are overlay layers.

## Capture rules

- Capture each **state** you want to animate: closed nav, open dropdown, filled form, success toast. Raw hover/loading transitions are not captured unless you add a step for them.
- Keep `viewport` identical between capture and render. Use a demo account and the same `deviceScaleFactor` as the target composition.
- Prefer viewport screenshots over full-page screenshots when using `bbox` zoom; bbox coordinates are viewport-relative.
- Put redaction rules in `flow.json` under `redaction`. They run before any screenshot.
- For authenticated apps, reuse `.auth/state.json` from `auth.mjs`; do not automate Google, OTP, or passkey login.

## Difference from video mode

| | Video mode | Shots mode |
| --- | --- | --- |
| Source | `scene.webm` recording | `scene-*.png` screenshots |
| Timing | Real elapsed actions | Shot clock scaled to narration |
| Camera | `ZoomViewport` on video | `ShotScene` per shot |
| Best for | Faithful click-by-click walkthrough | SaaS/product demo with designed motion |

See `examples/flow-saas-demo.json` for a complete flow.

# auto-tutorial-video

Portable Agent Skill that turns a URL and a UI flow into a narrated tutorial MP4. The skill folder can be symlinked into `.agents/skills/` or `.claude/skills/` without modification.

## Install

```sh
npm install
npm install --prefix assets/remotion-template
sh scripts/install.sh --project-root /path/to/your/project
```

`npm install` adds Playwright to the skill root. Run `npx playwright install chromium` once if the browser binary is missing. `install.sh` links the skill into `.agents/skills/auto-tutorial-video` and `.claude/skills/auto-tutorial-video`.

`auth.mjs` launches the real Chrome installed on the OS. In containers or Linux builds with restricted user namespaces, pass `--no-sandbox`.

## Pipeline

```sh
node scripts/auth.mjs --url "<login-url>" --target-origin "<app-origin>"
node scripts/record.mjs --flow examples/flow.json --state .auth/state.json --out-dir captures
node scripts/tts.mjs --story examples/storyboard.json --provider silent --out-dir audio
node scripts/sync.mjs --recording captures/recording.json --audio audio/audio.json --out timeline.json
node scripts/render.mjs --timeline timeline.json --out out/tutorial.mp4
```

For a SaaS-style product demo, add `--mode shots` to `record.mjs`. It captures real full-viewport PNGs instead of video, then Remotion adds zoom, spotlight, crossfade, and cursor motion while keeping the UI pixels identical. See `references/saas-demo-mode.md` and `examples/flow-saas-demo.json`.

Every CLI prints JSON on stdout and progress on stderr. Run any script with `--help` for its options.

| Script | Role |
| --- | --- |
| `auth.mjs` | Real Chrome SSO handoff via CDP, exports Playwright storage state |
| `record.mjs` | Playwright video or screenshot capture, event coordinates, bounding boxes, PII blur |
| `tts.mjs` | Per-scene audio with measured durations (silent, OpenAI, ElevenLabs, local) |
| `sync.mjs` | Pacing math and `timeline.json` as single source of truth |
| `render.mjs` | Remotion render, Studio preview, vertical/GIF/SRT export |

Schemas and step types are in `references/timeline-schema.md`. TTS setup is in `references/tts-providers.md`. SaaS-style motion is in `references/saas-demo-mode.md`.

## Demo

`videos/public-demo.mp4` is a 21-second sample generated with `--mode shots` from public SitusBisnis pages. It uses silent narration; swap in an ElevenLabs voice with `tts.mjs` to regenerate it with speech.

## Revision shortcuts

- Change one narration line in `timeline.json`, then run `tts.mjs --timeline timeline.json --scene scene-02`, `sync.mjs`, and `render.mjs`.
- Re-record one UI segment with `record.mjs --flow flow.json --scene scene-02`, then re-run `sync.mjs` and `render.mjs`. Add `--mode shots` for the animated screenshot workflow.
- Swap a shot's camera move by editing `motion` or `zoom` in `timeline.json`; no browser is needed.
- Generate subtitles only with `render.mjs --timeline timeline.json --format srt`.

## Security

`.auth/` and `.env` are gitignored and never read into LLM context. Use a demo account for recordings. Redaction rules live in `flow.json` under `redaction` and are injected into the page before any frame is captured.

## License note

The skill scripts are original. Remotion is free for individuals and companies with up to three employees; larger organizations require a commercial Remotion license. Review the license before production use.

# auto-tutorial-video

[![CI](https://github.com/rasyiqism/auto-tutorial-video/actions/workflows/ci.yml/badge.svg)](https://github.com/rasyiqism/auto-tutorial-video/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Portable Agent Skill that turns a URL and a UI flow into a narrated tutorial MP4. Playwright captures the browser, TTS generates narration per scene, and Remotion edits the result. The folder can be symlinked into `.agents/skills/` or `.claude/skills/` without modification.

## Contents

- [Requirements](#requirements)
- [Install](#install)
- [Pipeline](#pipeline)
- [SaaS demo mode](#saas-demo-mode)
- [Demo](#demo)
- [Repository layout](#repository-layout)
- [Security](#security)
- [Contributing](#contributing)
- [License](#license)

## Requirements

- Node.js 18 or newer
- npm
- Chrome or Chromium for the manual SSO handoff
- `ffmpeg` and `ffprobe` for media probes and subtitle helpers
- Optional: Python with `edge-tts` for the `edge` provider

## Install

```sh
npm install
npm install --prefix assets/remotion-template
npx playwright install chromium
sh scripts/install.sh --project-root /path/to/your/project
```

`install.sh` links the skill into `.agents/skills/auto-tutorial-video` and `.claude/skills/auto-tutorial-video`. `auth.mjs` launches the real Chrome installed on the OS. In containers or Linux builds with restricted user namespaces, pass `--no-sandbox`.

## Pipeline

```sh
node scripts/auth.mjs --url "<login-url>" --target-origin "<app-origin>" --success-path /dashboard
node scripts/record.mjs --flow examples/flow.json --state .auth/state.json --out-dir captures
node scripts/tts.mjs --story examples/storyboard.json --provider silent --out-dir audio
node scripts/sync.mjs --recording captures/recording.json --audio audio/audio.json --out timeline.json
node scripts/render.mjs --timeline timeline.json --out out/tutorial.mp4
```

For a public site, skip `auth.mjs` and omit `--state`. Use `--success-path` when login and the app share one origin, as with SitusBisnis `/dashboard`.

Every CLI prints JSON on stdout and progress on stderr. Run any script with `--help` for its options.

| Script | Role |
| --- | --- |
| `auth.mjs` | Real Chrome SSO handoff via CDP, exports Playwright storage state |
| `record.mjs` | Playwright video or screenshot capture, event coordinates, bounding boxes, PII blur |
| `tts.mjs` | Per-scene audio with measured durations (`silent`, OpenAI, ElevenLabs, edge, local) |
| `sync.mjs` | Pacing math and `timeline.json` as single source of truth |
| `render.mjs` | Remotion render, Studio preview, vertical/GIF/SRT export (GIF uses gif codec) |

Schemas and step types are in `references/timeline-schema.md`. TTS setup is in `references/tts-providers.md`.

## SaaS demo mode

Add `--mode shots` to `record.mjs` for real UI screenshots with designed camera motion. Mark states with `screenshot` steps or `capture: true`. Remotion adds zoom, pan, spotlight, rise, crossfade, labels, and a synthetic cursor while the captured pixels stay identical.

```sh
node scripts/record.mjs --flow examples/flow-saas-demo.json --mode shots --out-dir captures
```

Full step keys and motion choices are in `references/saas-demo-mode.md`.

## Demo

`videos/public-demo.mp4` is a 21-second sample generated with `--mode shots` from public SitusBisnis pages. It uses silent narration. Run `tts.mjs` with an ElevenLabs voice and repeat `sync.mjs` plus `render.mjs` to regenerate it with speech.

## Revision shortcuts

- Change one narration line in `timeline.json`, then run `tts.mjs --timeline timeline.json --scene scene-02`, `sync.mjs`, and `render.mjs`.
- Re-record one UI segment with `record.mjs --flow flow.json --scene scene-02`, then re-run `sync.mjs` and `render.mjs`.
- Swap a shot's camera move by editing `motion` or `zoom` in `timeline.json`. No browser is needed.
- Generate subtitles only with `render.mjs --timeline timeline.json --format srt`.

## Repository layout

| Path | Purpose |
| --- | --- |
| `SKILL.md` | Agent instructions and phase checklist |
| `scripts/` | Capture, auth, TTS, sync, and render CLIs |
| `scripts/lib/` | Shared helpers for CLI, media, captions, paths, and redaction |
| `assets/remotion-template/` | Remotion compositions for video and shots mode |
| `references/` | Timeline schema, TTS providers, and SaaS demo mode |
| `examples/` | Ready-to-copy flows and storyboards |
| `videos/` | Rendered sample output |
| `docs/` | Architecture and troubleshooting notes |

## Security

`.auth/`, `.env`, and `.env.*` are gitignored. Credentials are never read into LLM context. Use a demo account for recordings, and place redaction rules under `redaction` in `flow.json` before any frame is captured. Manual SSO stays in a real Chrome window; the skill does not automate Google, OTP, passkey, or 2FA input. Report vulnerabilities privately as described in `SECURITY.md`.

## Contributing

Read `CONTRIBUTING.md` before opening a pull request. Behavioral changes need updated docs and at least one dry-run command in the PR description. By participating you agree to `CODE_OF_CONDUCT.md`.

## License

Scripts and documentation are MIT licensed. See `LICENSE`.

Remotion is free for individuals and companies with up to three employees. Larger organizations need a commercial Remotion license. Check that license before production use.

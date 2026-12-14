# Contributing

Thanks for helping improve `auto-tutorial-video`. The goal is to keep the skill portable: plain Markdown instructions, black-box CLIs, and no vendor-specific hooks.

## Development setup

Requirements:

- Node.js 18 or newer
- npm
- Chrome/Chromium for the SSO handoff
- `ffprobe` and `ffmpeg` for media probing and subtitle/render helpers
- Optional: Python with `edge-tts` if you want the `edge` TTS provider

```sh
npm ci
npm ci --prefix assets/remotion-template
npx playwright install chromium
```

The skill can be symlinked into an agent without modification:

```sh
sh scripts/install.sh --project-root /path/to/your/project
```

## Checks before a pull request

```sh
npm run check
npm test
node scripts/record.mjs --flow examples/flow.json --dry-run
node scripts/record.mjs --flow examples/flow-saas-demo.json --dry-run
node scripts/tts.mjs --story examples/storyboard.json --dry-run
cd assets/remotion-template && npx tsc --noEmit
```

All CLIs must keep two properties:

1. `--help` prints usage.
2. Structured JSON goes to stdout; progress and logs go to stderr.

Never print cookies, tokens, `.auth/state.json`, or `.env` contents.

## Architecture

See `docs/architecture.md`. In short: `flow.json` and `storyboard.json` feed `record.mjs` and `tts.mjs`; `sync.mjs` produces `timeline.json`; `render.mjs` stages assets and renders with Remotion. `timeline.json` is the contract between capture and render.

## Common changes

### Add a capture step

1. Add the step handler in `scripts/record.mjs`.
2. Log coordinates and `bbox` when the step targets an element.
3. Document the step in `references/timeline-schema.md`.
4. Add a small example to `examples/`.

### Add a TTS provider

1. Add the provider branch in `scripts/tts.mjs`.
2. Keep API keys in environment variables only.
3. Measure the real output duration and write it to `audio.json`.
4. Document setup in `references/tts-providers.md`.

### Change Remotion motion

1. Edit components under `assets/remotion-template/src/`.
2. Keep types in `src/types.ts` in sync with `sync.mjs`.
3. Run `npx tsc --noEmit` inside the template.
4. Render one scene with `render.mjs --preview` before opening a PR.

## Commits and pull requests

Use Conventional Commits where practical: `feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`.

A good PR includes:

- what changed and why
- the commands you ran
- a screenshot or short clip for visual changes
- updated docs when behavior or schemas change
- no secrets, cookies, or raw captures

## Reporting bugs

Use the bug report template. Redact URLs, emails, tokens, and customer data before pasting logs. For sensitive issues, follow `SECURITY.md` instead of opening a public issue.

By participating you agree to follow `CODE_OF_CONDUCT.md`.

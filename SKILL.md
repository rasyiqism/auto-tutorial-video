---
name: auto-tutorial-video
description: Create a narrated product walkthrough video from a URL and a list of UI steps. Records Playwright video, handles SSO handoff, generates TTS, syncs a timeline, and renders an edited MP4 with Remotion. Use when asked for a tutorial video, onboarding walkthrough, screen demo, GIF, or subtitle file from a web app.
---

# Auto Tutorial Video

Turn a URL plus a short UI flow into a polished MP4. All work runs locally. Never read `.auth/state.json` or `.env` contents; pass only file paths to scripts.

## Decision tree

- User only wants an SRT from an existing timeline → `render.mjs --format srt`.
- User wants to tweak narration text → edit `timeline.json`, run `tts.mjs --timeline timeline.json --scene <id>`, then `sync.mjs`, then `render.mjs`.
- UI changed in one step → `record.mjs --flow flow.json --scene <id>`, then `sync.mjs`, then `render.mjs`.
- User wants an After Effects/SaaS product demo with the real UI but designed camera motion → use screenshot mode: `record.mjs --mode shots` with `screenshot` steps or `capture: true`, then `sync.mjs`, then `render.mjs`.
- Site needs login → `auth.mjs` first; tell the user to finish SSO in the Chrome window that opens, then wait for the returned state file.
- Everything else → run the four phases below.

## Phase 1: Intake, SSO handoff, scouting

1. Ask for the target URL, the exact steps, and the output language/voice.
2. If `.auth/state.json` is missing or the site redirects to login, run:

```sh
node scripts/auth.mjs \
  --url "<login-url>" \
  --target-origin "<app-origin>" \
  --success-path '<post-login-path>' \
  --state .auth/state.json
```

`--success-path` is required when the login page lives on the same origin as the app (for example `/dashboard`); otherwise the CLI would treat the login page itself as a successful login.

Before running it, tell the user explicitly:

> "A real Chrome window will open. Please finish the login there (Google, 2FA, OTP, passkey, or password). I will wait and take control automatically once the page redirects to `<post-login-path>`. I will not see your credentials."

Then wait for the JSON result. Never print cookies or localStorage. If it returns `AUTH_TIMEOUT`, ask the user whether the redirect completed and what the final URL was, then retry with the corrected `--success-path`.

3. Write `flow.json` (see `references/timeline-schema.md` for the step format). Scout read-only: navigate, inspect selectors, do not submit data-changing forms.

## Phase 2: Storyboard checkpoint

Show the user a short list of scenes with titles and narration. Wait for confirmation before recording any step that mutates data.

## Phase 3: Capture and audio

```sh
node scripts/record.mjs --flow flow.json --state .auth/state.json --out-dir captures
node scripts/tts.mjs --story storyboard.json --out-dir audio --provider silent
```

For a SaaS-style demo where the UI stays pixel-identical but the camera work is animated, add `--mode shots` and mark the states to capture with `screenshot` steps or `capture: true`. The screenshot is real; the zoom, spotlight, crossfade, and cursor are added in Remotion. Full step keys and motion choices: `references/saas-demo-mode.md`.

Use `--provider openai` with `OPENAI_API_KEY`, or `--provider elevenlabs --voice <id>` with `ELEVENLABS_API_KEY`. `silent` is the offline default for layout checks. Provider details: `references/tts-providers.md`.

If recording reports `AUTH_EXPIRED`, go back to Phase 1.

## Phase 4: Sync and render

```sh
node scripts/sync.mjs --recording captures/recording.json --audio audio/audio.json --out timeline.json
node scripts/render.mjs --timeline timeline.json --out out/tutorial.mp4
```

Useful variants: `--preview` for Remotion Studio, `--format vertical` for 9:16, `--format gif` for README embeds (GIF output), `--format srt` for subtitles.

## Rules

- Every script prints structured JSON on stdout and progress on stderr. Check `ok` before continuing.
- `--help` works on every CLI. Prefer it over reading source.
- In shots mode, capture every UI state you want to animate; do not invent loading or hover transitions between screenshots.
- Keep `.auth/`, `.env`, and raw captures out of the final output directory.
- Remotion licensing: free for individuals and companies with up to 3 employees; larger companies need a commercial license. Mention this when handing off.

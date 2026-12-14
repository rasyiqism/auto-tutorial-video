# Troubleshooting

## CLI errors

| Error | Cause | Fix |
| --- | --- | --- |
| `AUTH_TIMEOUT` | The browser did not reach `--success-path` in time. | Confirm the manual login finished, then rerun `auth.mjs` with the correct `--success-path`. |
| `AUTH_EXPIRED` | Recording was redirected to a login page. | Rerun `auth.mjs` and pass the fresh `.auth/state.json`. |
| `DEPENDENCY_MISSING` | Playwright or Remotion is not installed. | Run `npm ci` and `npm ci --prefix assets/remotion-template`, then `npx playwright install chromium`. |
| `ASSET_MISSING` | A path in `timeline.json` cannot be resolved. | Re-run `sync.mjs`; keep clip/audio/shot paths relative to the timeline directory. |
| `NO_SCENES` | `--scene` did not match any scene id. | Check ids in `flow.json` or `storyboard.json`. |
| `ASSERTION_FAILED` | A page URL did not match `urlIncludes`. | Confirm the redirect and update the expected substring. |

## Recording and auth

- **The site opens in English.** Some apps choose locale from browser settings. Set the desired locale in Chrome before the handoff, or navigate to the `/en`/`id` variant explicitly in `flow.json`.
- **Login looks successful but the CLI keeps waiting.** The login page and app may share an origin. Pass a post-login path such as `--success-path '/dashboard'`.
- **A click times out.** Use a more specific selector, or set `"waitVisible": false` when the element is present but hidden until interaction.
- **A dropdown/loading transition is missing.** Shots mode captures states, not transitions. Add a step that captures the intermediate state.

## Audio

- **Voice sounds robotic.** Prefer a native neural voice. `elevenlabs` with `eleven_v3` and lower stability usually sounds better than older models; `edge` with `id-ID-GadisNeural` or `id-ID-ArdiNeural` is a free native Indonesian alternative.
- **`missing_permissions` from ElevenLabs.** The key cannot call the requested endpoint. Grant the required scope or use a key with TTS access; voice listing needs `voices_read`.
- **`invalid_api_key`.** Make sure you are using the secret key (`sk_...`), not a key ID.
- **Narration and visuals drift.** Re-run `sync.mjs` after any TTS change so shot and event times are scaled again.

## Rendering

- **Blank frames between shots.** Keep `durationMs` positive and re-run `sync.mjs`. `ShotScene` holds the active shot until the next one starts.
- **Stale screenshots after editing a flow.** Re-run `record.mjs` for the affected scene, then `sync.mjs` and `render.mjs`.
- **`Cannot find module './timeline.generated.json'` in Remotion Studio.** The generated timeline has not been staged yet. Run `node scripts/render.mjs --timeline timeline.json --preview`. `render.mjs` creates the file; `tsc --noEmit` does not need it.
- **GIF output is unexpectedly large.** GIF render uses the gif codec and samples every 2nd frame by default. Reduce scene length/viewport or render MP4 for final delivery.
- **Remotion cannot find an asset.** Delete `assets/remotion-template/public/assets/` and re-run `render.mjs`.
- **Vertical output looks small.** The horizontal screenshot is fitted into the upper stage of the 9:16 composition by design. Use a dedicated vertical flow for a true portrait UI.

## Quota and external state

Some apps enforce plan limits. If publishing a demo product fails because of a quota, do not retry repeatedly; use an existing published item or a demo account. The skill does not delete external data it did not create.

For anything sensitive, read `SECURITY.md` before sharing logs.

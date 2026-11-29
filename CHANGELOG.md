# Changelog

All notable changes to this project are documented in this file. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Initial open-source repository metadata: `LICENSE`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, GitHub issue templates, and CI.
- Architecture and troubleshooting guides under `docs/`.
- JSON module declaration so a fresh clone typechecks before `render.mjs` stages `timeline.generated.json`.

### Fixed

- Dependabot no longer opens unsupported major upgrades for React, TypeScript, or GitHub Actions in the Remotion template.

## [0.1.0] - 2026-11-29

### Added

- Four-phase pipeline: intake/SSO handoff, storyboard checkpoint, capture and audio, sync and render.
- `auth.mjs`: real Chrome/CDP SSO handoff that exports a Playwright storage state.
- `record.mjs`: Playwright video capture with coordinates, bounding boxes, assertions, and PII blur.
- `tts.mjs`: per-scene audio with measured durations for `silent`, `openai`, `elevenlabs`, `edge`, and `local` providers.
- `sync.mjs`: pacing math and `timeline.json` as the single source of truth.
- `render.mjs`: Remotion render, Studio preview, vertical, GIF, and SRT export.
- SaaS demo mode: `--mode shots` captures real UI screenshots and Remotion animates them with zoom, pan, spotlight, rise, crossfade, labels, and a synthetic cursor.
- Structured JSON output and `--help` on every CLI.
- Example flows, storyboards, and a 21-second public-page demo at `videos/public-demo.mp4`.
- Remotion license note and local-only security guidance.

[Unreleased]: https://github.com/rasyiqism/auto-tutorial-video/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/rasyiqism/auto-tutorial-video/releases/tag/v0.1.0

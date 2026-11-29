# Security policy

## Supported versions

| Version | Supported |
| --- | --- |
| `main` (latest) | Yes |
| Older commits | No |

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting:

<https://github.com/rasyiqism/auto-tutorial-video/security/advisories/new>

Include:

- affected file or CLI
- reproduction steps with a redacted `flow.json` if relevant
- impact and suggested fix, if you have one
- your environment (OS, Node version, browser version)

Please do not open a public issue for an unpatched vulnerability.

## Secrets policy

This project deliberately keeps credentials out of the repository:

- `.auth/` and `.env*` are gitignored and must never be committed.
- API keys are read from environment variables only: `OPENAI_API_KEY`, `ELEVENLABS_API_KEY` / `XI_API_KEY`, `EDGE_TTS_PYTHON`.
- Scripts must never log cookies, localStorage, tokens, or key values.
- SSO handoff is performed by the user in a real Chrome window; the skill does not automate Google, OTP, or passkey credentials.

If a key is exposed, rotate it immediately in the provider dashboard. Redact it from any pasted log or recording before filing an issue.

## Data handling

Recording and rendering run locally. When capturing authenticated apps, use a demo account and add redaction rules under `redaction` in `flow.json` before capturing any frame.

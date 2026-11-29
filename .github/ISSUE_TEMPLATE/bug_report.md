---
name: Bug report
about: Report a broken CLI, capture, or render flow
title: "fix: "
labels: bug
assignees: ""
---

## What happened

Describe what you ran and what went wrong. Redact URLs, emails, tokens, and customer data.

## Command

```sh
node scripts/record.mjs --flow examples/flow.json --dry-run
```

## Expected behavior

What did you expect to happen?

## Actual output

Paste the JSON from stdout and any stderr logs. Remove cookies and paths to `.auth/state.json`.

## Environment

- OS:
- Node version:
- Playwright version:
- Remotion version:
- Browser version:

## Checklist

- [ ] I ran `npm run check`.
- [ ] I tried the same flow with `--dry-run` where possible.
- [ ] I read `docs/troubleshooting.md`.

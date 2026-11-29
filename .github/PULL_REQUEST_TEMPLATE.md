## What changed

Describe the change in a few sentences.

## Why

Link the issue or explain the problem this solves.

## Verification

```sh
npm run check
node scripts/record.mjs --flow examples/flow.json --dry-run
node scripts/record.mjs --flow examples/flow-saas-demo.json --dry-run
node scripts/tts.mjs --story examples/storyboard.json --dry-run
cd assets/remotion-template && npx tsc --noEmit
```

## Checklist

- [ ] Documentation updated when behavior or schemas changed
- [ ] No secrets, cookies, raw captures, or `.auth/` files included
- [ ] Screenshot or short clip attached for visual changes
- [ ] Commit messages follow Conventional Commits where practical

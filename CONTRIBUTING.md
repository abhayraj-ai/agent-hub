# Contributing to Agent Hub

Thanks for your interest! Issues and pull requests are welcome.

## Getting set up

```bash
npm ci
cp .env.example .env.local   # fill in your own tokens
npm run dev
```

## Before you open a pull request

Run the same checks CI runs:

```bash
npm run lint
npm run typecheck
npm test
npm run schema:check
npm run registry:check
npm run build
```

## Registering a capability

Follow [docs/adding-a-capability.md](docs/adding-a-capability.md). In the PR, say what each tool's `sideEffects` is and why: that field decides which calls run without asking the user.

## Changing the manifest schema

Edit `src/lib/manifest.ts`, run `npm run schema:generate`, and keep changes backwards compatible within `schemaVersion: 1`. A breaking change needs a new schema version and a migration note.

## Workflow

1. Open an issue first for anything larger than a small fix.
2. Branch from `main` (for example `feat/short-description`).
3. Keep each PR focused, with tests and docs alongside the code.
4. Make sure CI is green and fill in the pull request template.

## Security

Follow [SECURITY.md](SECURITY.md) and do not open a public issue for security problems.

## License

By contributing, you agree that your contributions are licensed under PolyForm Noncommercial 1.0.0.

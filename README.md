# Care4Mind

The new care4mind.org: a portal for Indian psychology that links Concepts, traditional texts, References and Questionnaires. It replaces the current WordPress site.

- Why and what: [docs/project-brief.md](docs/project-brief.md). Decisions: [docs/adr/](docs/adr/).
- Repository instructions are in [AGENTS.md](AGENTS.md) and [CLAUDE.md](CLAUDE.md).

## Run it

Node 26 and the pnpm version pinned in `package.json`. CI and Vercel run Node 26, and pnpm fetches it for the project's scripts even where the system Node is older.

```bash
pnpm install
pnpm dev                            # http://localhost:3000
pnpm check                          # lint, types, unit tests and the production build
```

`main` deploys production on Vercel; branch previews are off (`vercel.json`). Every page tells search engines not to index it until launch.

See [WorkOS AuthKit setup](docs/login-and-bot-protection.md) for login configuration.

## Checks

`pnpm check` is the one signal that a change is done: it writes the content registry, then runs lint, format, types, the unit tests and the production build. On pull requests and pushes to `main`, CI runs `pnpm audit` (`--prod --audit-level moderate`), `pnpm check`, the browser tests (sharded Chromium across widths and as phones, a Pixel 7 upright and sideways and a Galaxy S9 and S24, reflow, reduced motion, HTTP crawler and redirects, CPU-throttled latency, Firefox, WebKit with an iPhone 15 upright and sideways, every feature off, and `pnpm check:e2e:off`), and Lighthouse (`pnpm lhci`), gated by one check named `ci`. Vercel holds production until `ci` passes on `main`. Run locally, `pnpm lint` and `pnpm format:check` cache their results in `node_modules/.cache/`, so a repeat run skips unchanged files.

`pnpm check:e2e` runs the browser tests against the build `pnpm check` made. When login is on, tests use a local WorkOS AuthKit stand-in on `E2E_PORT + 1`. `E2E_PORT` picks the site port (default 3100), `E2E_WORKERS` limits the workers (default 4), `E2E_RETRIES` sets the retries, and `E2E_REUSE=1` tests a server already on the port. `E2E_ONLY=concept,questionnaire` runs only those spec files.

`pnpm check:e2e:off` builds the site with login disabled and runs the browser tests for that mode. It leaves that build in `.next`, so run `pnpm check` afterwards before other browser tests.

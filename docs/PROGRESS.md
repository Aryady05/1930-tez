# Progress

## Done

- M0: npm workspaces, strict TypeScript, shared schemas/types/constants, `.env.example`, secret guard, Docker/Compose, CI workflow.
- M1: deterministic UTR rules, number normalizer, bank lookup, deadlines, NCRP sanitizer, RBI letter, undo; atomic JSON store; fallback extractor; Fastify routes.
- M2: server-only Gemini structured-output pipeline with zod validation, model-specific thinking config, timeout/retry and key-less fallback.
- M3: voice/dictation input, SMS paste, 4 sample chips, demo/reset, teleprompter, UTR editor, ack gate, NCRP/RBI output, print dossier, undo, TTS/mic.
- M4: civic dispatch design, PWA shell/icons/self-hosted fonts, responsive 360px layout, accessibility refinements, axe test.
- M5 docs: README, architecture, decisions, API, acceptance map, demo script, and desktop/mobile screenshots.
- Current package/API docs verified; `gemini-3.8-flash` selected because the requested 2.5 Flash model is deprecated.

## Verification evidence (Windows + Docker Desktop, key-less)

- `npm run build` — passed.
- `npm run typecheck` — passed for shared, server, web.
- `npm run lint` — passed.
- `npm test` — passed: 24 shared unit tests + 12 Fastify/API tests.
- `npm run test:e2e -- --retries=0` — passed: 6 Playwright acceptance tests, including axe, speech-synthesis call, and 360px reflow.
- Same 6 Playwright/axe tests passed against the running Compose stack at `http://localhost:8080`.
- `docker compose build` / `docker compose up --build -d` — passed without `.env` or API keys.
- Compose healthcheck — `healthy`; `/api/health` reports `llm_mode: fallback`, `keys_missing: ["GEMINI_API_KEY"]`.
- `/`, `/manifest.webmanifest`, and `/icons/icon-192.png` — HTTP 200.
- Compose demo checks: HDFC 2-debit case totals ₹68,500 with one invalid UTR; high-value ₹12,50,000 shows e-Zero FIR; reset/reload works.
- Persistence: loaded a demo, restarted the Compose service, and verified the same case ID/data remained.
- Runtime is non-root (`uid=1000(node)`); `/data` writable; one service/port and one named volume.
- `npm audit --omit=dev` — zero production vulnerabilities.
- Full `npm audit` — 4 moderate findings in Workbox build-time `glob` chain; documented in `docs/DECISIONS.md`.

## Not verified / remaining release items

- Live Gemini request: no `.env` or `GEMINI_API_KEY` was present. User can add an untracked `.env` for optional live testing.
- Clean clone from GitHub and push/tag: repo target is `https://github.com/Aryady05/1930-tez.git`, but this working directory has no `.git`. The only authorized git-release agent could not complete because subagent usage was exhausted. Source is ready locally; it has not been committed or pushed.
- CI workflow has not run on GitHub. Clean-clone Docker behavior was verified locally through `npm ci` in the Docker builder and a no-key Compose run.
- macOS/Apple Silicon build not run; Docker uses a pinned multi-arch Node 22 slim base and optional platform-specific build binaries.
- Speech synthesis was asserted through a browser API call; audible output and microphone permissions still need a manual device/browser check.

## Known limitations

- No accounts, cloud sync, OCR, direct bank/police APIs, or filing on the user's behalf.
- Bank helplines are convenience lookups; users are instructed to confirm via official bank apps/sites.
- Regulatory deadline calendar skips weekends but has no public-holiday calendar; assumptions are frozen in `docs/DECISIONS.md`.
- The key-less extractor is deterministic regex/normalization, not a replacement for careful review; verify every UTR and amount.

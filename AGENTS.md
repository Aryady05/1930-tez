# AGENTS.md — 1930-Tez working agreement

> Read this file and `docs/PROGRESS.md` before doing any work.

## Product

1930-Tez is a voice-first Hinglish PWA for the first 60 minutes (“golden hour”) after a
financial cybercrime in India. It turns panicked speech and raw bank SMS alerts into:
a 1930 call teleprompter, a verified 12-digit UTR readback, NCRP copy blocks, and an
RBI zero-liability dispute dossier.

The judge path is: clone → `docker compose up --build` → open `http://localhost:8080`
→ demo works with **no API keys**.

## Non-negotiables

1. `main` is always runnable.
2. The app works in key-less mode. Missing `GEMINI_API_KEY` shows a banner and uses
   `fallbackExtractor.ts`; it never crashes.
3. The server is the source of truth. `localStorage` is only an offline read cache.
4. The Gemini key is server-only. Never create a `VITE_` secret. Never commit `.env`.
5. Deterministic math (UTRs, deadlines, e-Zero FIR, sanitization, bank lookup, undo)
   lives in `packages/shared/src/fraudRulesEngine.ts`. Never ask an LLM to compute it.
6. No accounts, multi-user, cloud sync, OCR, direct police/bank APIs, push, or payments.
7. No real personal data in fixtures. Use fictional names, `9999900000`, `@example` /
   `@okaxis` handles.
8. Strict TypeScript. No `any`, no non-null assertions unless structurally unavoidable
   and documented. `exactOptionalPropertyTypes` is on.
9. The web app uses Tailwind utility classes. The only authored CSS file is
   `apps/web/src/index.css` (Tailwind import, `@theme` tokens, print rules).
10. Print dossier must work from the browser. All interactive controls must be
    keyboard-accessible with visible focus and ≥56 px targets.

## Directory ownership

| Area | Owner | Paths |
| --- | --- | --- |
| Contract + docs | architect | `AGENTS.md`, `docs/*.md`, API contract |
| Deterministic engine | engine | `packages/shared/**` |
| API + Gemini + store | backend | `apps/server/**` |
| Visual design + review | designer | design review, `docs/DESIGN.md`, PWA icons |
| Web UI | frontend | `apps/web/**` |
| Container + CI | devops | `Dockerfile`, `docker-compose.yml`, `.github/**`, `.dockerignore`, `.gitattributes` |
| Tests | qa | `tests/**`, `playwright.config.ts`, accessibility tests |
| Security review | reviewer | read-only review; reports findings |
| Git writes | git-release | all `git` write commands |

Cross-cutting edits go through the orchestrator. Do not edit another owner’s files.

## API contract

Frozen in `docs/API.md` and `packages/shared/src/schemas.ts`. Do not change a route,
field name, or nullability without an orchestrator decision.

## Commands

```bash
npm install
npm run build
npm run typecheck
npm run lint
npm test
npm run test:e2e
docker compose up --build
```

## Definition of done for a task

- Typecheck, lint, and relevant tests pass.
- Key-less path is exercised.
- No secret, raw personal data, or generated artifact is staged.
- `docs/PROGRESS.md` updated by the orchestrator.
- Report exactly what changed and what could not be verified.

## Git protocol

Only `git-release` runs git write commands. Conventional Commits. Never force-push.
Push after typecheck + lint + affected tests; tag milestones. If a secret was ever
committed, stop and alert the user immediately.

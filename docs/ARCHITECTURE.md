# Architecture — 1930-Tez

## Runtime

One Docker container, one HTTP port (`8080` by default), one named volume at `/data`.

```
Browser PWA (React/Vite)
        │ same-origin fetch
        ▼
Fastify server ──► deterministic shared engine
        │                 (UTRs, RBI dates, e-Zero FIR, bank lookup, sanitizer)
        ├──► JSON store (/data/state.json, atomic rename)
        └──► Gemini (server-only, optional)
```

## Monorepo

- `packages/shared` — zod schemas, types, constants, deterministic engine. Built to
  `dist/` and consumed by both apps. No browser or Node-only APIs.
- `apps/server` — Fastify. Routes in `src/routes.ts`, extractors in `src/lib/`,
  atomic JSON store in `src/store.ts`. Serves the built web app and SPA fallback.
- `apps/web` — React 19 + Vite + Tailwind v4. Single page, two workflow phases,
  speech hooks, PWA.

## Two-phase workflow

```
INTAKE (voice or SMS)
  → extraction (Gemini, fallback in key-less mode, mock in tests)
  → zod validation
  → deterministic UTR integrity + deadlines + bank desk
  → Phase 1: 1930 teleprompter + 4-digit UTR verifier + ack gate
  → 14-digit 1930 ack recorded
  → Phase 2: NCRP sanitized blocks + RBI letter + print dossier
```

## Modes

- `LLM_MODE=auto` (default): Gemini if key present, deterministic fallback if not.
- `LLM_MODE=gemini`: require Gemini; on failure return a clear error and fall back.
- `LLM_MODE=fallback`: never call Gemini.
- `LLM_MODE=mock`: deterministic test mode; no network.

`/api/health` always reports `llm_mode` and `keys_missing`.

## Data

`/data/state.json` contains the current case and a single undo snapshot. Writes are
serialized and atomic (write temp file + rename). The container restarts retain data.

Undo: capture the previous state before any mutation; valid for 10 s by server clock.
After expiry the undo endpoint returns `409 UNDO_EXPIRED` and the UI hides the button.
Only one snapshot exists.

An ack-only case (created by a standalone ack update) unlocks the Phase 2 sections, but
transaction-dependent sections show “no transaction recorded” and export stays disabled
until at least one transaction exists. Manual 12-digit UTR edits clear a conflict flag;
the demo-only override reveals panels but never bypasses the export lock.

## Determinism boundary

LLM output is untrusted data: delimited, schema-constrained, zod-validated. It may
propose UTR digits, but the engine re-validates length and mismatch flags. It never
computes deadlines, eligibility, totals, or sanitization.

## Time

All regulatory math uses `Asia/Kolkata`. Working days are Mon–Fri. The injectable
clock is used in tests. Incident timestamps that are relative or unparseable produce
the safe `active_session` urgency state instead of a false countdown.

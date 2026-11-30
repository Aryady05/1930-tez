# Tasks

## M0 — runnable skeleton

- [x] npm workspaces, strict TS base, shared contract
- [x] Root scripts, ESLint, secret guard, pre-commit hook file
- [x] Dockerfile + compose + `/api/health` + static app build
- [ ] Git init, first commit, push (repo URL known; workspace is not a git repository)

## M1 — deterministic core

- [x] UTR validation, chunking, mismatch summary
- [x] RBI working-day deadlines + 2027 small-value flag + urgency tiers
- [x] e-Zero FIR threshold
- [x] Bank regex lookup
- [x] NCRP sanitizer + copy blocks
- [x] RBI letter
- [x] Undo manager, injectable clock, 10 s expiry tests
- [x] Atomic JSON store
- [x] Key-less fallback extractor
- [x] API routes and tests (including direct ack endpoint)

## M2 — Gemini

- [x] Server-only `@google/genai` pipeline
- [x] Strict JSON schema, zod validation, 8 s timeout, one retry
- [x] Mock-mode tests
- [ ] Live test (no key found in shell or `.env` yet)

## M3 — frontend flows

- [x] Auto-focused Hinglish textarea + SMS paste
- [x] 4 sample chips, demo load/reset
- [x] Phase 1 teleprompter, call/copy, bank desk
- [x] UTR 4-digit tiles, tap-to-edit, TTS, mismatch block
- [x] 14-digit ack gate → Phase 2
- [x] NCRP blocks, RBI letter, print dossier
- [x] Undo countdown, mic, TTS, key-less banner

## M4 — design/accessibility/PWA

- [x] Civic Emergency Dispatch visual system
- [x] ≥56 px controls, 18 px base type, focus rings, 360 px e2e reflow
- [x] axe pass, reduced motion, text-size toggle
- [x] PWA manifest/icons/offline shell

## M5 — release

- [x] README, screenshots, 60-second demo script
- [x] Typecheck/lint/unit/API/e2e/axe gates
- [x] Docker build + key-less Compose health/UI/API/restart smoke test; e2e/axe against Compose
- [ ] Git release/commit/tag/push (workspace has no `.git`; designated release agent unavailable)

# Decisions

## 2026-11-30 — Gemini model

The brief proposed `gemini-2.5-flash`. Google’s current model docs mark it deprecated:
from 1 Dec 2026 requests are rerouted, and it is limited to existing users. The
current stable Flash model is `gemini-3.8-flash`, so this is the default
`GEMINI_MODEL`. The env var still allows any current model.

Because Gemini 3.x replaced `thinkingBudget` with `thinkingLevel`, the server uses
`thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }` for 3.x models and only uses
`thinkingBudget: 0` for 2.5 models. This preserves the low-latency intent while being
valid for the selected model.

## 2026-11-30 — Vite 8 toolchain alignment

The current Vitest 5, Tailwind Vite plugin, and PWA plugin resolve against Vite 8.4.
Keeping a nested Vite 7 in the web workspace caused duplicate Vite plugin types and a
strict TypeScript failure. The project pins Vite 8.4 with `@vitejs/plugin-react` 6.3,
which targets Vite 8. Native binaries are optional platform packages selected by npm;
Docker installs them inside the target container, including arm64/amd64 variants. This
is preferable to running an unsupported mixed Vite graph. `docker compose build` is a
release gate; if a platform binary is missing, use the Vite 7-compatible aligned toolchain.

## 2026-11-30 — Tailwind v4 via `@tailwindcss/vite`

No `tailwind.config.js`, no PostCSS config. Design tokens live in `@theme` in the
single authored CSS file, as required.

## 2026-11-30 — Structured Gemini output

One `generateContent` call per utterance with `responseMimeType: application/json`,
`responseSchema` (OpenAPI subset, no `oneOf`), low temperature, 8 s abort signal, one
retry. The response is zod-validated and then normalized. The LLM may propose numbers
but cannot determine regulatory deadlines or UTR validity.

## 2026-11-30 — Dates and demo time

Regulatory dates are computed from transaction timestamps in `Asia/Kolkata` with a
Mon–Fri working-day calendar. Demo timestamps are generated relative to server time
so the golden-hour urgency band is visible whenever judges load the demo.

## 2026-11-30 — Model-independent demo

`fallbackExtractor.ts` is a first-class extraction path, not a degraded stub. All four
sample chips, the UTR guard, ack unlock, NCRP/RBI output, undo, and print must pass
with no key and with `LLM_MODE=mock`.

## 2026-11-30 — Dependency audit

The production dependency graph passes `npm audit --omit=dev` with zero findings. Full
`npm audit` reports four moderate transitive findings in Workbox's build-only `glob`
chain. The suggested automatic fix downgrades `vite-plugin-pwa` to a Vite 7-only line;
that conflicts with the selected Vite 8 toolchain. Do not apply a forced downgrade
without validating the PWA build and install path. This is a dev-build tool advisory,
not a runtime dependency finding.

## 2026-11-30 — Acceptance conventions (frozen)

These resolve the ambiguities raised in `docs/ACCEPTANCE.md`:

- **Undo:** `POST /api/undo` returns a full `CaseEnvelope`; `409 UNDO_EXPIRED` when the
  snapshot is unavailable. Only one step is stored. The snapshot is persisted with an
  expiry but availability after restart is not required.
- **Ack route:** the 14-digit gate uses deterministic `POST /api/ack`; the utterance
  `ACK_UPDATE` path remains for dictated ack updates. An ack-only case unlocks the Phase
  2 sections, but each section shows “no transaction recorded” and dossier export stays
  disabled until at least one transaction exists.
- **Manual UTR edit:** a valid 12-digit manual entry clears that transaction's
  `source_conflict_flag` and is treated as the human resolution. This is the only way a
  conflict is cleared, and it is explicit.
- **Demo override:** the local demo-only override can reveal Phase 2 panels but never
  enables NCRP copy, print, or dossier export while `dossier_blocked` is true.
- **Working days:** Mon–Fri, no public-holiday calendar, incident day excluded, same IST
  wall-clock time on the deadline day. Fri 27 Nov 2026 18:00 IST → 3wd Wed 2 Dec 2026
  18:00 IST and 10wd Fri 11 Dec 2026 18:00 IST. Saturday incidents start counting on
  Monday. Small-value cap applies to the case total.
- **e-Zero FIR:** strict `>` on the case total: ₹10,00,000 does **not** qualify;
  ₹10,00,001 does.
- **Urgency:** 0–60 min inclusive = golden hour; 61–1,440 min = NCRP window; >1,440 =
  overdue; unparseable/future timestamps = active session.
- **Key-less banner:** shown when `keys_missing` is non-empty and `llm_mode` is not
  `gemini`; the mode chip always mirrors `health.llm_mode`.
- **`now_ist`:** ISO 8601 with the `+05:30` offset.
- **NCRP sanitizer:** `@ # % $` are removed exactly as specified. The original UPI is
  shown outside the copy area with a short note so the sanitized block is not mistaken
  for a corrupt UPI.
- **Raw utterance:** never persisted. The fallback narrative is synthesized from
  extracted fields, never copied verbatim; tests inject a marker and assert it is absent
  from `state.json`.
- **Speech:** acceptance is asserted via a stubbed `speechSynthesis.speak` plus visible
  chunked text. Real audio is a manual browser check. Speech is never required to
  complete a flow.

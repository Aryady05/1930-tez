# 1930-Tez

**Golden-hour calm under panic.** A voice-first Hinglish PWA for Indians who have just
lost money to a UPI scam, phishing link, or fake call.

> Scaler × Wispr Flow — “India Runs on Voice” Hackathon, Round 2 · Civic Services

| Desktop · Phase 1 | Desktop · Phase 2 | Mobile · high-value case |
| --- | --- | --- |
| ![1930-Tez desktop Phase 1](docs/screenshots/desktop-phase1.png) | ![1930-Tez desktop Phase 2](docs/screenshots/desktop-phase2.png) | ![1930-Tez mobile high-value view](docs/screenshots/mobile-high-value.png) |

## The 60-minute problem

In the golden hour after a financial cybercrime, a victim must relay exact 12-digit
UTRs, timestamps, debited accounts, and suspect handles to three disconnected places:
the **1930** helpline, **cybercrime.gov.in (NCRP)**, and their **bank’s fraud desk**.
They are switching between SMS alerts and payment apps with shaking hands. A mistyped
digit or a missed RBI reporting window can cost them the frozen funds and zero-liability
protection.

1930-Tez turns panicked Hinglish speech and raw bank SMS alerts into:

1. **A verified transaction record** with UTR integrity checks and spoken-vs-SMS mismatch
   flags.
2. **A 4-field 1930 call teleprompter** — bank, 12-digit UTR, amount, timestamp — plus
   the bank fraud-desk number and one-tap copy.
3. **4-digit UTR readback** (`6330 — 1849 — 2011`) with single-digit tap-to-edit.
4. **A 14-digit ack gate** that unlocks NCRP copy blocks, an RBI Level-1 dispute letter,
   and a print-ready PDF dossier.
5. **Deterministic RBI deadlines** — 3 working days, 10 working days, the Jan 1 2027
   small-value rule notice, and the >₹10 lakh e-Zero FIR badge.

No accounts. No bank APIs. No cloud sync. One container, one port, no keys required.

## Run in one command

```bash
git clone https://github.com/Aryady05/1930-tez.git
cd 1930-tez
docker compose up --build
```

Open **http://localhost:8080**.

No `.env` is needed. The app starts in offline deterministic mode:

> Gemini key not set. Running in offline deterministic mode.

All four sample chips, the demo, UTR verification, ack unlock, NCRP/RBI copy flows,
undo, speech, and printing work without a key.

### Optional live Gemini

```bash
copy .env.example .env      # Windows
cp .env.example .env        # macOS/Linux
# put GEMINI_API_KEY=... in .env (server-side only, never VITE_)
docker compose up --build
```

`GET /api/health` reports `keys_missing` and `llm_mode`. Missing or invalid keys never
crash the app; extraction falls back deterministically.

## Demo in 20 seconds

1. Click **Load Demo Case**.
2. The HDFC case loads with two debits totaling ₹68,500. One UTR is valid; one is an
   11-digit typo.
3. The red **UTR integrity guard** blocks dossier export. Tap the empty digit slot and
   type the missing digit. The guard turns green.
4. Click **Call 1930** to show the teleprompter, or **UTR Dobara Sunein** for the
   chunked readback.
5. Paste or dictate the ack chip: `1930 pe call ho gaya, ack number 31904567891234 hai`.
6. Phase 2 unlocks: NCRP copy blocks, RBI zero-liability letter, print dossier.
7. Click **Print / Save PDF Dossier**.

Use **Reset** to clear. Use the high-value demo or sample chip 3 to show the e-Zero FIR
badge for a >₹10 lakh case.

## Using Wispr Flow

Wispr Flow dictates into the focused field, so 1930-Tez keeps one large textarea
auto-focused.

1. Open the app. The intake textarea is focused on load and after reset.
2. Press your Wispr Flow shortcut and speak naturally in Hinglish:
   *“Abhi paanch minute pehle fake electricity bill link pe click kiya, HDFC se
   pachpan hazaar kat gaye, UTR six three three zero one eight four nine two zero one
   one...”*
3. Press **Enter** (or the giant **Kagaz / Alert Extract Karein** button).
4. Check the UTR readback, tap any wrong digit, then read the 4 fields to the 1930
   operator.

Speech recognition and speech synthesis are enhancements. The entire flow works with
typing/pasting and no microphone. Where the Web Speech API is unavailable, the app
shows a clear message instead of failing.

## What is deterministic (never the LLM)

| Rule | Behaviour |
| --- | --- |
| 12-digit UTR guard | Exact numeric length; invalid/mismatch blocks final dossier export |
| 4-digit chunks | `633018492011` → `6330 — 1849 — 2011` |
| e-Zero FIR | Total > ₹10,00,000 |
| 3-working-day deadline | Mon–Fri calendar in `Asia/Kolkata` |
| 10-working-day provisional credit | Mon–Fri calendar in `Asia/Kolkata` |
| Small-value rule | 5 calendar days; ₹25,000 / 85% notice effective 1 Jan 2027 |
| Bank fraud desk | Alias regex lookup with safe fallback |
| NCRP sanitizer | Strips `@ # % $` |
| Undo | One snapshot, 10 seconds, server clock |

The LLM may extract narrative fields and transaction candidates. Every response is
schema-constrained and zod-validated; every UTR is re-validated; deadlines are never
model-generated.

## Architecture

```
React 19 + Vite 7 + Tailwind v4 PWA
          │ same-origin /api
          ▼
Fastify 5 ──► @1930-tez/shared deterministic engine
          ├──► atomic JSON store in /data (named volume)
          └──► Gemini 3.8 Flash (optional, server-only)
```

- `packages/shared` — types, zod schemas, constants, fraud rules engine, tests.
- `apps/server` — Fastify routes, Gemini pipeline, key-less fallback extractor, store.
- `apps/web` — single-page two-phase UI, speech hooks, PWA, print dossier.
- One multi-stage Docker image, non-root, healthcheck, `/data` volume.
- Key-less fallback: regex + Hinglish number normalizer. All showcase chips work.
- `LLM_MODE=mock` for deterministic tests.

## API

See [`docs/API.md`](docs/API.md). Main routes:

```
GET    /api/health
GET    /api/case
DELETE /api/case
POST   /api/demo/load
POST   /api/demo/reset
POST   /api/ack
POST   /api/utterance
PATCH  /api/transactions/:id/utr
POST   /api/undo
```

## Accessibility decisions

- Body ≥18px, all targets ≥56px, primary actions ≥72px.
- Atkinson Hyperlegible for body text; JetBrains Mono tabular numerals for UTRs,
  amounts, and countdowns.
- Visible 4px focus rings, keyboard-only path, no hover-only interactions,
  double-tap submit guard.
- `aria-live` for extraction, ack unlock, and undo countdown.
- `lang="hi-IN"` Devanagari subtitles; `lang="en-IN"` legal copy.
- Works at 360px and at 200% zoom; `prefers-reduced-motion` respected.
- A+ control scales the whole type system.

## Limits and safety

- This is an assistance tool, not a government portal. File the final complaint on
  **cybercrime.gov.in** and call **1930**. Confirm bank helpline numbers inside the
  official bank app.
- No direct police/bank APIs, OCR, push notifications, accounts, or payments.
- Demo fixtures are fictional: `9999900000`, `rahul.pay@okaxis`, masked accounts.
- If the Gemini key is absent, all extraction is deterministic and local to the
  container; voice recognition uses the browser’s Web Speech API.
- Current live Gemini integration has not been verified because no local key was
  present during build verification. It remains optional; the submission demo was
  verified in key-less mode.
- The browser’s speech synthesis voices vary by OS; text readback and copy buttons are
  always available.

## Docs

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — current Gemini model and Vite choices
- [`docs/DESIGN.md`](docs/DESIGN.md)
- [`docs/ACCEPTANCE.md`](docs/ACCEPTANCE.md)
- [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md)
- [`docs/PROGRESS.md`](docs/PROGRESS.md)

## Development

To activate the secret-checking pre-commit hook in a Git clone:

```bash
git config core.hooksPath .githooks
```

Then use:

```bash
npm install
npm run build
npm run typecheck
npm run lint
npm test
npm run test:e2e
```

Run locally:

```bash
npm run dev:server   # Fastify on :8080, fallback mode
npm run dev:web      # Vite on :5173, proxies /api
```

## License

MIT. Built for the hackathon; not legal advice.

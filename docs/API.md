# API contract (frozen)

All routes are same-origin under `/api`. JSON only. Errors use:

```json
{ "error": { "code": "STRING_CODE", "message": "Human readable, no secrets" } }
```

## Types

Source of truth: `packages/shared/src/types.ts` and `schemas.ts`.

`CaseEnvelope`:

```ts
{
  case: CaseRecord | null;
  derived: CaseDerived | null;
  undo: { available: boolean; expires_at: string | null; seconds_remaining: number };
  meta: { llm_mode: "gemini"|"fallback"|"mock"; keys_missing: string[]; gemini_model: string; now_ist: string; version: string };
  warnings: string[];
}
```

## Routes

### `GET /api/health`

```json
{ "status": "ok", "version": "1.0.0", "llm_mode": "fallback", "keys_missing": ["GEMINI_API_KEY"], "gemini_model": "gemini-3.8-flash", "now_ist": "...", "uptime_seconds": 12 }
```

### `GET /api/case`

Returns `CaseEnvelope`. Never 404s; `case` is `null` when empty.

### `DELETE /api/case`

Clears the case. Returns `CaseEnvelope`.

### `POST /api/demo/load`

Body `{ "variant": "primary" | "high_value" }` (optional, default `primary`).
Creates a fictional demo case, captures undo, returns `CaseEnvelope`.

### `POST /api/demo/reset`

Clears demo/case state (same result as delete). Returns `CaseEnvelope`.

### `POST /api/ack`

Directed, deterministic ack update used by the 14-digit gate. This does not depend on
LLM intent classification.

Body `{ "ack_number_14digit": "31904567891234" }` (must match `^3\d{13}$`).
Returns `CaseEnvelope`. Creates a minimal ack-only case if none exists, captures undo,
and unlocks Phase 2.

### `POST /api/utterance`

Body:

```json
{ "text": "panicked Hinglish...", "sms_text": "optional raw debit SMS..." }
```

Returns `UtteranceResponse` (`CaseEnvelope` + `extraction`):

```json
{ "extraction": { "intent": "INTAKE", "llm_mode": "fallback", "warnings": [], "ack_number_14digit": null } }
```

Behavior:

- `INTAKE` replaces the intake fields and transactions, preserves a previously
  recorded 14-digit ack.
- `ACK_UPDATE` records a 14-digit ack; if no case exists it creates a minimal ack-only
  case so the sample chip works standalone. Phase 2 unlocks.
- Any mutation captures a 10-second undo snapshot.
- LLM failure falls back to the deterministic extractor with a warning; never a 500.

### `PATCH /api/transactions/:id/utr`

Body `{ "utr_12digit": "633018492011" }`. Accepts 0–12 digits while editing.
Returns `CaseEnvelope`. Recomputes UTR validity and dossier blocking. When the user
manually supplies a 12-digit UTR, that transaction’s `source_conflict_flag` is cleared:
the tap-to-edit action is the explicit human resolution of a spoken-vs-SMS mismatch.

### `POST /api/undo`

Restores the single pre-mutation snapshot if it is still inside the 10-second window.
Returns `CaseEnvelope`. Returns `409 UNDO_EXPIRED` if unavailable. The snapshot is
cleared after a successful undo and never restores across more than one step.

## Status codes

- `400` invalid request body (zod), with a Hinglish-friendly message.
- `404` transaction id not found.
- `409` no undo snapshot / expired.
- `429` rate limited.
- `500` unexpected server error; generic message, never includes the key.

## Security

- Max body 64 KB, utterance 4,000 chars, SMS 4,000 chars.
- Rate limit 60 API requests/minute/IP; static assets do not count against the limit.
- Utterance and SMS are delimited as untrusted data in the LLM prompt.
- No raw utterance/SMS is persisted in the case.
- Static hosting must not expose `/data` or `.env`.

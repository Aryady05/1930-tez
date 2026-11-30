import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SAMPLE_CHIPS } from "@1930-tez/shared";
import { buildServer } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { FastifyInstance } from "fastify";

let app: FastifyInstance;
let dataDir: string;
let now: Date;

beforeEach(async () => {
  dataDir = await mkdtemp(path.join(os.tmpdir(), "1930tez-test-"));
  now = new Date("2026-11-30T12:00:00Z");
  const config = loadConfig({ NODE_ENV: "test", PORT: "8080", DATA_DIR: dataDir, LLM_MODE: "fallback", GEMINI_API_KEY: "" });
  app = await buildServer({ config, logger: false, clock: () => now, webRoot: path.join(dataDir, "missing-web") });
});
afterEach(async () => {
  await app.close();
  await rm(dataDir, { recursive: true, force: true });
});

describe("Fastify key-less API", () => {
  it("reports missing key and starts with an empty case", async () => {
    const health = await app.inject({ method: "GET", url: "/api/health" });
    expect(health.statusCode).toBe(200);
    expect(health.json().llm_mode).toBe("fallback");
    expect(health.json().keys_missing).toContain("GEMINI_API_KEY");
    const current = await app.inject({ method: "GET", url: "/api/case" });
    expect(current.json().case).toBeNull();
  });

  it("extracts Hinglish + SMS and creates structured HDFC transaction", async () => {
    const chip = SAMPLE_CHIPS[0];
    const response = await app.inject({ method: "POST", url: "/api/utterance", payload: { text: chip.text, sms_text: chip.sms } });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.case.transactions[0].bank_name).toContain("HDFC");
    expect(body.case.transactions[0].amount_inr).toBe(45000);
    expect(body.case.transactions[0].utr_12digit).toBe("633018492011");
    expect(body.case.transactions[0].masked_account).toBe("XXXX4412");
    expect(body.case.transactions[0].utr_valid).toBe(true);
    expect(body.case.suspect_identifiers.upi_ids).toContain("rahul.pay@okaxis");
    expect(body.derived.bank_desk.helpline).toBeTruthy();
    expect(body.extraction.llm_mode).toBe("fallback");
  });

  it("extracts both multi-debit and high-value sample chips offline", async () => {
    const multi = SAMPLE_CHIPS[1];
    const multiResponse = await app.inject({ method: "POST", url: "/api/utterance", payload: { text: multi.text, sms_text: multi.sms } });
    expect(multiResponse.statusCode).toBe(200);
    expect(multiResponse.json().case.transactions.map((transaction: { amount_inr: number }) => transaction.amount_inr)).toEqual([25000, 18500]);
    expect(multiResponse.json().case.transactions).toHaveLength(2);
    const high = SAMPLE_CHIPS[2];
    const highResponse = await app.inject({ method: "POST", url: "/api/utterance", payload: { text: high.text, sms_text: high.sms } });
    expect(highResponse.statusCode).toBe(200);
    expect(highResponse.json().case.transactions[0].amount_inr).toBe(1250000);
    expect(highResponse.json().derived.deadlines.e_zero_fir_eligible).toBe(true);
  });

  it("resolves Hinglish mid-sentence self-correction deterministically", async () => {
    const response = await app.inject({ method: "POST", url: "/api/utterance", payload: { text: "Mere HDFC account se 45 nahi 54 hazaar kat gaye, UTR 633018492011 hai." } });
    expect(response.statusCode).toBe(200);
    expect(response.json().case.transactions[0].amount_inr).toBe(54000);
  });

  it("loads demo, flags typo, and clears conflict when manually corrected", async () => {
    const response = await app.inject({ method: "POST", url: "/api/demo/load", payload: { variant: "primary" } });
    const body = response.json();
    expect(body.derived.total_amount_inr).toBe(68500);
    expect(body.derived.utr_integrity.dossier_blocked).toBe(true);
    const second = body.case.transactions[1];
    const patch = await app.inject({ method: "PATCH", url: `/api/transactions/${second.id}/utr`, payload: { utr_12digit: "633018492012" } });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().derived.utr_integrity.all_valid).toBe(true);
  });

  it("ack route unlocks phase two and refuses invalid IDs", async () => {
    const bad = await app.inject({ method: "POST", url: "/api/ack", payload: { ack_number_14digit: "123" } });
    expect(bad.statusCode).toBe(400);
    const response = await app.inject({ method: "POST", url: "/api/ack", payload: { ack_number_14digit: "31904567891234" } });
    expect(response.statusCode).toBe(200);
    expect(response.json().derived.phase2_unlocked).toBe(true);
    expect(response.json().derived.utr_integrity.dossier_blocked).toBe(true);
    expect(response.json().derived.ncpr_blocks.transactions).toContain("No transactions recorded");
  });

  it("dictated ack chip unlocks the dossier", async () => {
    const chip = SAMPLE_CHIPS[3];
    const response = await app.inject({ method: "POST", url: "/api/utterance", payload: { text: chip.text } });
    expect(response.json().extraction.ack_number_14digit).toBe("31904567891234");
    expect(response.json().derived.phase2_unlocked).toBe(true);
  });

  it("detects a high-value demo", async () => {
    const response = await app.inject({ method: "POST", url: "/api/demo/load", payload: { variant: "high_value" } });
    expect(response.json().derived.total_amount_inr).toBe(1250000);
    expect(response.json().derived.deadlines.e_zero_fir_eligible).toBe(true);
  });

  it("undoes a mutation once and persists case data", async () => {
    await app.inject({ method: "POST", url: "/api/demo/load", payload: { variant: "primary" } });
    expect(await readFile(path.join(dataDir, "state.json"), "utf8")).toContain("633018492011");
    const undone = await app.inject({ method: "POST", url: "/api/undo", payload: {} });
    expect(undone.statusCode).toBe(200);
    expect(undone.json().case).toBeNull();
    const expired = await app.inject({ method: "POST", url: "/api/undo", payload: {} });
    expect(expired.statusCode).toBe(409);
  });

  it("keeps a case after restarting the store process", async () => {
    await app.inject({ method: "POST", url: "/api/demo/load", payload: { variant: "primary" } });
    await app.close();
    const config = loadConfig({ NODE_ENV: "test", PORT: "8080", DATA_DIR: dataDir, LLM_MODE: "fallback", GEMINI_API_KEY: "" });
    app = await buildServer({ config, logger: false, clock: () => now, webRoot: path.join(dataDir, "missing-web") });
    const restored = await app.inject({ method: "GET", url: "/api/case" });
    expect(restored.json().case.transactions).toHaveLength(2);
    expect(restored.json().derived.total_amount_inr).toBe(68500);
  });

  it("does not persist raw utterance or SMS markers", async () => {
    const marker = "MARKER_7f3a";
    await app.inject({ method: "POST", url: "/api/utterance", payload: { text: `Abhi 5 minute pehle HDFC se 45,000 rupaye kat gaye UTR 633018492011 hai ${marker}`, sms_text: `HDFC debit ${marker}` } });
    const persisted = await readFile(path.join(dataDir, "state.json"), "utf8");
    expect(persisted).not.toContain(marker);
  });

  it("rejects oversize utterance and keeps errors generic", async () => {
    const response = await app.inject({ method: "POST", url: "/api/utterance", payload: { text: "x".repeat(4001) } });
    expect(response.statusCode).toBe(400);
    expect(response.body).not.toContain("GEMINI_API_KEY");
  });
});

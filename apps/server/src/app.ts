import { randomUUID } from "node:crypto";
import { access } from "node:fs/promises";
import path from "node:path";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import {
  ackUpdateRequestSchema,
  caseRecordSchema,
  demoLoadRequestSchema,
  deriveCase,
  isValidUtr12,
  utteranceRequestSchema,
  utrPatchRequestSchema,
  type CaseEnvelope,
  type CaseRecord,
  type ExtractionResult,
  type HealthResponse,
  type MetaInfo,
  type UtteranceResponse,
} from "@1930-tez/shared";
import { loadConfig, type AppConfig } from "./config.js";
import { createDemoCase } from "./demo.js";
import { extractFallback } from "./lib/fallbackExtractor.js";
import { extractWithGemini } from "./lib/gemini.js";
import { toIstIso } from "./lib/ist.js";
import { CaseStore } from "./store.js";

interface AppOptions {
  config?: AppConfig;
  store?: CaseStore;
  clock?: () => Date;
  logger?: boolean;
  webRoot?: string;
}

const isAck = (value: string | null): value is string => value !== null && /^3\d{13}$/.test(value);
const clean = (value: string, limit: number): string => value.replaceAll("\u0000", "").slice(0, limit);

function ackCase(ack: string, now: Date): CaseRecord {
  const timestamp = toIstIso(now);
  return {
    id: randomUUID(), created_at: timestamp, updated_at: timestamp, source: "ack", demo_variant: null,
    scam_type: "unauthorized_breach", chronological_narrative: "1930 acknowledgement recorded; intake details pending.",
    transactions: [], suspect_identifiers: { phone_numbers: [], upi_ids: [], urls_or_apps: [] },
    complainant: { name: null, mobile: null, email: null }, ack_number_14digit: ack,
  };
}

export async function buildServer(options: AppOptions = {}): Promise<FastifyInstance> {
  const clock = options.clock ?? (() => new Date());
  const config = options.config ?? loadConfig();
  const store = options.store ?? new CaseStore({ dataDir: config.dataDir, clock });
  await store.init();
  const app = Fastify({ logger: options.logger ?? true, bodyLimit: config.maxBodyBytes });
  await app.register(rateLimit, {
    max: config.rateLimitMax,
    timeWindow: config.rateLimitWindow,
    allowList: (request) => !request.url.startsWith("/api/"),
    errorResponseBuilder: () => ({ error: { code: "RATE_LIMITED", message: "Thodi der baad phir koshish karein." } }),
  });
  app.addHook("onSend", async (_request, reply, payload) => {
    reply.header("x-content-type-options", "nosniff");
    reply.header("x-frame-options", "DENY");
    reply.header("referrer-policy", "no-referrer");
    reply.header("permissions-policy", "camera=(), geolocation=(), payment=()");
    reply.header("content-security-policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
    return payload;
  });
  app.setErrorHandler((error, request, reply) => {
    if (error && typeof error === "object" && "error" in error) {
      const nested = error.error;
      if (nested && typeof nested === "object" && "code" in nested && nested.code === "RATE_LIMITED") {
        return reply.code(429).send({ error: { code: "RATE_LIMITED", message: "Thodi der baad phir koshish karein." } });
      }
    }
    if (error && typeof error === "object" && "validation" in error && error.validation) return reply.code(400).send({ error: { code: "INVALID_REQUEST", message: "Jankari check karein aur dobara bhejein." } });
    if (error && typeof error === "object" && "statusCode" in error && error.statusCode === 413) return reply.code(400).send({ error: { code: "BODY_TOO_LARGE", message: "Text bahut lamba hai." } });
    const errorInfo = error instanceof Error
      ? { name: error.name, code: "code" in error ? String(error.code) : undefined, detail: config.geminiApiKey ? "redacted" : error.message }
      : { name: "Error", detail: typeof error === "object" && error !== null ? JSON.stringify(error) : String(error) };
    request.log.error({ err: errorInfo }, "request failed");
    return reply.code(500).send({ error: { code: "INTERNAL_ERROR", message: "Server mein dikkat hui. Dobara koshish karein." } });
  });
  const meta = (): MetaInfo => ({
    llm_mode: config.effectiveLlmMode, keys_missing: [...config.keysMissing], gemini_model: config.geminiModel,
    now_ist: toIstIso(clock()), version: config.version,
  });
  const envelope = async (warnings: string[] = []): Promise<CaseEnvelope> => {
    const current = await store.getCase();
    return { case: current, derived: current ? deriveCase(current, clock()) : null, undo: await store.getUndoState(), meta: meta(), warnings: warnings.slice(0, 20) };
  };

  app.get<{ Reply: HealthResponse }>("/api/health", async () => ({
    status: "ok", version: config.version, llm_mode: config.effectiveLlmMode,
    keys_missing: [...config.keysMissing], gemini_model: config.geminiModel,
    now_ist: toIstIso(clock()), uptime_seconds: Math.floor(process.uptime()),
  }));
  app.get("/api/case", async () => envelope());
  app.delete("/api/case", async () => { await store.mutate(() => ({ next: null, result: undefined })); return envelope(); });
  app.post("/api/demo/reset", async () => { await store.mutate(() => ({ next: null, result: undefined })); return envelope(); });
  app.post<{ Body: unknown }>("/api/demo/load", async (request, reply) => {
    const parsed = demoLoadRequestSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: { code: "INVALID_REQUEST", message: "Demo case select karein." } });
    await store.mutate((_current, now) => ({ next: createDemoCase(parsed.data.variant ?? "primary", now), result: undefined }));
    return envelope();
  });
  app.post<{ Body: unknown }>("/api/ack", async (request, reply) => {
    const parsed = ackUpdateRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: "INVALID_ACK", message: "1930 ack ID 14 digits ka hona chahiye aur 3 se shuru hona chahiye." } });
    await store.mutate((current, now) => ({
      next: caseRecordSchema.parse(current
        ? { ...current, ack_number_14digit: parsed.data.ack_number_14digit, updated_at: toIstIso(now), source: "ack" }
        : ackCase(parsed.data.ack_number_14digit, now)),
      result: undefined,
    }));
    return envelope();
  });
  app.post<{ Body: unknown }>("/api/utterance", async (request, reply) => {
    const parsed = utteranceRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: "INVALID_UTTERANCE", message: "Kuch boliyega ya likhiyega. Text 4,000 characters se chhota rakhein." } });
    const now = clock();
    const fallback = () => extractFallback({ text: parsed.data.text, smsText: parsed.data.sms_text, now, llmMode: config.effectiveLlmMode === "mock" ? "mock" : "fallback" });
    let extraction: ExtractionResult;
    let warnings: string[] = [];
    if (config.effectiveLlmMode === "gemini" && config.geminiApiKey) {
      try {
        extraction = await extractWithGemini({ text: parsed.data.text, smsText: parsed.data.sms_text, now }, config);
      } catch (error) {
        request.log.warn({ err: { name: error instanceof Error ? error.name : "Error" } }, "Gemini failed; deterministic fallback used");
        extraction = fallback();
        warnings = ["Gemini se jawab nahi mila; offline extraction use kiya gaya."];
      }
    } else extraction = fallback();

    if (extraction.intent === "ACK_UPDATE") {
      const extractedAck = extraction.ack_number_14digit;
      if (isAck(extractedAck)) {
        await store.mutate((current, at) => ({ next: current
          ? { ...current, ack_number_14digit: extractedAck, updated_at: toIstIso(at), source: "ack" }
          : ackCase(extractedAck, at), result: undefined }));
      }
    } else {
      await store.mutate((current, at) => {
        const transactions = extraction.transactions.map((transaction) => ({
          id: randomUUID(), bank_name: clean(transaction.bank_name || "Unknown bank", 120),
          masked_account: clean(transaction.masked_account || "XXXX", 40), amount_inr: transaction.amount_inr,
          timestamp_ist: clean(transaction.timestamp_ist, 60), utr_12digit: transaction.utr_12digit.replace(/\s/g, ""),
          beneficiary_upi: clean(transaction.beneficiary_upi, 160), source_conflict_flag: transaction.source_conflict_flag,
          utr_valid: isValidUtr12(transaction.utr_12digit),
        }));
        const next: CaseRecord = {
          id: randomUUID(), created_at: current?.created_at ?? toIstIso(at), updated_at: toIstIso(at),
          source: "utterance", demo_variant: null, scam_type: extraction.scam_type,
          chronological_narrative: clean(extraction.chronological_narrative, 12_000), transactions,
          suspect_identifiers: {
            phone_numbers: extraction.suspect_identifiers.phone_numbers.map((value) => clean(value, 40)),
            upi_ids: extraction.suspect_identifiers.upi_ids.map((value) => clean(value, 120)),
            urls_or_apps: extraction.suspect_identifiers.urls_or_apps.map((value) => clean(value, 500)),
          },
          complainant: extraction.complainant,
          ack_number_14digit: isAck(current?.ack_number_14digit ?? null) ? current?.ack_number_14digit ?? null : null,
        };
        return { next, result: undefined };
      });
    }
    const warningsAll = [...warnings, ...extraction.warnings];
    const base = await envelope(warningsAll);
    const response: UtteranceResponse = {
      ...base,
      extraction: { intent: extraction.intent, llm_mode: extraction.llm_mode, warnings: warningsAll, ack_number_14digit: extraction.ack_number_14digit },
    };
    return response;
  });
  app.patch<{ Params: { id: string }; Body: unknown }>("/api/transactions/:id/utr", async (request, reply) => {
    const parsed = utrPatchRequestSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: "INVALID_UTR", message: "UTR mein sirf 0–12 digits rakhein." } });
    let found = false;
    await store.mutate((current, now) => {
      if (!current) return { result: undefined };
      if (!current.transactions.some((transaction) => transaction.id === request.params.id)) return { result: undefined };
      found = true;
      const valid = isValidUtr12(parsed.data.utr_12digit);
      const transactions = current.transactions.map((transaction) => transaction.id === request.params.id
        ? { ...transaction, utr_12digit: parsed.data.utr_12digit, utr_valid: valid, source_conflict_flag: valid ? false : transaction.source_conflict_flag }
        : transaction);
      return { next: { ...current, transactions, source: "manual", updated_at: toIstIso(now) }, result: undefined };
    });
    if (!found) return reply.code(404).send({ error: { code: "TRANSACTION_NOT_FOUND", message: "Transaction nahi mila." } });
    return envelope();
  });
  app.post("/api/undo", async (_request, reply) => {
    const outcome = await store.undo();
    if (!outcome.restored) return reply.code(409).send({ error: { code: "UNDO_EXPIRED", message: "Undo ka 10-second samay khatam ho gaya." } });
    return envelope();
  });

  const webCandidates = [path.resolve(process.cwd(), "apps/web/dist"), path.resolve(process.cwd(), "../web/dist")];
  let webRoot = options.webRoot ?? webCandidates[0] ?? process.cwd();
  let staticReady = false;
  if (options.webRoot) {
    try { await access(path.join(webRoot, "index.html")); staticReady = true; } catch { /* tests may disable static hosting */ }
  } else {
    for (const candidate of webCandidates) {
      try { await access(path.join(candidate, "index.html")); webRoot = candidate; staticReady = true; break; } catch { /* try next candidate */ }
    }
  }
  if (!staticReady) app.log.warn("web build not found; static serving disabled");
  if (staticReady) await app.register(fastifyStatic, { root: webRoot, prefix: "/", index: ["index.html"], wildcard: true });
  app.setNotFoundHandler(async (request: FastifyRequest, reply) => {
    if (request.url.startsWith("/api/")) return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Route nahi mila." } });
    if (staticReady && request.method === "GET" && String(request.headers.accept ?? "").includes("text/html")) return reply.sendFile("index.html");
    return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Page nahi mila." } });
  });
  return app;
}

export { loadConfig };

import { z } from "zod";
import {
  DATA_LIMITS,
  DEMO_VARIANTS,
  INTENTS,
  LLM_MODES,
  SCAM_TYPES,
} from "./constants.js";

const nullableText = z.string().max(500).nullable();

export const complainantSchema = z.object({
  name: nullableText,
  mobile: nullableText,
  email: nullableText,
});

export const suspectIdentifiersSchema = z.object({
  phone_numbers: z.array(z.string().max(40)).max(20),
  upi_ids: z.array(z.string().max(120)).max(20),
  urls_or_apps: z.array(z.string().max(500)).max(20),
});

export const transactionSchema = z.object({
  id: z.string().min(1).max(80),
  bank_name: z.string().min(1).max(120),
  masked_account: z.string().max(40),
  amount_inr: z.number().finite().nonnegative().max(1_000_000_000),
  timestamp_ist: z.string().max(60),
  utr_12digit: z.string().max(20),
  beneficiary_upi: z.string().max(160),
  source_conflict_flag: z.boolean(),
  utr_valid: z.boolean(),
});

export const caseRecordSchema = z.object({
  id: z.string().min(1).max(80),
  created_at: z.string().min(1).max(60),
  updated_at: z.string().min(1).max(60),
  source: z.enum(["demo", "utterance", "ack", "manual"]),
  demo_variant: z.enum(DEMO_VARIANTS).nullable(),
  scam_type: z.enum(SCAM_TYPES),
  chronological_narrative: z.string().max(12_000),
  transactions: z.array(transactionSchema).max(50),
  suspect_identifiers: suspectIdentifiersSchema,
  complainant: complainantSchema,
  ack_number_14digit: z.string().max(20).nullable(),
});

export const utteranceRequestSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Kuch boliyega ya likhiyega.")
    .max(DATA_LIMITS.maxUtteranceChars),
  sms_text: z.string().trim().max(DATA_LIMITS.maxSmsChars).optional(),
});

export const utrPatchRequestSchema = z.object({
  utr_12digit: z
    .string()
    .trim()
    .regex(/^\d{0,12}$/, "UTR sirf 0 se 12 aankdon ka ho sakta hai."),
});

export const demoLoadRequestSchema = z.object({
  variant: z.enum(DEMO_VARIANTS).optional(),
});

export const ackUpdateRequestSchema = z.object({
  ack_number_14digit: z
    .string()
    .trim()
    .regex(/^3\d{13}$/, "1930 acknowledgment ID 14 digits ka hona chahiye."),
});

export const extractionResultSchema = z.object({
  intent: z.enum(INTENTS),
  scam_type: z.enum(SCAM_TYPES),
  chronological_narrative: z.string().max(12_000),
  transactions: z
    .array(
      z.object({
        bank_name: z.string().max(120),
        masked_account: z.string().max(40),
        amount_inr: z.number().finite().nonnegative().max(1_000_000_000),
        timestamp_ist: z.string().max(60),
        utr_12digit: z.string().max(20),
        beneficiary_upi: z.string().max(160),
        source_conflict_flag: z.boolean(),
      }),
    )
    .max(50),
  suspect_identifiers: suspectIdentifiersSchema,
  complainant: complainantSchema,
  ack_number_14digit: z.string().max(20).nullable(),
  warnings: z.array(z.string().max(300)).max(20),
  llm_mode: z.enum(LLM_MODES),
});

export const llmRawResponseSchema = z.object({
  intent: z.enum(INTENTS),
  scam_type: z.enum(SCAM_TYPES).default("unauthorized_breach"),
  chronological_narrative: z.string().max(12_000).default(""),
  transactions: z
    .array(
      z.object({
        bank_name: z.string().max(120).default("Unknown bank"),
        masked_account: z.string().max(40).default(""),
        amount_inr: z.number().finite().nonnegative().max(1_000_000_000).default(0),
        timestamp_ist: z.string().max(60).default(""),
        utr_12digit: z.string().max(20).default(""),
        beneficiary_upi: z.string().max(160).default(""),
        source_conflict_flag: z.boolean().default(false),
      }),
    )
    .max(50)
    .default([]),
  suspect_identifiers: suspectIdentifiersSchema.default({
    phone_numbers: [],
    upi_ids: [],
    urls_or_apps: [],
  }),
  complainant: complainantSchema.default({
    name: null,
    mobile: null,
    email: null,
  }),
  ack_number_14digit: z.string().max(20).nullable().default(null),
});

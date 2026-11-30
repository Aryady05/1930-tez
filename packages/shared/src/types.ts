import type {
  DEMO_VARIANTS,
  INTENTS,
  LLM_MODES,
  SCAM_TYPES,
  URGENCY_TIERS,
} from "./constants.js";

export type ScamType = (typeof SCAM_TYPES)[number];
export type LlmMode = (typeof LLM_MODES)[number];
export type Intent = (typeof INTENTS)[number];
export type UrgencyTier = (typeof URGENCY_TIERS)[number];
export type DemoVariant = (typeof DEMO_VARIANTS)[number];

export interface Transaction {
  id: string;
  bank_name: string;
  masked_account: string;
  amount_inr: number;
  timestamp_ist: string;
  utr_12digit: string;
  beneficiary_upi: string;
  source_conflict_flag: boolean;
  utr_valid: boolean;
}

export interface SuspectIdentifiers {
  phone_numbers: string[];
  upi_ids: string[];
  urls_or_apps: string[];
}

export interface Complainant {
  name: string | null;
  mobile: string | null;
  email: string | null;
}

export interface CaseRecord {
  id: string;
  created_at: string;
  updated_at: string;
  source: "demo" | "utterance" | "ack" | "manual";
  demo_variant: DemoVariant | null;
  scam_type: ScamType;
  chronological_narrative: string;
  transactions: Transaction[];
  suspect_identifiers: SuspectIdentifiers;
  complainant: Complainant;
  ack_number_14digit: string | null;
}

export interface ExtractedTransaction {
  bank_name: string;
  masked_account: string;
  amount_inr: number;
  timestamp_ist: string;
  utr_12digit: string;
  beneficiary_upi: string;
  source_conflict_flag: boolean;
}

export interface ExtractionResult {
  intent: Intent;
  scam_type: ScamType;
  chronological_narrative: string;
  transactions: ExtractedTransaction[];
  suspect_identifiers: SuspectIdentifiers;
  complainant: Complainant;
  ack_number_14digit: string | null;
  warnings: string[];
  llm_mode: LlmMode;
}

export interface ExtractionSummary {
  intent: Intent;
  llm_mode: LlmMode;
  warnings: string[];
  ack_number_14digit: string | null;
}

export interface UndoState {
  available: boolean;
  expires_at: string | null;
  seconds_remaining: number;
}

export interface MetaInfo {
  llm_mode: LlmMode;
  keys_missing: string[];
  gemini_model: string;
  now_ist: string;
  version: string;
}

export interface UtrIntegritySummary {
  total_transactions: number;
  valid_count: number;
  invalid_transaction_ids: string[];
  conflict_transaction_ids: string[];
  all_valid: boolean;
  dossier_blocked: boolean;
}

export interface SmallValueRuleInfo {
  effective_date: string;
  active: boolean;
  five_calendar_day_deadline: string | null;
  cap_inr: number;
  percent: number;
  notice_en: string;
  notice_hi: string;
}

export interface UrgencyInfo {
  tier: UrgencyTier;
  title_en: string;
  title_hi: string;
  elapsed_minutes: number | null;
  minutes_remaining: number | null;
  window_closes_at: string | null;
  detail_en: string;
  detail_hi: string;
}

export interface DeadlineSet {
  incident_at_ist: string | null;
  three_working_day_deadline: string | null;
  ten_working_day_credit_date: string | null;
  five_calendar_day_deadline: string | null;
  small_value_rule: SmallValueRuleInfo;
  urgency: UrgencyInfo;
  e_zero_fir_eligible: boolean;
}

export interface BankDeskInfo {
  requested_name: string;
  display_name: string;
  helpline: string | null;
  portal_url: string;
  note: string;
}

export interface NcprBlocks {
  incident_details: string;
  transactions: string;
  suspect_details: string;
}

export interface RbiLetter {
  addressee: string;
  subject: string;
  body: string;
  generated_at_ist: string;
}

export interface CaseDerived {
  utr_integrity: UtrIntegritySummary;
  deadlines: DeadlineSet;
  bank_desk: BankDeskInfo;
  total_amount_inr: number;
  ncpr_blocks: NcprBlocks;
  rbi_letter: RbiLetter;
  ack_valid: boolean;
  phase2_unlocked: boolean;
}

export interface CaseEnvelope {
  case: CaseRecord | null;
  derived: CaseDerived | null;
  undo: UndoState;
  meta: MetaInfo;
  warnings: string[];
}

export interface UtteranceRequest {
  text: string;
  sms_text?: string;
}

export interface UtteranceResponse extends CaseEnvelope {
  extraction: ExtractionSummary;
}

export interface UtrPatchRequest {
  utr_12digit: string;
}

export interface AckUpdateRequest {
  ack_number_14digit: string;
}

export interface DemoLoadRequest {
  variant?: DemoVariant;
}

export interface HealthResponse {
  status: "ok";
  version: string;
  llm_mode: LlmMode;
  keys_missing: string[];
  gemini_model: string;
  now_ist: string;
  uptime_seconds: number;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}

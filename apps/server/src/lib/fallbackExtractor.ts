import {
  BANK_FRAUD_DESKS,
  isValidUtr12,
  normalizeHinglishNumberWords,
  type Complainant,
  type ExtractedTransaction,
  type ExtractionResult,
  type Intent,
  type ScamType,
  type SuspectIdentifiers,
} from "@1930-tez/shared";
import { isValidAck14 } from "./ack.js";
import { formatIstForNarrative, parseIstDateOnly, toIstIso } from "./ist.js";

export interface FallbackExtractionInput {
  readonly text: string;
  readonly smsText: string | undefined;
  readonly now: Date;
  readonly llmMode?: "fallback" | "mock";
}

interface SpanValue {
  start: number;
  end: number;
  value: number;
}

interface IndexedValue {
  index: number;
  value: string;
}

const EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.in",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "icloud.com",
  "protonmail.com",
  "rediffmail.com",
]);

const KNOWN_APPS = [
  "AnyDesk",
  "TeamViewer",
  "QuickSupport",
  "WhatsApp",
  "Telegram",
  "Instagram",
  "Facebook",
];

const ACK_KEYWORD_PATTERN = /(?:\b1930\b|acknowledg(?:e)?ment|\back\b)/i;

function normalizeText(raw: string): string {
  return normalizeHinglishNumberWords(raw)
    .replace(/\u20b9/g, " \u20b9 ")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, " ")
    .trim();
}

function toNumber(raw: string): number {
  const parsed = Number(raw.replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function multiplierFor(word: string | undefined): number {
  if (!word) return 1;
  const normalized = word.toLowerCase();
  if (normalized.startsWith("lakh") || normalized.startsWith("lac")) return 100_000;
  if (
    normalized.startsWith("hazaar") ||
    normalized.startsWith("hazar") ||
    normalized.startsWith("thousand") ||
    normalized === "k"
  ) {
    return 1_000;
  }
  return 1;
}

function isOverlapping(candidate: SpanValue, existing: readonly SpanValue[]): boolean {
  return existing.some((span) => candidate.start < span.end && candidate.end > span.start);
}

/**
 * Amount extraction is deliberately conservative: a bare number is never an
 * amount. It must carry a currency marker, a rupee word, or a lakh/hazaar
 * multiplier. This keeps UTR digits, phone numbers and dates out.
 */
function extractAmounts(text: string): number[] {
  if (text.length === 0) return [];
  const spans: SpanValue[] = [];

  const correctionPatterns = [
    /(\d[\d,]*(?:\.\d+)?)\s*(?:nahi|nahin)\s+(\d[\d,]*(?:\.\d+)?)\s*(lakh|lakhs|lac|lacs|hazaar|hazar|thousand|k)\b/gi,
    /(\d[\d,]*(?:\.\d+)?)\s*(?:nahi|nahin)\s+(\d[\d,]*(?:\.\d+)?)\s+(?:kat|kata|gaye|gaya|debit|deduct)/gi,
  ];
  for (const correctionPattern of correctionPatterns) {
    for (const match of text.matchAll(correctionPattern)) {
      const corrected = toNumber(match[2] ?? "0") * multiplierFor(match[3]);
      if (corrected > 0 && match.index !== undefined) {
        spans.push({ start: match.index, end: match.index + match[0].length, value: corrected });
      }
    }
  }

  const patterns: Array<{ regex: RegExp; value: (match: RegExpExecArray) => number }> = [
    {
      regex: /(?:\u20b9|rs\.?|inr)\s*(\d[\d,]*(?:\.\d+)?)\s*(lakh|lakhs|lac|lacs|hazaar|hazar|thousand|k)?/gi,
      value: (match) => toNumber(match[1] ?? "0") * multiplierFor(match[2]),
    },
    {
      regex: /(\d[\d,]*(?:\.\d+)?)\s*(?:rupaye|rupaya|rupees|rupee|rs)\b/gi,
      value: (match) => toNumber(match[1] ?? "0"),
    },
    {
      regex: /(\d[\d,]*(?:\.\d+)?)\s*(lakh|lakhs|lac|lacs|hazaar|hazar|thousand|k)\b/gi,
      value: (match) => toNumber(match[1] ?? "0") * multiplierFor(match[2]),
    },
    {
      regex: /\bamount\s*(?:of|is|was|tha|hai)?\s*[:#-]?\s*(?:\u20b9|inr|rs\.?)?\s*(\d[\d,]*(?:\.\d+)?)/gi,
      value: (match) => toNumber(match[1] ?? "0"),
    },
  ];

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern.regex)) {
      const value = pattern.value(match);
      if (match.index === undefined || value <= 0) continue;
      spans.push({ start: match.index, end: match.index + match[0].length, value });
    }
  }

  spans.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
  const accepted: SpanValue[] = [];
  for (const span of spans) {
    if (isOverlapping(span, accepted)) continue;
    const rounded = Math.round(span.value);
    if (rounded <= 0 || rounded > 1_000_000_000) continue;
    accepted.push({ ...span, value: rounded });
  }
  return accepted.map((span) => span.value);
}

function extractUtrs(text: string): string[] {
  if (text.length === 0) return [];
  const hits: IndexedValue[] = [];

  const explicit = /(?:\butr\b|\bref(?:erence)?\b|\brrn\b|transaction\s*id)\s*(?:no\.?|number)?\s*[:#-]?\s*(\d{9,16})/gi;
  for (const match of text.matchAll(explicit)) {
    const digits = (match[1] ?? "").replace(/\D/g, "");
    if (match.index !== undefined && digits.length >= 11 && digits.length <= 13) {
      hits.push({ index: match.index, value: digits });
    }
  }

  const runs = /(?<!\d)(\d{11,13})(?!\d)/g;
  for (const match of text.matchAll(runs)) {
    const digits = match[1] ?? "";
    if (match.index !== undefined && digits.length > 0) {
      hits.push({ index: match.index, value: digits });
    }
  }

  hits.sort((a, b) => a.index - b.index);
  const unique: string[] = [];
  for (const hit of hits) {
    if (!unique.includes(hit.value)) unique.push(hit.value);
  }
  return unique;
}

interface AckExtraction {
  value: string | null;
  candidate: string | null;
}

function extractAck(text: string): AckExtraction {
  const candidates: string[] = [];
  for (const match of text.matchAll(/(?<!\d)(\d{14})(?!\d)/g)) {
    const digits = match[1];
    if (digits) candidates.push(digits);
  }
  const accepted = candidates.find((candidate) => isValidAck14(candidate));
  return {
    value: accepted ?? null,
    candidate: candidates[0] ?? null,
  };
}

function detectBank(combined: string): string {
  const lower = combined.toLowerCase();
  let best: { index: number; name: string } | null = null;
  for (const desk of BANK_FRAUD_DESKS) {
    for (const alias of desk.aliases) {
      const index = lower.indexOf(alias.toLowerCase());
      if (index >= 0 && (best === null || index < best.index)) {
        best = { index, name: desk.display_name };
      }
    }
  }
  return best?.name ?? "Unknown bank";
}

function extractUpis(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9.-]{1,}/g)) {
    const value = match[0].replace(/[.,;:!?]+$/, "");
    const domain = value.slice(value.indexOf("@") + 1).toLowerCase();
    if (EMAIL_DOMAINS.has(domain)) continue;
    if (!found.includes(value)) found.push(value);
  }
  return found.slice(0, 20);
}

function extractPhones(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/(?<!\d)([6-9]\d{9})(?!\d)/g)) {
    const value = match[1];
    if (value && !found.includes(value)) found.push(value);
  }
  return found.slice(0, 20);
}

function extractUrlsAndApps(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
    const value = match[0].replace(/[.,;:)]+$/, "");
    if (value.length > 0 && !found.includes(value)) found.push(value);
  }
  for (const app of KNOWN_APPS) {
    const pattern = new RegExp(`\\b${app}\\b`, "i");
    if (pattern.test(text) && !found.includes(app)) found.push(app);
  }
  return found.slice(0, 20);
}

function maskAccount(digits: string): string {
  const clean = digits.replace(/\D/g, "");
  if (clean.length < 3) return "XXXX";
  return `XXXX${clean.slice(-4)}`;
}

function extractMaskedAccount(text: string): string {
  const prefixed = /(?:^|[^A-Za-z0-9])[xX*]{2,}\s*(\d{3,6})(?!\d)/.exec(text);
  if (prefixed?.[1]) return maskAccount(prefixed[1]);

  const ending = /(?:ending|ends\s+with|aakhri|last\s+4)\s*(?:with\s+|digits?\s*)?(\d{3,6})(?!\d)/i.exec(text);
  if (ending?.[1]) return maskAccount(ending[1]);

  const account = /(?:a\/c|account|ac)\s*(?:no\.?|number)?\s*[:#-]?\s*(\d{6,18})(?!\d)/i.exec(text);
  if (account?.[1]) return maskAccount(account[1]);

  return "XXXX";
}

function detectRelativeDate(text: string, now: Date): Date | null {
  const relative =
    /(\d{1,3})\s*(minutes?|mins?|min|hours?|hrs?|hour|ghanta|ghante|din|days?)\s*(?:pehle|pahle|before|purv|earlier)/i.exec(
      text,
    );
  if (relative?.[1] && relative[2]) {
    const amount = Number(relative[1]);
    const unit = relative[2].toLowerCase();
    const minutes = unit.startsWith("h") || unit.startsWith("ghant") ? amount * 60 : amount;
    return new Date(now.getTime() - minutes * 60_000);
  }
  if (/\bparso\b/i.test(text)) return new Date(now.getTime() - 2 * 86_400_000);
  if (/\bkal\b/i.test(text)) return new Date(now.getTime() - 86_400_000);
  if (/\baaj\b|\babhi\b/i.test(text)) return new Date(now.getTime());
  return null;
}

function detectExplicitDate(text: string): Date | null {
  const match = /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?!\d)/.exec(text);
  if (!match?.[1] || !match[2] || !match[3]) return null;
  const first = Number(match[1]);
  const second = Number(match[2]);
  const year = Number(match[3]);

  const dayFirst = parseIstDateOnly(first, second, year);
  if (dayFirst) return dayFirst;
  // Fall back to MM-DD-YYYY only when day-first is impossible.
  return parseIstDateOnly(second, first, year);
}

function detectBaseDate(spoken: string, sms: string, now: Date): Date | null {
  const fromSpoken =
    detectRelativeDate(spoken, now) ?? detectExplicitDate(spoken) ?? null;
  if (fromSpoken) return fromSpoken;
  return detectRelativeDate(sms, now) ?? detectExplicitDate(sms) ?? null;
}

function detectScamType(text: string): ScamType {
  const coercion =
    /\botp\b|\bone[- ]?time password\b|bank officer|bank official|impersonat|digital arrest|customs|police|dhamki|threat|coerc|remote access|anydesk|teamviewer|screen shar/i;
  return coercion.test(text) ? "otp_or_coercion" : "unauthorized_breach";
}

function formatInrPlain(amount: number): string {
  return `INR ${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Math.round(amount))}`;
}

function extractComplainant(text: string): Complainant {
  let name: string | null = null;
  const nameMatch = /\bmera naam\s+([A-Za-z][A-Za-z .]{1,60})/i.exec(text);
  if (nameMatch?.[1]) {
    const cleaned = nameMatch[1]
      .replace(/\s+(?:hai|hun|hoon|aur|and)\b.*$/i, "")
      .trim()
      .slice(0, 80);
    name = cleaned.length > 0 ? cleaned : null;
  }

  let mobile: string | null = null;
  const mobileMatch =
    /\bmera\s+(?:mobile|number|phone|whatsapp)\s*(?:number)?\s*(?:hai\s*)?(?:\+?91[\s-]?)?([6-9]\d{9})\b/i.exec(
      text,
    );
  if (mobileMatch?.[1]) mobile = mobileMatch[1];

  let email: string | null = null;
  const emailMatch =
    /\bmera\s+(?:email|mail)\s*(?:id)?\s*(?:is|hai)?\s*[:#-]?\s*([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/i.exec(
      text,
    );
  if (emailMatch?.[1]) email = emailMatch[1];

  return { name, mobile, email };
}

function buildNarrative(params: {
  transactions: readonly ExtractedTransaction[];
  bankName: string;
  maskedAccount: string;
  scamType: ScamType;
  baseDate: Date | null;
}): string {
  const when = params.baseDate ? ` on ${formatIstForNarrative(params.baseDate)} IST` : "";
  const category =
    params.scamType === "otp_or_coercion"
      ? "An unknown person reportedly impersonated a bank official and obtained an OTP or otherwise coerced the transfer."
      : "Funds were reportedly moved without the complainant's authorisation.";

  if (params.transactions.length === 0) {
    return `The complainant reported a financial cyber incident${when}. ${category} No transaction amount or UTR has been confirmed yet. Reported for urgent 1930 and NCRP action.`;
  }

  const total = params.transactions.reduce((sum, transaction) => sum + transaction.amount_inr, 0);
  const upi = params.transactions.find((transaction) => transaction.beneficiary_upi.length > 0)
    ?.beneficiary_upi;
  const destination = upi ? ` through UPI to ${upi}` : "";
  const utrList = params.transactions
    .map((transaction) => transaction.utr_12digit)
    .filter((utr) => utr.length > 0);
  const utrSentence = utrList.length > 0 ? ` UTR(s) reported: ${utrList.join(", ")}.` : "";
  const count = params.transactions.length;

  return (
    `The complainant reported an unauthorised financial cyber incident${when}. ` +
    `${formatInrPlain(total)} was debited from ${params.bankName} account ending ${params.maskedAccount} ` +
    `across ${count} transaction${count === 1 ? "" : "s"}${destination}.${utrSentence} ` +
    `${category} The complainant states that the transaction${count === 1 ? " was" : "s were"} not authorised. ` +
    `Reported during the golden hour for urgent transaction freeze, chargeback and NCRP filing.`
  );
}

function detectSourceConflict(
  spokenUtrs: readonly string[],
  smsUtrs: readonly string[],
  transactions: readonly ExtractedTransaction[],
): boolean {
  if (spokenUtrs.length > 0 && smsUtrs.length > 0) {
    const anyShared = spokenUtrs.some((utr) => smsUtrs.includes(utr));
    if (!anyShared) return true;
  }

  for (const transaction of transactions) {
    if (
      transaction.utr_12digit.length > 0 &&
      smsUtrs.length > 0 &&
      !smsUtrs.includes(transaction.utr_12digit)
    ) {
      return true;
    }
  }

  const byAmount = new Map<number, Set<string>>();
  for (const transaction of transactions) {
    if (transaction.utr_12digit.length === 0) continue;
    const existing = byAmount.get(transaction.amount_inr) ?? new Set<string>();
    existing.add(transaction.utr_12digit);
    byAmount.set(transaction.amount_inr, existing);
  }
  return [...byAmount.values()].some((utrs) => utrs.size > 1);
}

function buildWarnings(params: {
  intent: Intent;
  utrs: readonly string[];
  transactions: readonly ExtractedTransaction[];
  conflict: boolean;
  ackValue: string | null;
  ackCandidate: string | null;
}): string[] {
  const warnings: string[] = [];

  for (const utr of params.utrs) {
    if (!isValidUtr12(utr)) {
      warnings.push(
        `UTR ${utr} sirf ${utr.length} digits ka hai; 12 digits chahiye. Bank statement se dobara verify karein.`,
      );
    }
  }

  if (params.conflict) {
    warnings.push(
      "Spoken aur SMS UTR match nahi kar rahe. Bank statement se UTR verify karein before filing.",
    );
  }

  if (params.intent === "ACK_UPDATE" && params.ackValue === null) {
    warnings.push(
      params.ackCandidate
        ? `Acknowledgement ${params.ackCandidate} valid nahi hai; 14 digits aur pehla digit 3 hona chahiye.`
        : "14-digit 1930 acknowledgement number nahi mila. 1930 SMS se number dobara check karein.",
    );
  }

  if (params.intent === "INTAKE" && params.transactions.length === 0) {
    warnings.push(
      "Koi debit transaction clearly nahi mila. Amount, bank aur UTR dobara likhein.",
    );
  }

  const unique = [...new Set(warnings.map((warning) => warning.slice(0, 300)))];
  return unique.slice(0, 20);
}

/**
 * Deterministic, offline extraction path. First-class: this must handle every
 * sample chip without a Gemini key or network access.
 */
export function extractFallback(input: FallbackExtractionInput): ExtractionResult {
  const llmMode = input.llmMode ?? "fallback";
  const spoken = normalizeText(input.text);
  const sms = input.smsText ? normalizeText(input.smsText) : "";
  const combined = `${spoken} ${sms}`.trim();

  const spokenAmounts = extractAmounts(spoken);
  const smsAmounts = extractAmounts(sms);
  const amounts = spokenAmounts.length > 0 ? spokenAmounts : smsAmounts;

  const spokenUtrs = extractUtrs(spoken);
  const smsUtrs = extractUtrs(sms);
  const utrs = spokenUtrs.length > 0 ? spokenUtrs : smsUtrs;

  const ack = extractAck(combined);
  const ackMentioned = ACK_KEYWORD_PATTERN.test(combined);
  const intent: Intent =
    ack.value !== null || (ackMentioned && amounts.length === 0) ? "ACK_UPDATE" : "INTAKE";

  const bankName = detectBank(combined);
  const spokenAccount = extractMaskedAccount(spoken);
  const maskedAccount = spokenAccount !== "XXXX" ? spokenAccount : extractMaskedAccount(sms);
  const upis = extractUpis(combined);
  const phoneNumbers = extractPhones(combined);
  const urlsAndApps = extractUrlsAndApps(combined);
  const scamType = detectScamType(combined);
  const complainant = extractComplainant(combined);
  const beneficiaryUpi = upis[0] ?? "";
  const baseDate = detectBaseDate(spoken, sms, input.now);

  const transactions: ExtractedTransaction[] =
    intent === "ACK_UPDATE"
      ? []
      : amounts.map((amount, index) => {
          const timestamp =
            baseDate === null
              ? ""
              : toIstIso(new Date(baseDate.getTime() + index * 60_000));
          return {
            bank_name: bankName,
            masked_account: maskedAccount,
            amount_inr: amount,
            timestamp_ist: timestamp,
            utr_12digit: utrs[index] ?? "",
            beneficiary_upi: beneficiaryUpi,
            source_conflict_flag: false,
          };
        });

  const conflict = detectSourceConflict(spokenUtrs, smsUtrs, transactions);
  if (conflict) {
    for (const transaction of transactions) {
      transaction.source_conflict_flag = true;
    }
  }

  const suspectIdentifiers: SuspectIdentifiers = {
    phone_numbers: phoneNumbers,
    upi_ids: upis,
    urls_or_apps: urlsAndApps,
  };

  const warnings = buildWarnings({
    intent,
    utrs,
    transactions,
    conflict,
    ackValue: ack.value,
    ackCandidate: ack.candidate,
  });

  const narrative =
    intent === "ACK_UPDATE" && ack.value !== null
      ? "1930 acknowledgement recorded; intake details pending."
      : buildNarrative({
          transactions,
          bankName,
          maskedAccount,
          scamType,
          baseDate,
        });

  return {
    intent,
    scam_type: scamType,
    chronological_narrative: narrative.slice(0, 12_000),
    transactions,
    suspect_identifiers: suspectIdentifiers,
    complainant,
    ack_number_14digit: ack.value,
    warnings,
    llm_mode: llmMode,
  };
}

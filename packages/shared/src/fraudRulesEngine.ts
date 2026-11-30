import {
  BANK_FRAUD_DESKS,
  FALLBACK_BANK_DESK,
  RBI_RULES,
} from "./constants.js";
import type {
  BankDeskInfo,
  CaseDerived,
  CaseRecord,
  DeadlineSet,
  NcprBlocks,
  RbiLetter,
  SmallValueRuleInfo,
  Transaction,
  UndoState,
  UrgencyInfo,
  UtrIntegritySummary,
} from "./types.js";

/**
 * Deterministic regulatory and formatting engine.
 * The LLM must never be asked to calculate any value in this file.
 *
 * This file is intentionally the frozen contract. The engine implementation
 * and its unit tests live alongside it.
 */

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const IST_OFFSET_SUFFIX = "+05:30";
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const GOLDEN_HOUR_MINUTES = 60;
const NCPR_WINDOW_MINUTES = 24 * 60;

const INR_PLAIN_FORMATTER = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

const UTR_FORMAT = /^\d{12}$/;
const ACK_FORMAT = /^3\d{13}$/;
const DATE_ONLY_FORMAT = /^\d{4}-\d{2}-\d{2}$/;
const ZONELESS_DATETIME_FORMAT =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?$/;
const TRAILING_ZONE_FORMAT = /(?:[zZ]|[+-]\d{2}:?\d{2})$/;

const AFFIX_TOKEN_FORMAT =
  /^([^\p{L}\p{N}]*)(\p{L}+|\d+(?:\.\d+)?)([^\p{L}\p{N}]*)$/u;

type NumberTokenKind = "number" | "word" | "repeat";

interface NumberToken {
  partIndex: number;
  prefix: string;
  suffix: string;
  core: string;
  kind: NumberTokenKind;
  value: number;
  removed: boolean;
}

const NUMBER_WORDS = new Map<string, number>([
  ["shunya", 0],
  ["zero", 0],
  ["ek", 1],
  ["ik", 1],
  ["do", 2],
  ["teen", 3],
  ["tin", 3],
  ["char", 4],
  ["chaar", 4],
  ["panch", 5],
  ["paanch", 5],
  ["chhe", 6],
  ["chhah", 6],
  ["chheh", 6],
  ["saat", 7],
  ["aath", 8],
  ["nau", 9],
  ["das", 10],
  ["gyarah", 11],
  ["gyaarah", 11],
  ["barah", 12],
  ["baarah", 12],
  ["terah", 13],
  ["chaudah", 14],
  ["chauda", 14],
  ["pandrah", 15],
  ["pandra", 15],
  ["solah", 16],
  ["sola", 16],
  ["satrah", 17],
  ["satra", 17],
  ["atharah", 18],
  ["athara", 18],
  ["unnis", 19],
  ["unnees", 19],
  ["bees", 20],
  ["bis", 20],
  ["tees", 30],
  ["chalis", 40],
  ["chalees", 40],
  ["pachas", 50],
  ["pachchas", 50],
  ["pachpan", 55],
  ["pachchpan", 55],
  ["sau", 100],
  ["hazaar", 1000],
  ["hazar", 1000],
  ["hajaar", 1000],
  ["hazaron", 1000],
  ["lakh", 100000],
  ["lakhs", 100000],
  ["lac", 100000],
  ["crore", 10000000],
  ["crores", 10000000],
  ["karod", 10000000],
  ["sava", 1.25],
  ["savva", 1.25],
  ["dedh", 1.5],
  ["dhai", 2.5],
  ["dhaai", 2.5],
]);

const MULTIPLIER_VALUES = new Set([100, 1000, 100000, 10000000]);

export function isValidUtr12(input: string): boolean {
  return UTR_FORMAT.test(input.trim());
}

export function formatUtrChunks(input: string): string {
  return splitUtrChunks(input).join(" — ");
}

export function splitUtrChunks(input: string): string[] {
  const digits = input.replace(/\D/g, "");
  const chunks: string[] = [];
  for (let i = 0; i < digits.length; i += 4) {
    chunks.push(digits.slice(i, i + 4));
  }
  return chunks;
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatIstDateTime(input: string | Date | null): string {
  if (!input) return "Samay darj nahi";
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "Samay darj nahi";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function sanitizeNcprText(input: string): string {
  return input
    .replace(/<[^>]*>/g, "")
    .replace(/[<>]/g, "")
    .replace(/[@#%$]/g, "");
}

export function normalizeHinglishNumberWords(input: string): string {
  const parts = input.split(/(\s+)/);
  const tokens: NumberToken[] = [];

  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    if (part === undefined || part.length === 0 || /^\s+$/.test(part)) continue;
    const match = AFFIX_TOKEN_FORMAT.exec(part);
    if (!match) continue;
    const prefix = match[1] ?? "";
    const core = match[2] ?? "";
    const suffix = match[3] ?? "";
    if (core.length === 0) continue;

    const lower = core.toLowerCase();
    if (core === "double" || core === "triple") {
      tokens.push({
        partIndex: index,
        prefix,
        suffix,
        core: lower,
        kind: "repeat",
        value: 0,
        removed: false,
      });
      continue;
    }

    if (/^\d+(?:\.\d+)?$/.test(core)) {
      const value = Number(core);
      if (!Number.isFinite(value)) continue;
      tokens.push({
        partIndex: index,
        prefix,
        suffix,
        core,
        kind: "number",
        value,
        removed: false,
      });
      continue;
    }

    const wordValue = NUMBER_WORDS.get(lower);
    if (wordValue === undefined) continue;
    tokens.push({
      partIndex: index,
      prefix,
      suffix,
      core: lower,
      kind: "word",
      value: wordValue,
      removed: false,
    });
  }

  // "double 5" -> "55", "triple 7" -> "777". Only single spoken digits.
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!token || token.removed || token.kind !== "repeat") continue;
    const next = tokens[index + 1];
    if (!next || next.removed || next.partIndex !== token.partIndex + 2) continue;

    let digit: number | null = null;
    if (next.kind === "number" && /^\d$/.test(next.core)) {
      digit = Number(next.core);
    } else if (
      next.kind === "word" &&
      Number.isInteger(next.value) &&
      next.value >= 0 &&
      next.value <= 9
    ) {
      digit = next.value;
    }
    if (digit === null) continue;

    const repeats = token.core === "triple" ? 3 : 2;
    token.core = String(digit).repeat(repeats);
    token.kind = "word";
    token.value = Number(token.core);
    token.suffix = `${next.prefix}${next.suffix}`;
    parts[next.partIndex] = `${next.prefix}${next.suffix}`;
    next.removed = true;
  }

  const active = tokens.filter((token) => !token.removed);
  let cursor = 0;
  while (cursor < active.length) {
    let end = cursor;
    while (end + 1 < active.length) {
      const current = active[end];
      const next = active[end + 1];
      if (!current || !next || next.partIndex !== current.partIndex + 2) break;
      end += 1;
    }

    const run = active.slice(cursor, end + 1);
    const first = run[0];
    const last = run[run.length - 1];
    const parsed = parseNumberRun(run);
    const hasWord = run.some((token) => token.kind === "word");

    if (first !== undefined && last !== undefined && parsed !== null && hasWord) {
      const formatted = formatWordNumber(parsed);
      if (formatted !== null) {
        parts[first.partIndex] = `${first.prefix}${formatted}${last.suffix}`;
        for (let index = first.partIndex + 1; index <= last.partIndex; index += 1) {
          parts[index] = "";
        }
      }
    }

    cursor = end + 1;
  }

  return parts.join("").replace(/[ \t]{2,}/g, " ").trim();
}

function parseNumberRun(tokens: readonly NumberToken[]): number | null {
  let total = 0;
  let current = 0;

  for (const token of tokens) {
    if (token.kind === "repeat") return null;
    if (!Number.isFinite(token.value)) return null;

    if (token.kind === "word") {
      if (token.value === 100) {
        current = (current === 0 ? 1 : current) * 100;
      } else if (MULTIPLIER_VALUES.has(token.value)) {
        total += (current === 0 ? 1 : current) * token.value;
        current = 0;
      } else {
        current += token.value;
      }
    } else {
      current += token.value;
    }
  }

  const value = total + current;
  return Number.isFinite(value) ? value : null;
}

function formatWordNumber(value: number): string | null {
  if (!Number.isFinite(value)) return null;
  if (Number.isInteger(value)) return String(value);
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

interface AliasMatch {
  alias: string;
  desk: BankDeskInfo;
  order: number;
}

const BANK_ALIASES: readonly AliasMatch[] = BANK_FRAUD_DESKS.flatMap(
  (entry, order): AliasMatch[] =>
    entry.aliases.map((alias) => ({
      alias: alias.toLowerCase(),
      desk: {
        requested_name: "",
        display_name: entry.display_name,
        helpline: entry.helpline,
        portal_url: entry.portal_url,
        note: entry.note,
      },
      order,
    })),
).sort((left, right) => {
  if (right.alias.length !== left.alias.length) {
    return right.alias.length - left.alias.length;
  }
  return left.order - right.order;
});

export function matchBankDesk(bankName: string): BankDeskInfo {
  const requested = bankName.trim();
  const normalized = requested.toLowerCase().replace(/\s+/g, " ");

  for (const candidate of BANK_ALIASES) {
    if (normalized.includes(candidate.alias)) {
      return {
        requested_name: requested,
        display_name: candidate.desk.display_name,
        helpline: candidate.desk.helpline,
        portal_url: candidate.desk.portal_url,
        note: candidate.desk.note,
      };
    }
  }

  return {
    requested_name: requested,
    display_name: FALLBACK_BANK_DESK.display_name,
    helpline: FALLBACK_BANK_DESK.helpline,
    portal_url: FALLBACK_BANK_DESK.portal_url,
    note: FALLBACK_BANK_DESK.note,
  };
}

export function addWorkingDays(start: Date, workingDays: number): Date {
  const startMs = start.getTime();
  if (!Number.isFinite(startMs)) return new Date(startMs);

  const count = Number.isFinite(workingDays)
    ? Math.max(0, Math.trunc(workingDays))
    : 0;

  // IST is a fixed +05:30 offset with no DST, so shifting the epoch into the
  // IST wall clock and using UTC getters gives deterministic calendar math.
  let cursor = startMs + IST_OFFSET_MS;
  let remaining = count;
  while (remaining > 0) {
    cursor += DAY_MS;
    const dayOfWeek = new Date(cursor).getUTCDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
      remaining -= 1;
    }
  }

  return new Date(cursor - IST_OFFSET_MS);
}

export function computeDeadlines(
  incidentAt: string | null,
  totalAmountInr: number,
  now: Date = new Date(),
): DeadlineSet {
  const incident = parseIstTimestamp(incidentAt);
  const incidentIso = incident ? incident.toISOString() : null;
  const threeWorkingDayDeadline = incident
    ? addWorkingDays(incident, RBI_RULES.zeroLiabilityWorkingDays).toISOString()
    : null;
  const tenWorkingDayCreditDate = incident
    ? addWorkingDays(
        incident,
        RBI_RULES.provisionalCreditWorkingDays,
      ).toISOString()
    : null;
  const fiveCalendarDayDeadline = incident
    ? new Date(
        incident.getTime() + RBI_RULES.smallValueWindowCalendarDays * DAY_MS,
      ).toISOString()
    : null;

  const smallValueRule = buildSmallValueRule(fiveCalendarDayDeadline, now);
  const urgency = buildUrgency(incident, now);
  const safeTotal = Number.isFinite(totalAmountInr) ? totalAmountInr : 0;

  return {
    incident_at_ist: incidentIso,
    three_working_day_deadline: threeWorkingDayDeadline,
    ten_working_day_credit_date: tenWorkingDayCreditDate,
    five_calendar_day_deadline: fiveCalendarDayDeadline,
    small_value_rule: smallValueRule,
    urgency,
    e_zero_fir_eligible: safeTotal > RBI_RULES.eZeroFirThresholdInr,
  };
}

function buildSmallValueRule(
  fiveCalendarDayDeadline: string | null,
  now: Date,
): SmallValueRuleInfo {
  const effectiveAt = parseIstTimestamp(
    `${RBI_RULES.smallValueEffectiveDateIso}T00:00:00${IST_OFFSET_SUFFIX}`,
  );
  const nowMs = now.getTime();
  const active =
    effectiveAt !== null &&
    Number.isFinite(nowMs) &&
    nowMs >= effectiveAt.getTime();

  const cap = formatInr(RBI_RULES.smallValueCapInr);

  return {
    effective_date: RBI_RULES.smallValueEffectiveDateIso,
    active,
    five_calendar_day_deadline: fiveCalendarDayDeadline,
    cap_inr: RBI_RULES.smallValueCapInr,
    percent: RBI_RULES.smallValueCompensationPercent,
    notice_en: `From 1 Jan 2027, the RBI small-value cyber-fraud rule caps relief at ${cap} per incident and covers ${RBI_RULES.smallValueCompensationPercent}% of the loss when the complaint is filed within five calendar days.`,
    notice_hi: `1 जनवरी 2027 से RBI के छोटे मूल्य वाले साइबर-धोखाधड़ी नियम में प्रति घटना ${cap} तक राहत और नुकसान का ${RBI_RULES.smallValueCompensationPercent}% भुगतान मिलेगा, बशर्ते शिकायत पाँच कैलेंडर दिनों में दर्ज हो।`,
  };
}

function buildUrgency(incident: Date | null, now: Date): UrgencyInfo {
  if (!incident) return activeSessionUrgency();

  const incidentMs = incident.getTime();
  const nowMs = now.getTime();
  if (!Number.isFinite(incidentMs) || !Number.isFinite(nowMs)) {
    return activeSessionUrgency();
  }

  const elapsedMs = nowMs - incidentMs;
  if (elapsedMs < 0) return activeSessionUrgency();

  const elapsedMinutes = Math.floor(elapsedMs / MINUTE_MS);

  if (elapsedMs <= GOLDEN_HOUR_MINUTES * MINUTE_MS) {
    const remaining = Math.max(
      0,
      Math.ceil(
        (GOLDEN_HOUR_MINUTES * MINUTE_MS - elapsedMs) / MINUTE_MS,
      ),
    );
    return {
      tier: "golden_hour",
      title_en: "Golden Hour — Peak CFCFRMS Freeze Window",
      title_hi: "गोल्डन आवर — CFCFRMS फ्रीज़ विंडो",
      elapsed_minutes: elapsedMinutes,
      minutes_remaining: remaining,
      window_closes_at: new Date(
        incidentMs + GOLDEN_HOUR_MINUTES * MINUTE_MS,
      ).toISOString(),
      detail_en: `Call 1930 immediately. About ${elapsedMinutes} minute(s) have passed and the 60-minute freeze window closes in ${remaining} minute(s). A fast freeze request gives the best chance of stopping the transfer.`,
      detail_hi: `अभी 1930 पर कॉल करें। लगभग ${elapsedMinutes} मिनट बीत चुके हैं और 60 मिनट की फ्रीज़ विंडो ${remaining} मिनट में बंद होगी। तेज़ फ्रीज़ रिक्वेस्ट से पैसा रोकने की सबसे अच्छी संभावना रहती है।`,
    };
  }

  if (elapsedMs <= NCPR_WINDOW_MINUTES * MINUTE_MS) {
    const remaining = Math.max(
      0,
      Math.ceil((NCPR_WINDOW_MINUTES * MINUTE_MS - elapsedMs) / MINUTE_MS),
    );
    return {
      tier: "ncpr_window",
      title_en: "NCRP Window — Account Lien Window",
      title_hi: "NCRP विंडो — अकाउंट लियन विंडो",
      elapsed_minutes: elapsedMinutes,
      minutes_remaining: remaining,
      window_closes_at: new Date(
        incidentMs + NCPR_WINDOW_MINUTES * MINUTE_MS,
      ).toISOString(),
      detail_en: `The 60-minute freeze window has closed, but the 24-hour account-lien window is still open. File the complaint on cybercrime.gov.in and call 1930; about ${remaining} minute(s) remain.`,
      detail_hi: `60 मिनट की फ्रीज़ विंडो बंद हो चुकी है, लेकिन 24 घंटे की अकाउंट-लियन विंडो अभी खुली है। cybercrime.gov.in पर शिकायत दर्ज करें और 1930 पर कॉल करें; लगभग ${remaining} मिनट बाकी हैं।`,
    };
  }

  return {
    tier: "overdue",
    title_en: "Overdue — Report Immediately",
    title_hi: "समय समाप्त — तुरंत रिपोर्ट करें",
    elapsed_minutes: elapsedMinutes,
    minutes_remaining: 0,
    window_closes_at: null,
    detail_en:
      "More than 24 hours have passed since the debit. File the NCRP complaint and submit the RBI zero-liability letter to your bank today; keep every SMS, UTR and bank statement.",
    detail_hi:
      "डेबिट के 24 घंटे से अधिक बीत चुके हैं। आज ही NCRP शिकायत दर्ज करें और बैंक को RBI ज़ीरो-लायबिलिटी पत्र दें; हर SMS, UTR और बैंक स्टेटमेंट सुरक्षित रखें।",
  };
}

function activeSessionUrgency(): UrgencyInfo {
  return {
    tier: "active_session",
    title_en: "Active Session — Confirm Incident Time",
    title_hi: "सक्रिय सत्र — घटना का समय पुष्टि करें",
    elapsed_minutes: null,
    minutes_remaining: null,
    window_closes_at: null,
    detail_en:
      "The incident time is missing, unreadable, or in the future, so a live countdown is not safe. Confirm the exact debit time from the bank SMS to calculate the 60-minute and 24-hour windows.",
    detail_hi:
      "घटना का समय मौजूद नहीं है, पढ़ा नहीं जा सका, या भविष्य का है, इसलिए लाइव काउंटडाउन सुरक्षित नहीं है। 60 मिनट और 24 घंटे की विंडो निकालने के लिए बैंक SMS से सही डेबिट समय की पुष्टि करें।",
  };
}

export function computeUtrIntegrity(
  transactions: Transaction[],
): UtrIntegritySummary {
  const invalidTransactionIds: string[] = [];
  const conflictTransactionIds: string[] = [];
  let validCount = 0;

  for (const transaction of transactions) {
    const utr = typeof transaction.utr_12digit === "string"
      ? transaction.utr_12digit
      : "";
    if (isValidUtr12(utr)) {
      validCount += 1;
    } else {
      invalidTransactionIds.push(transaction.id);
    }
    if (transaction.source_conflict_flag) {
      conflictTransactionIds.push(transaction.id);
    }
  }

  const total = transactions.length;
  const allValid =
    total > 0 && validCount === total && conflictTransactionIds.length === 0;

  return {
    total_transactions: total,
    valid_count: validCount,
    invalid_transaction_ids: invalidTransactionIds,
    conflict_transaction_ids: conflictTransactionIds,
    all_valid: allValid,
    dossier_blocked: !allValid,
  };
}

export function buildNcprBlocks(caseRecord: CaseRecord): NcprBlocks {
  const transactions = caseRecord.transactions;
  const earliest = findEarliestTransaction(transactions);
  const total = sumAmounts(transactions);
  const banks = uniqueNonEmpty(
    transactions.map((transaction) => matchBankDesk(transaction.bank_name).display_name),
  );
  const accounts = uniqueNonEmpty(
    transactions.map((transaction) => transaction.masked_account),
  );
  const ack = (caseRecord.ack_number_14digit ?? "").trim();
  const narrative = truncateText(caseRecord.chronological_narrative.trim(), 1200);

  const incidentLabel = earliest
    ? formatIstWithZone(earliest.at)
    : "Not recorded";

  const incidentLines = [
    "Incident type: Unauthorized electronic financial cyber fraud",
    `Case ID: ${caseRecord.id}`,
    `Scam type: ${caseRecord.scam_type.replace(/_/g, " ")}`,
    `Bank: ${banks.length > 0 ? banks.join(", ") : FALLBACK_BANK_DESK.display_name}`,
    `Masked account: ${accounts.length > 0 ? accounts.join(", ") : "Not recorded"}`,
    `Incident date and time (IST): ${incidentLabel}`,
    `Number of transactions: ${transactions.length}`,
    `Total amount debited: ${formatAmountPlain(total)}`,
    `1930 acknowledgement: ${ack.length > 0 ? ack : "Not yet received"}`,
    `Narrative: ${narrative.length > 0 ? narrative : "Not recorded"}`,
  ];

  const transactionLines: string[] = [
    "Transactions (amount in INR; time in IST):",
  ];
  if (transactions.length === 0) {
    transactionLines.push("No transactions recorded.");
  } else {
    transactions.forEach((transaction, index) => {
      const utr = digitsOnly(transaction.utr_12digit);
      const upi = transaction.beneficiary_upi.trim();
      transactionLines.push(
        `${index + 1}. ${formatIstWithZone(transaction.timestamp_ist)} | ${matchBankDesk(transaction.bank_name).display_name} | A/C ${transaction.masked_account.trim() || "not recorded"} | ${formatAmountPlain(transaction.amount_inr)} | UTR ${utr.length > 0 ? utr : "not available"} | Beneficiary UPI ${upi.length > 0 ? upi : "not recorded"}`,
      );
    });
  }
  transactionLines.push(`Total: ${formatAmountPlain(total)}`);

  const suspect = caseRecord.suspect_identifiers;
  const suspectLines = [
    `Suspect phone numbers: ${joinList(suspect.phone_numbers)}`,
    `Suspect UPI IDs: ${joinList(suspect.upi_ids)}`,
    `Suspect URLs or apps: ${joinList(suspect.urls_or_apps)}`,
  ];

  return {
    incident_details: sanitizeNcprText(incidentLines.join("\n")),
    transactions: sanitizeNcprText(transactionLines.join("\n")),
    suspect_details: sanitizeNcprText(suspectLines.join("\n")),
  };
}

export function buildRbiLetter(
  caseRecord: CaseRecord,
  bankDesk: BankDeskInfo,
  deadlines: DeadlineSet,
  now: Date = new Date(),
): RbiLetter {
  const transactions = caseRecord.transactions;
  const total = sumAmounts(transactions);
  const caseId = safeText(caseRecord.id) || "Not available";
  const bankName = safeText(bankDesk.display_name) || FALLBACK_BANK_DESK.display_name;
  const accounts = uniqueNonEmpty(
    transactions.map((transaction) => safeText(transaction.masked_account)),
  );
  const ack = safeText(caseRecord.ack_number_14digit ?? "");
  const complainantName = safeText(caseRecord.complainant.name ?? "") || "Complainant";
  const contactParts = [
    safeText(caseRecord.complainant.mobile ?? ""),
    safeText(caseRecord.complainant.email ?? ""),
  ].filter((value) => value.length > 0);
  const contactLine =
    contactParts.length > 0 ? contactParts.join(" / ") : "As recorded with the bank";

  const incident = deadlines.incident_at_ist
    ? formatIstWithZone(deadlines.incident_at_ist)
    : "Not available";
  const threeDayDeadline = deadlines.three_working_day_deadline
    ? formatIstWithZone(deadlines.three_working_day_deadline)
    : "within three working days of this letter";
  const tenDayCreditDate = deadlines.ten_working_day_credit_date
    ? formatIstWithZone(deadlines.ten_working_day_credit_date)
    : "within ten working days of this letter";
  const generatedAt = formatIstWithZone(now);

  const transactionLines =
    transactions.length === 0
      ? ["No transactions are recorded in the case file."]
      : transactions.map((transaction, index) => {
          const utr = digitsOnly(transaction.utr_12digit);
          const upi = safeText(transaction.beneficiary_upi) || "not recorded";
          const account = safeText(transaction.masked_account) || "not recorded";
          return `${index + 1}. Amount: ${formatAmountPlain(transaction.amount_inr)} | Date/time (IST): ${formatIstWithZone(transaction.timestamp_ist)} | UTR: ${utr.length > 0 ? utr : "not available"} | Beneficiary UPI: ${upi} | Masked account: ${account}`;
        });

  const body = [
    "To,",
    "The Head, Level-1 Fraud Desk",
    bankName,
    "",
    `Date: ${generatedAt}`,
    `Case reference: ${caseId}`,
    "",
    `Subject: Unauthorized electronic transaction — zero-liability claim (Case ${caseId})`,
    "",
    "Dear Sir or Madam,",
    "",
    `I am filing a formal complaint about an unauthorized electronic transaction in my account with ${bankName}. I did not authorise this transaction and did not receive any benefit from it.`,
    "",
    `Incident date and time (IST): ${incident}`,
    `Masked account: ${accounts.length > 0 ? accounts.join(", ") : "Not recorded"}`,
    `Complainant: ${complainantName}`,
    `Contact: ${contactLine}`,
    ...(ack.length > 0 ? [`1930 acknowledgement number: ${ack}`] : []),
    "",
    "Transaction details:",
    ...transactionLines,
    "",
    `Total unauthorized debits: ${formatAmountPlain(total)}`,
    "",
    "Relief requested:",
    "1. Treat the transaction(s) above as unauthorized electronic transactions and extend zero liability under the Reserve Bank of India customer-protection framework for unauthorized electronic banking transactions. Please confirm in writing which RBI circular applies to this incident; I have deliberately not assumed a circular number.",
    `2. Acknowledge this complaint in writing within three working days, by ${threeDayDeadline}.`,
    `3. Provide provisional credit for the full disputed amount within ten working days, by ${tenDayCreditDate}.`,
    "4. Preserve all transaction logs, UTR records, device and IP data, and beneficiary details until the complaint is resolved.",
    "5. Do not close the complaint without a written decision and the basis for that decision.",
    "",
    "I have also reported the incident through the 1930 helpline and the National Cyber Crime Reporting Portal. Please send all communication in writing.",
    "",
    "Yours faithfully,",
    complainantName,
    contactLine,
  ].join("\n");

  return {
    addressee: bankName,
    subject: `Unauthorized electronic transaction — zero-liability claim (Case ${caseId})`,
    body,
    generated_at_ist: generatedAt,
  };
}

export function deriveCase(
  caseRecord: CaseRecord,
  now: Date = new Date(),
): CaseDerived {
  const transactions = caseRecord.transactions;
  const total = sumAmounts(transactions);
  const utrIntegrity = computeUtrIntegrity(transactions);
  const earliest = findEarliestTransaction(transactions);
  const incidentIso = earliest ? earliest.at.toISOString() : null;
  const deadlines = computeDeadlines(incidentIso, total, now);
  const bankSource = earliest
    ? earliest.transaction.bank_name
    : transactions[0]?.bank_name ?? "";
  const bankDesk = matchBankDesk(bankSource);
  const ncprBlocks = buildNcprBlocks(caseRecord);
  const rbiLetter = buildRbiLetter(caseRecord, bankDesk, deadlines, now);
  const ack = (caseRecord.ack_number_14digit ?? "").trim();
  const ackValid = ACK_FORMAT.test(ack);

  return {
    utr_integrity: utrIntegrity,
    deadlines,
    bank_desk: bankDesk,
    total_amount_inr: total,
    ncpr_blocks: ncprBlocks,
    rbi_letter: rbiLetter,
    ack_valid: ackValid,
    phase2_unlocked: ackValid,
  };
}

function parseIstTimestamp(input: string | null): Date | null {
  if (input === null) return null;
  const trimmed = input.trim();
  if (trimmed.length === 0) return null;

  let candidate = trimmed;
  if (DATE_ONLY_FORMAT.test(candidate)) {
    candidate = `${candidate}T00:00:00${IST_OFFSET_SUFFIX}`;
  } else if (ZONELESS_DATETIME_FORMAT.test(candidate)) {
    candidate = candidate.replace(" ", "T");
    if (!TRAILING_ZONE_FORMAT.test(candidate)) {
      candidate = `${candidate}${IST_OFFSET_SUFFIX}`;
    }
  }

  const date = new Date(candidate);
  return Number.isNaN(date.getTime()) ? null : date;
}

function findEarliestTransaction(
  transactions: readonly Transaction[],
): { transaction: Transaction; at: Date } | null {
  let best: { transaction: Transaction; at: Date } | null = null;
  for (const transaction of transactions) {
    const at = parseIstTimestamp(transaction.timestamp_ist);
    if (!at) continue;
    if (!best || at.getTime() < best.at.getTime()) {
      best = { transaction, at };
    }
  }
  return best;
}

function sumAmounts(transactions: readonly Transaction[]): number {
  let total = 0;
  for (const transaction of transactions) {
    total += Number.isFinite(transaction.amount_inr) ? transaction.amount_inr : 0;
  }
  return total;
}

function uniqueNonEmpty(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (trimmed.length === 0 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

function joinList(values: readonly string[]): string {
  const cleaned = uniqueNonEmpty(values);
  return cleaned.length > 0 ? cleaned.join(", ") : "None recorded";
}

function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1).trimEnd()}…`;
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

function safeText(value: string): string {
  return value
    .replace(/<[^>]*>/g, "")
    .replace(/[<>]/g, "")
    .trim();
}

function formatAmountPlain(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `INR ${INR_PLAIN_FORMATTER.format(safe)}`;
}

function formatIstWithZone(input: string | Date | null): string {
  const formatted = formatIstDateTime(input);
  return formatted === "Samay darj nahi" ? "Not available" : `${formatted} IST`;
}

export interface UndoRecord<T> {
  value: T;
  created_at: string;
  expires_at: string;
}

export class UndoManager<T> {
  constructor(
    private readonly ttlMs: number = 10_000,
    private readonly clock: () => Date = () => new Date(),
    private snapshot: UndoRecord<T> | null = null,
  ) {}

  capture(value: T): void {
    const now = this.clock();
    this.snapshot = {
      value,
      created_at: now.toISOString(),
      expires_at: new Date(now.getTime() + this.ttlMs).toISOString(),
    };
  }

  state(): UndoState {
    if (!this.snapshot) {
      return { available: false, expires_at: null, seconds_remaining: 0 };
    }
    const remainingMs =
      new Date(this.snapshot.expires_at).getTime() - this.clock().getTime();
    if (remainingMs <= 0) {
      this.snapshot = null;
      return { available: false, expires_at: null, seconds_remaining: 0 };
    }
    return {
      available: true,
      expires_at: this.snapshot.expires_at,
      seconds_remaining: Math.ceil(remainingMs / 1000),
    };
  }

  restore(): T | null {
    if (!this.state().available || !this.snapshot) return null;
    const value = this.snapshot.value;
    this.snapshot = null;
    return value;
  }

  getRecord(): UndoRecord<T> | null {
    return this.state().available ? this.snapshot : null;
  }

  setRecord(record: UndoRecord<T> | null): void {
    this.snapshot = record;
  }

  clear(): void {
    this.snapshot = null;
  }
}

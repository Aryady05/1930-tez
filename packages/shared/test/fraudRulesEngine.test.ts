import { describe, expect, it } from "vitest";
import { addWorkingDays, buildNcprBlocks, computeDeadlines, computeUtrIntegrity, deriveCase, formatUtrChunks, isValidUtr12, matchBankDesk, normalizeHinglishNumberWords, sanitizeNcprText, UndoManager, type CaseRecord, type Transaction } from "../src/index.js";

function tx(overrides: Partial<Transaction> = {}): Transaction {
  return { id: "tx-1", bank_name: "HDFC Bank", masked_account: "XXXX4412", amount_inr: 45000, timestamp_ist: "2026-11-27T10:00:00+05:30", utr_12digit: "633018492011", beneficiary_upi: "rahul.pay@okaxis", source_conflict_flag: false, utr_valid: true, ...overrides };
}
function record(transactions: Transaction[]): CaseRecord {
  return { id: "case-test", created_at: "2026-11-27T10:00:00+05:30", updated_at: "2026-11-27T10:00:00+05:30", source: "manual", demo_variant: null, scam_type: "unauthorized_breach", chronological_narrative: "The complainant reported an unauthorized debit.", transactions, suspect_identifiers: { phone_numbers: ["9999900000"], upi_ids: ["rahul.pay@okaxis"], urls_or_apps: [] }, complainant: { name: null, mobile: null, email: null }, ack_number_14digit: "31904567891234" };
}

describe("UTR guard", () => {
  it("validates exact 12 digits and formats chunks", () => {
    expect(isValidUtr12("633018492011")).toBe(true);
    expect(isValidUtr12(" 633018492011 ")).toBe(true);
    expect(isValidUtr12("63301849201")).toBe(false);
    expect(isValidUtr12("6330184920112")).toBe(false);
    expect(isValidUtr12("63301849A011")).toBe(false);
    expect(formatUtrChunks("633018492011")).toBe("6330 — 1849 — 2011");
  });
  it("recomputes invalid and mismatch flags and blocks empty records", () => {
    const result = computeUtrIntegrity([tx({ utr_12digit: "12345678901", utr_valid: true }), tx({ id: "tx-2", source_conflict_flag: true })]);
    expect(result.invalid_transaction_ids).toEqual(["tx-1"]);
    expect(result.conflict_transaction_ids).toEqual(["tx-2"]);
    expect(result.dossier_blocked).toBe(true);
    expect(computeUtrIntegrity([]).dossier_blocked).toBe(true);
  });
});

describe("Hinglish number normalization", () => {
  it.each([["pachpan hazaar", "55000"], ["do lakh", "200000"], ["pandrah sau", "1500"], ["12 lakh", "1200000"], ["1.5 lakh", "150000"], ["sava lakh", "125000"], ["double 5 triple 2", "55 222"], ["45 nahi 54 hazaar kat gaye", "45 nahi 54000 kat gaye"]])("normalizes %s", (input, expected) => expect(normalizeHinglishNumberWords(input)).toBe(expected));
});

describe("bank lookup, dates and sanitizer", () => {
  it.each(["SBI", "HDFC", "ICICI", "Axis", "PNB", "Kotak", "Union Bank"])("looks up %s", (bank) => expect(matchBankDesk(bank).helpline).toBeTruthy());
  it("returns safe fallback for unknown banks", () => expect(matchBankDesk("unknown").helpline).toBeNull());
  it("skips weekends and preserves IST wall clock", () => {
    expect(addWorkingDays(new Date("2026-11-27T12:30:00Z"), 3).toISOString()).toBe("2026-12-02T12:30:00.000Z");
    expect(addWorkingDays(new Date("2026-11-28T12:30:00Z"), 3).toISOString()).toBe("2026-12-02T12:30:00.000Z");
  });
  it("computes reporting deadlines and strict e-Zero threshold", () => {
    const deadlines = computeDeadlines("2026-11-27T18:00:00+05:30", 25000, new Date("2026-11-30T12:00:00Z"));
    expect(deadlines.three_working_day_deadline).toBe("2026-12-02T12:30:00.000Z");
    expect(deadlines.ten_working_day_credit_date).toBe("2026-12-11T12:30:00.000Z");
    expect(deadlines.small_value_rule.active).toBe(false);
    expect(computeDeadlines("2027-01-02T09:00:00+05:30", 25001, new Date("2027-01-02T05:00:00Z")).small_value_rule.active).toBe(true);
    expect(deriveCase(record([tx({ amount_inr: 1000000 })])).deadlines.e_zero_fir_eligible).toBe(false);
    expect(deriveCase(record([tx({ amount_inr: 1000001 })])).deadlines.e_zero_fir_eligible).toBe(true);
  });
  it("handles urgency boundaries and unparseable timestamps", () => {
    const now = new Date("2026-11-30T12:00:00Z");
    expect(computeDeadlines(new Date(now.getTime() - 60 * 60000).toISOString(), 0, now).urgency.tier).toBe("golden_hour");
    expect(computeDeadlines(new Date(now.getTime() - 61 * 60000).toISOString(), 0, now).urgency.tier).toBe("ncpr_window");
    expect(computeDeadlines(new Date(now.getTime() - 1441 * 60000).toISOString(), 0, now).urgency.tier).toBe("overdue");
    expect(computeDeadlines("relative five minutes ago", 0, now).urgency.tier).toBe("active_session");
  });
  it("sanitizes all NCRP blocks", () => {
    expect(sanitizeNcprText("@ # % $")).toBe("   ");
    const blocks = buildNcprBlocks(record([tx()]));
    for (const block of Object.values(blocks)) expect(block).not.toMatch(/[@#%$]/);
    expect(blocks.transactions).toContain("633018492011");
  });
});

describe("undo", () => {
  it("restores once and expires at 10 seconds", () => {
    let nowMs = 0;
    const manager = new UndoManager<string>(10000, () => new Date(nowMs));
    manager.capture("before");
    nowMs = 9999;
    expect(manager.state().available).toBe(true);
    expect(manager.state().seconds_remaining).toBe(1);
    expect(manager.restore()).toBe("before");
    expect(manager.restore()).toBeNull();
    manager.capture("expired");
    nowMs += 10000;
    expect(manager.state().available).toBe(false);
    expect(manager.restore()).toBeNull();
  });
});

import { randomUUID } from "node:crypto";
import {
  isValidUtr12,
  type CaseRecord,
  type DemoVariant,
  type Transaction,
} from "@1930-tez/shared";
import { toIstIso } from "./lib/ist.js";

interface DemoTransactionInput {
  bankName: string;
  maskedAccount: string;
  amountInr: number;
  utr: string;
  beneficiaryUpi: string;
  minutesAgo: number;
  sourceConflict?: boolean;
}

function demoTransaction(input: DemoTransactionInput, now: Date): Transaction {
  return {
    id: randomUUID(),
    bank_name: input.bankName,
    masked_account: input.maskedAccount,
    amount_inr: input.amountInr,
    timestamp_ist: toIstIso(new Date(now.getTime() - input.minutesAgo * 60_000)),
    utr_12digit: input.utr,
    beneficiary_upi: input.beneficiaryUpi,
    source_conflict_flag: input.sourceConflict ?? false,
    utr_valid: isValidUtr12(input.utr),
  };
}

function primaryCase(now: Date): CaseRecord {
  const transactions: Transaction[] = [
    demoTransaction(
      {
        bankName: "HDFC Bank",
        maskedAccount: "XXXX4412",
        amountInr: 45_000,
        utr: "633018492011",
        beneficiaryUpi: "rahul.pay@okaxis",
        minutesAgo: 5,
      },
      now,
    ),
    demoTransaction(
      {
        bankName: "HDFC Bank",
        maskedAccount: "XXXX4412",
        amountInr: 23_500,
        // Deliberately 11 digits so the red UTR guard is visible in the demo.
        utr: "63301849201",
        beneficiaryUpi: "rahul.pay@okaxis",
        minutesAgo: 4,
      },
      now,
    ),
  ];

  return {
    id: randomUUID(),
    created_at: toIstIso(new Date(now.getTime() - 6 * 60_000)),
    updated_at: toIstIso(now),
    source: "demo",
    demo_variant: "primary",
    scam_type: "unauthorized_breach",
    chronological_narrative:
      "The complainant reported that a fraudulent electricity-bill payment link was received on WhatsApp. " +
      "After opening the link, two UPI debits totalling INR 68,500 were made from HDFC Bank account ending XXXX4412 " +
      "to the UPI handle rahul.pay@okaxis. The first debit of INR 45,000 carries UTR 633018492011; the second debit of " +
      "INR 23,500 carries an incomplete 11-digit reference 63301849201. The complainant states that neither transfer was " +
      "authorised. The incident was reported during the golden hour for urgent transaction freeze, chargeback and NCRP filing.",
    transactions,
    suspect_identifiers: {
      phone_numbers: ["9999900000"],
      upi_ids: ["rahul.pay@okaxis"],
      urls_or_apps: ["https://example.com/electricity-bill", "WhatsApp"],
    },
    complainant: {
      name: null,
      mobile: null,
      email: null,
    },
    ack_number_14digit: null,
  };
}

function highValueCase(now: Date): CaseRecord {
  const transaction = demoTransaction(
    {
      bankName: "State Bank of India (SBI)",
      maskedAccount: "XXXX7781",
      amountInr: 1_250_000,
      utr: "741209385612",
      beneficiaryUpi: "refund.officer@okaxis",
      minutesAgo: 20,
    },
    now,
  );

  return {
    id: randomUUID(),
    created_at: toIstIso(new Date(now.getTime() - 21 * 60_000)),
    updated_at: toIstIso(now),
    source: "demo",
    demo_variant: "high_value",
    scam_type: "otp_or_coercion",
    chronological_narrative:
      "The complainant reported that an unknown person impersonated a bank officer and obtained an OTP under the pretext " +
      "of reversing a failed transaction. A single unauthorised transfer of INR 12,50,000 was then debited from State Bank " +
      "of India (SBI) account ending XXXX7781 to the UPI handle refund.officer@okaxis, with UTR 741209385612. The complainant " +
      "states that the transfer was not authorised. The amount exceeds INR 10,00,000, so the report is eligible for the " +
      "e-Zero FIR route in addition to the 1930 and NCRP complaint. Reported during the golden hour for urgent freezing.",
    transactions: [transaction],
    suspect_identifiers: {
      phone_numbers: ["9999900001"],
      upi_ids: ["refund.officer@okaxis"],
      urls_or_apps: [],
    },
    complainant: {
      name: null,
      mobile: null,
      email: null,
    },
    ack_number_14digit: null,
  };
}

/** Fictional demo fixtures only. Timestamps are relative so the golden hour is live. */
export function createDemoCase(variant: DemoVariant, now: Date): CaseRecord {
  return variant === "high_value" ? highValueCase(now) : primaryCase(now);
}

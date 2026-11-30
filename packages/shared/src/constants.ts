export const APP_NAME = "1930-Tez";
export const APP_VERSION = "1.0.0";
export const IST_TIME_ZONE = "Asia/Kolkata";
export const NCRP_URL = "https://cybercrime.gov.in";
export const RBI_PORTAL_URL = "https://rbi.org.in";
export const HELPLINE_1930 = "1930";
export const DATA_LIMITS = {
  maxUtteranceChars: 4000,
  maxSmsChars: 4000,
  maxBodyBytes: 64 * 1024,
  undoWindowMs: 10_000,
  llmTimeoutMs: 8_000,
  llmRetries: 1,
  maxRatePerMinute: 60,
} as const;

export const RBI_RULES = {
  zeroLiabilityWorkingDays: 3,
  provisionalCreditWorkingDays: 10,
  smallValueWindowCalendarDays: 5,
  smallValueCapInr: 25_000,
  smallValueCompensationPercent: 85,
  smallValueEffectiveDateIso: "2027-01-01",
  eZeroFirThresholdInr: 1_000_000,
} as const;

export const SCAM_TYPES = ["unauthorized_breach", "otp_or_coercion"] as const;
export const LLM_MODES = ["auto", "gemini", "fallback", "mock"] as const;
export const INTENTS = ["INTAKE", "ACK_UPDATE"] as const;
export const URGENCY_TIERS = [
  "golden_hour",
  "ncpr_window",
  "overdue",
  "active_session",
] as const;
export const DEMO_VARIANTS = ["primary", "high_value"] as const;

export interface BankDeskEntry {
  alias: string;
  display_name: string;
  aliases: readonly string[];
  helpline: string | null;
  portal_url: string;
  note: string;
}

export const BANK_FRAUD_DESKS: readonly BankDeskEntry[] = [
  {
    alias: "sbi",
    display_name: "State Bank of India (SBI)",
    aliases: ["sbi", "state bank", "state bank of india", "एसबीआई"],
    helpline: "1800 11 2211",
    portal_url: "https://sbi.co.in/web/customer-care/contact-us",
    note: "Confirm the current fraud-desk number inside the SBI app or on sbi.co.in.",
  },
  {
    alias: "hdfc",
    display_name: "HDFC Bank",
    aliases: ["hdfc", "hdfc bank", "hdfcbank", "एचडीएफसी"],
    helpline: "1800 202 6161",
    portal_url: "https://www.hdfcbank.com/personal/need-help/contact-us",
    note: "Confirm the current fraud-desk number inside the HDFC Bank app or on hdfcbank.com.",
  },
  {
    alias: "icici",
    display_name: "ICICI Bank",
    aliases: ["icici", "icici bank", "आईसीआईसीआई"],
    helpline: "1800 267 0202",
    portal_url: "https://www.icicibank.com/contact-us",
    note: "Confirm the current fraud-desk number inside the ICICI Bank app or on icicibank.com.",
  },
  {
    alias: "axis",
    display_name: "Axis Bank",
    aliases: ["axis", "axis bank", "एक्सिस"],
    helpline: "1800 419 5575",
    portal_url: "https://www.axisbank.com/contact-us",
    note: "Confirm the current fraud-desk number inside the Axis Bank app or on axisbank.com.",
  },
  {
    alias: "pnb",
    display_name: "Punjab National Bank (PNB)",
    aliases: ["pnb", "punjab national", "punjab national bank", "पीएनबी"],
    helpline: "1800 180 2223",
    portal_url: "https://www.pnbindia.in/contact-us.html",
    note: "Confirm the current fraud-desk number inside the PNB app or on pnbindia.in.",
  },
  {
    alias: "kotak",
    display_name: "Kotak Mahindra Bank",
    aliases: ["kotak", "kotak bank", "kotak mahindra", "कोटक"],
    helpline: "1800 209 0808",
    portal_url: "https://www.kotak.com/en/contact-us.html",
    note: "Confirm the current fraud-desk number inside the Kotak app or on kotak.com.",
  },
  {
    alias: "union",
    display_name: "Union Bank of India",
    aliases: ["union bank", "union bank of india", "union", "यूनियन बैंक"],
    helpline: "1800 22 2244",
    portal_url: "https://www.unionbankofindia.co.in/english/contact-us.aspx",
    note: "Confirm the current fraud-desk number inside the Union Bank app or on unionbankofindia.co.in.",
  },
] as const;

export const FALLBACK_BANK_DESK: BankDeskEntry = {
  alias: "unknown",
  display_name: "Apna bank / your bank",
  aliases: [],
  helpline: null,
  portal_url: NCRP_URL,
  note: "Open your bank app, or check the card/account statement for the official fraud-desk number. Do not trust numbers from the scam message.",
};

export const SAMPLE_CHIPS = [
  {
    id: "upi-phishing",
    label: "UPI phishing debit",
    subtitle: "फ़र्ज़ी बिजली बिल लिंक",
    text: "Abhi 5 minute pehle fake electricity bill link pe click kiya, mere HDFC account se 45,000 rupaye UPI se kat gaye, UTR 633018492011 hai aur fraudster ka UPI rahul.pay@okaxis hai",
    sms: "HDFC Bank: INR 45,000.00 debited from A/C XX4412 on 30-11-26 via UPI to rahul.pay@okaxis. UTR 633018492011. Not you? Call 1800 202 6161.",
  },
  {
    id: "multi-debit",
    label: "Two rapid debits",
    subtitle: "दो बार पैसा कटा",
    text: "Mere HDFC account se do baar paisa kat gaya. Pehle 25,000 rupaye aur phir 18,500 rupaye. UTR 554433221100 aur 554433221101 hai. Fraudster ka UPI quickcash@okicici hai.",
    sms: "HDFC Bank: INR 25,000.00 debited from A/C XX4412 via UPI. UTR 554433221100. HDFC Bank: INR 18,500.00 debited from A/C XX4412 via UPI. UTR 554433221101.",
  },
  {
    id: "high-value",
    label: "High-value e-Zero FIR",
    subtitle: "₹10 लाख से ज़्यादा",
    text: "Mere SBI account se 12,50,000 rupaye ka unauthorized transfer ho gaya. Bank officer bana kar OTP liya. UTR 741209385612 hai aur fraudster ka account number 1234567890 hai.",
    sms: "SBI: INR 12,50,000.00 debited from A/C XX7781 on 30-11-26. UTR 741209385612. If not you, call 1800 11 2211 immediately.",
  },
  {
    id: "ack-update",
    label: "Log 1930 acknowledgment",
    subtitle: "14-अंकों की पावती",
    text: "1930 pe call ho gaya, acknowledgement number 31904567891234 mila hai",
    sms: "",
  },
] as const;

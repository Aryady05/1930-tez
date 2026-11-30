import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  AlertTriangle, ArrowRight, Check, ChevronDown, Clipboard, ClipboardCheck, FileText,
  Landmark, LockKeyhole, Mic, MicOff, PhoneCall, Printer, RotateCcw, ShieldAlert,
  ShieldCheck, Volume2, X,
} from "lucide-react";
import {
  formatInr, formatIstDateTime, formatUtrChunks, type CaseEnvelope, type HealthResponse,
  type Transaction,
} from "@1930-tez/shared";
import { api, SAMPLE_CHIPS } from "./api.js";

interface SpeechRecognitionResultLike { readonly isFinal: boolean; readonly 0: { readonly transcript: string } }
interface SpeechRecognitionEventLike { readonly results: ArrayLike<SpeechRecognitionResultLike> }
interface SpeechRecognitionLike {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: Event) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void;
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
declare global { interface Window { SpeechRecognition?: SpeechRecognitionConstructor; webkitSpeechRecognition?: SpeechRecognitionConstructor } }

const CACHE_KEY = "1930tez.caseCache.v1";
const mono = "font-data tabular-nums";
const btn = "inline-flex min-h-14 items-center justify-center gap-2 border-2 border-ink bg-paper px-4 py-3 font-bold text-ink shadow-stamp transition-transform active:translate-x-1 active:translate-y-1 active:shadow-none disabled:cursor-not-allowed disabled:opacity-50";
const primaryBtn = "inline-flex min-h-[72px] items-center justify-center gap-3 border-2 border-signal-dark bg-signal-dark px-5 py-4 text-lg font-bold text-white shadow-stamp-red transition-transform active:translate-x-1 active:translate-y-1 active:shadow-none disabled:cursor-not-allowed disabled:opacity-50";
const sectionLabel = "font-data text-xs font-bold uppercase tracking-[.16em] text-ink-soft";

function copyText(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value);
  const area = document.createElement("textarea");
  area.value = value; area.style.position = "fixed"; area.style.opacity = "0";
  document.body.append(area); area.select(); document.execCommand("copy"); area.remove();
  return Promise.resolve();
}
function transactionField(transaction: Transaction | undefined, field: "bank" | "utr" | "amount" | "time"): string {
  if (!transaction) return "Not recorded";
  if (field === "bank") return transaction.bank_name;
  if (field === "utr") return transaction.utr_12digit || "Awaiting UTR";
  if (field === "amount") return formatInr(transaction.amount_inr);
  return formatIstDateTime(transaction.timestamp_ist);
}
function Deadline({ title, date, detail, testId }: { title: string; date: string | null; detail: string; testId: string }) {
  return <article data-testid={testId} className="border-2 border-ink bg-paper p-4">
    <p className={sectionLabel}>{title}</p><p className={`${mono} mt-2 break-words text-base font-bold`}>{date ? formatIstDateTime(date) : "Time not recorded"}</p>
    <p className="mt-2 text-sm text-ink-soft">{detail}</p>
  </article>;
}

export default function App() {
  const [envelope, setEnvelope] = useState<CaseEnvelope | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [text, setText] = useState("");
  const [sms, setSms] = useState("");
  const [ackInput, setAckInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  const [fontScale, setFontScale] = useState(0);
  const [demoOverride, setDemoOverride] = useState(false);
  const [activeTab, setActiveTab] = useState<"incident" | "transactions" | "suspect">("incident");
  const [keypad, setKeypad] = useState<{ id: string; index: number } | null>(null);
  const [recognizing, setRecognizing] = useState(false);
  const [recognitionLanguage, setRecognitionLanguage] = useState<"en-IN" | "hi-IN">("en-IN");
  const [copied, setCopied] = useState("");
  const [undoSeconds, setUndoSeconds] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const submitLockRef = useRef(false);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);

  const applyEnvelope = useCallback((value: CaseEnvelope) => {
    setEnvelope(value);
    setUndoSeconds(value.undo.seconds_remaining);
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(value)); } catch { /* cache is optional */ }
  }, []);
  const refresh = useCallback(async () => {
    try {
      const [status, current] = await Promise.all([api.health(), api.currentCase()]);
      setHealth(status); applyEnvelope(current); setMessage("");
    } catch {
      setOnline(false);
      try {
        const cached = localStorage.getItem(CACHE_KEY);
        if (cached) applyEnvelope(JSON.parse(cached) as CaseEnvelope);
      } catch { /* ignore invalid cache */ }
      setMessage("Server se connection nahi hua. Saved case read-only mode mein dikh raha hai.");
    }
  }, [applyEnvelope]);

  useEffect(() => {
    void refresh();
    const onOnline = () => { setOnline(true); void refresh(); };
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline); window.addEventListener("offline", onOffline);
    return () => { window.removeEventListener("online", onOnline); window.removeEventListener("offline", onOffline); };
  }, [refresh]);
  useEffect(() => {
    const loadVoices = () => { voicesRef.current = window.speechSynthesis?.getVoices() ?? []; };
    loadVoices(); window.speechSynthesis?.addEventListener("voiceschanged", loadVoices);
    return () => window.speechSynthesis?.removeEventListener("voiceschanged", loadVoices);
  }, []);
  useEffect(() => {
    if (!envelope?.undo.available) { setUndoSeconds(0); return; }
    const expires = new Date(envelope.undo.expires_at ?? "").getTime();
    const tick = () => setUndoSeconds(Math.max(0, Math.ceil((expires - Date.now()) / 1000)));
    tick(); const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [envelope?.undo.available, envelope?.undo.expires_at]);
  useEffect(() => {
    document.documentElement.style.fontSize = `${18 + fontScale * 2}px`;
  }, [fontScale]);
  useEffect(() => () => { recognitionRef.current?.stop(); window.speechSynthesis?.cancel(); }, []);

  const currentCase = envelope?.case ?? null;
  const derived = envelope?.derived ?? null;
  const transactions = currentCase?.transactions ?? [];
  const firstTxn = transactions[0];
  const keyless = (health?.keys_missing.length ?? envelope?.meta.keys_missing.length ?? 0) > 0 && (health?.llm_mode ?? envelope?.meta.llm_mode) !== "gemini";
  const phase2Open = Boolean(derived?.phase2_unlocked || demoOverride);
  const exportAllowed = Boolean(derived?.utr_integrity.all_valid && transactions.length > 0);
  const activeNcpr = activeTab === "incident" ? derived?.ncpr_blocks.incident_details : activeTab === "transactions" ? derived?.ncpr_blocks.transactions : derived?.ncpr_blocks.suspect_details;
  const total = derived?.total_amount_inr ?? 0;
  const speak = useCallback((value: string) => {
    if (!("speechSynthesis" in window)) { setMessage("Is browser mein read-aloud available nahi hai. UTR screen par dikh raha hai."); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(value);
    const voices = voicesRef.current;
    utterance.voice = voices.find((voice) => voice.lang.toLowerCase().startsWith("hi-in"))
      ?? voices.find((voice) => voice.lang.toLowerCase().startsWith("en-in")) ?? null;
    utterance.lang = utterance.voice?.lang ?? "hi-IN";
    utterance.rate = 0.88; window.speechSynthesis.speak(utterance);
  }, []);

  const runMutation = useCallback(async (action: () => Promise<CaseEnvelope>, success?: string) => {
    if (!online) { setMessage("Offline mode mein changes save nahi hote. Connection aate hi retry karein."); return null; }
    setBusy(true); setMessage("");
    try { const result = await action(); applyEnvelope(result); if (success) setMessage(success); return result; }
    catch (error) { setMessage(error instanceof Error ? error.message : "Request fail hua. Dobara koshish karein."); return null; }
    finally { setBusy(false); }
  }, [applyEnvelope, online]);

  const submitIntake = async () => {
    if (submitLockRef.current || !text.trim()) return;
    submitLockRef.current = true;
    const result = await runMutation(() => api.utterance(text.trim(), sms.trim()), "Case taiyaar hai. UTR dobara check karein.");
    if (result?.case && result.case.transactions.length > 0) {
      const item = result.case.transactions[0];
      const chunked = formatUtrChunks(item?.utr_12digit ?? "");
      const shortSummary = `${item?.bank_name ?? "Bank"}. ${formatInr(item?.amount_inr ?? 0)}. UTR ${chunked || "available nahi"}.`;
      if (item?.utr_12digit) speak(shortSummary);
    }
    submitLockRef.current = false;
  };
  const handleTextareaKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void submitIntake(); }
  };
  const selectChip = (chip: typeof SAMPLE_CHIPS[number]) => { setText(chip.text); setSms(chip.sms); textareaRef.current?.focus(); };
  const loadDemo = async (variant: "primary" | "high_value") => {
    const result = await runMutation(() => api.demo(variant), variant === "primary" ? "Demo case loaded." : "High-value demo loaded.");
    if (result) { setDemoOverride(false); setAckInput(""); }
  };
  const reset = async () => {
    const result = await runMutation(() => api.reset(), "Case reset.");
    if (result) { setText(""); setSms(""); setAckInput(""); setDemoOverride(false); textareaRef.current?.focus(); }
  };
  const updateUtrDigit = async (transaction: Transaction, index: number, digit: string) => {
    const old = transaction.utr_12digit.padEnd(12, " ").slice(0, 12).split("");
    old[index] = digit; const newUtr = old.join("").replace(/\s/g, "");
    const result = await runMutation(() => api.patchUtr(transaction.id, newUtr));
    if (result) setKeypad(null);
  };
  const undo = async () => {
    if (undoSeconds <= 0) return;
    setBusy(true);
    try { const result = await api.undo(); applyEnvelope(result); setMessage("Pichhla change wapas ho gaya."); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Undo nahi ho saka."); }
    finally { setBusy(false); }
  };
  const submitAck = async () => {
    if (!/^3\d{13}$/.test(ackInput)) { setMessage("Ack ID 14 digits ka hona chahiye aur 3 se shuru hona chahiye."); return; }
    const result = await runMutation(() => api.ack(ackInput), "Ack verified. Phase 2 khul gaya.");
    if (result) speak("Acknowledgement darj ho gaya. NCRP aur bank dispute dossier taiyaar hai.");
  };
  const copy = async (label: string, value: string) => {
    try { await copyText(value); setCopied(label); window.setTimeout(() => setCopied(""), 1800); }
    catch { setMessage("Copy nahi ho saka. Text select karke copy karein."); }
  };
  const startMic = () => {
    const Constructor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Constructor) { setMessage("Is browser mein voice capture supported nahi. Wispr Flow ya keyboard use karein."); return; }
    if (recognizing) { recognitionRef.current?.stop(); setRecognizing(false); return; }
    const recognition = new Constructor(); recognition.lang = recognitionLanguage; recognition.continuous = true; recognition.interimResults = true;
    recognition.onresult = (event) => {
      let finalText = "";
      for (let index = 0; index < event.results.length; index += 1) {
        const result = event.results[index]; if (result?.isFinal) finalText += `${result[0]?.transcript ?? ""} `;
      }
      if (finalText.trim()) setText((previous) => `${previous}${previous.trim() ? " " : ""}${finalText.trim()}`);
    };
    recognition.onerror = () => { setRecognizing(false); setMessage("Mic access nahi mila. Wispr Flow ya text input use karein."); };
    recognition.onend = () => setRecognizing(false);
    recognitionRef.current = recognition;
    try { recognition.start(); setRecognizing(true); textareaRef.current?.focus(); }
    catch { setRecognizing(false); setMessage("Mic start nahi hua. Dobara koshish karein."); }
  };

  const renderUtr = (transaction: Transaction) => {
    const digits = transaction.utr_12digit.padEnd(12, " ").slice(0, 12).split("");
    return <div key={transaction.id} data-testid={`txn-${transaction.id}`} className="border-t-2 border-rule py-5 first:border-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="font-bold">{transaction.bank_name} <span className="font-normal text-ink-soft">· {transaction.masked_account}</span></p><p className={`${mono} mt-1 text-sm`}>{formatInr(transaction.amount_inr)} <span className="text-ink-soft">· {formatIstDateTime(transaction.timestamp_ist)}</span></p></div>
        <span className={`border-2 px-2 py-1 text-sm font-bold ${transaction.utr_valid && !transaction.source_conflict_flag ? "border-verified text-verified" : "border-signal text-signal-dark"}`}>{transaction.source_conflict_flag ? "SMS MISMATCH" : transaction.utr_valid ? "UTR VERIFIED" : "UTR INCOMPLETE"}</span>
      </div>
      <p className={`${mono} mt-4 text-lg font-bold tracking-wide`} aria-label="UTR in four digit groups">{formatUtrChunks(transaction.utr_12digit) || "---- — ---- — ----"}</p>
      <div className="mt-3 grid max-w-[272px] grid-cols-4 gap-2" aria-label="Tap a UTR digit to correct it">
        {digits.map((digit, index) => <button key={index} type="button" data-testid={`utr-slot-${transaction.id}-${index}`} aria-label={`UTR digit ${index + 1}, ${digit.trim() || "empty"}; tap to edit`} onClick={() => setKeypad({ id: transaction.id, index })}
            className={`min-h-14 min-w-14 border-2 text-lg font-bold ${mono} ${transaction.utr_valid ? "border-verified bg-verified-pale text-verified" : "border-signal bg-red-50 text-signal-dark"}`}>{digit.trim() || "·"}</button>)}
      </div>
      {keypad?.id === transaction.id && <div data-testid="utr-keypad" className="mt-4 border-2 border-navy bg-paper-deep p-3">
        <div className="mb-2 flex items-center justify-between"><span className={sectionLabel}>Choose digit {keypad.index + 1}</span><button type="button" aria-label="Close digit editor" className="min-h-14 min-w-14" onClick={() => setKeypad(null)}><X size={20}/></button></div>
        <div className="grid grid-cols-5 gap-2">{[1,2,3,4,5,6,7,8,9,0].map((digit) => <button key={digit} type="button" className={`${btn} min-w-0 px-2`} onClick={() => void updateUtrDigit(transaction, keypad.index, String(digit))}>{digit}</button>)}
          <button type="button" className={`${btn} col-span-5`} onClick={() => void updateUtrDigit(transaction, keypad.index, "")}>Clear digit</button></div>
      </div>}
    </div>;
  };

  const bankHelpline = derived?.bank_desk.helpline;
  const fields: Array<{ label: string; value: string; id: string }> = [
    { label: "BANK", value: transactionField(firstTxn, "bank"), id: "teleprompter-bank" },
    { label: "12-DIGIT UTR", value: transactionField(firstTxn, "utr"), id: "teleprompter-utr" },
    { label: "AMOUNT", value: transactionField(firstTxn, "amount"), id: "teleprompter-amount" },
    { label: "TIMESTAMP · IST", value: transactionField(firstTxn, "time"), id: "teleprompter-time" },
  ];
  const smallRule = derived?.deadlines.small_value_rule;

  return <div className="app-shell min-h-screen" style={{ fontSize: "1rem" }}>
    <header className="sticky top-0 z-30 border-b-2 border-ink bg-paper">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-8">
        <div className="flex items-center gap-3"><div className="grid h-12 w-12 place-items-center border-2 border-signal bg-navy font-data text-lg font-bold text-paper">1930</div><div><h1 className="font-display text-2xl font-bold leading-none">1930-TEZ</h1><p className="font-data text-[10px] font-bold tracking-[.15em]">GOLDEN HOUR TRIAGE · <span lang="hi-IN" className="font-hindi">सुनिए, हम लिखेंगे</span></p></div></div>
        <div className="flex flex-wrap items-center gap-2">
          <span data-testid="mode-chip" className="border-2 border-navy px-3 py-2 font-data text-xs font-bold uppercase">{health?.llm_mode ?? envelope?.meta.llm_mode ?? "connecting"}</span>
          <button type="button" className={btn} aria-label="A+ Increase text size" onClick={() => setFontScale((size) => (size + 1) % 4)}>A+</button>
          <button type="button" data-testid="demo-load" className={`${btn} min-h-14 text-sm`} onClick={() => void loadDemo("primary")} disabled={busy}>Load Demo Case</button>
          <button type="button" data-testid="demo-load-high-value" className={`${btn} min-h-14 text-sm`} onClick={() => void loadDemo("high_value")} disabled={busy}>High-value demo</button>
          <button type="button" data-testid="demo-reset" className={`${btn} min-h-14 px-3 text-sm`} onClick={() => void reset()} disabled={busy}><RotateCcw size={17}/> Reset</button>
        </div>
      </div>
    </header>

    <main className="mx-auto max-w-[1440px] px-4 pb-20 md:px-8">
      <section className="grid gap-5 border-b-2 border-ink py-7 md:grid-cols-[1fr_auto] md:items-end md:py-10">
        <div><p className="font-data text-xs font-bold uppercase tracking-[.22em] text-signal-dark">CIVIC EMERGENCY DISPATCH · INDIA</p><h2 className="mt-2 max-w-4xl font-display text-4xl font-bold leading-tight md:text-6xl">Pehle 60 minute.<br/><span className="text-navy">Pehle paisa rokiye.</span></h2><p className="mt-3 max-w-3xl text-lg">Speak what happened. We’ll prepare the exact details for 1930, your bank, and NCRP.</p><div className="mt-5 flex flex-wrap gap-2 font-data text-xs font-bold uppercase"><span className="border-2 border-ink px-3 py-2">01 · BOLO</span><ArrowRight size={18} className="self-center"/><span className="border-2 border-ink px-3 py-2">02 · CHECK</span><ArrowRight size={18} className="self-center"/><span className="border-2 border-ink px-3 py-2">03 · REPORT</span></div></div>
        <div className="border-l-4 border-signal pl-4 text-sm text-ink-soft md:max-w-56">Call <a className="font-data font-bold text-signal-dark underline" href="tel:1930">1930</a> as soon as possible. This tool prepares the details; it does not file a report for you.</div>
      </section>

      {keyless && <div data-testid="keyless-banner" role="status" className="mt-5 border-2 border-warning bg-warning-pale px-4 py-3 font-bold text-ink">Gemini key not set. Running in offline deterministic mode. <span lang="hi-IN" className="font-hindi ml-1 text-sm">बिना API key के भी पूरा demo चलेगा।</span></div>}
      {!online && <div className="mt-3 border-2 border-warning bg-warning-pale px-4 py-3 font-bold">Offline · Saved case is read-only. Reconnect to save changes.</div>}
      {(message || envelope?.warnings.length) && <div aria-live="polite" role="status" className="mt-3 border-2 border-navy bg-paper-deep px-4 py-3">{message || envelope?.warnings.join(" ")}</div>}

      <div className="mt-6 grid items-start gap-8 xl:grid-cols-[minmax(0,2fr)_minmax(300px,.92fr)]">
        <div className="min-w-0 space-y-8">
          <section className="border-2 border-ink bg-white/40 p-4 shadow-stamp md:p-6">
            <div className="flex items-start justify-between gap-3"><div><p className={sectionLabel}>01 / BOLIYE</p><h3 className="mt-1 font-display text-3xl font-bold">Boliye ya likhiye <span lang="hi-IN" className="font-hindi text-xl font-normal">अपनी बात बताइए</span></h3></div><ShieldAlert className="text-signal-dark" size={28}/></div>
            <label htmlFor="intake" className="sr-only">Hinglish incident description</label>
            <textarea id="intake" ref={textareaRef} data-testid="intake-text" autoFocus value={text} onChange={(event) => setText(event.target.value)} onKeyDown={handleTextareaKey} placeholder="Jaise: Abhi 5 minute pehle fake bijli bill link pe click kiya, HDFC se 45,000 kat gaye, UTR 633018492011..." className="mt-5 min-h-44 w-full resize-y border-2 border-ink bg-paper p-4 text-lg leading-relaxed placeholder:text-ink-soft/70" />
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button type="button" className={`${btn} min-w-36 ${recognizing ? "border-signal bg-red-50 text-signal-dark" : ""}`} onClick={startMic}>{recognizing ? <MicOff/> : <Mic/>}{recognizing ? "Stop mic" : "Mic se bolein"}</button>
              <button type="button" className={`${btn} min-w-36 px-3`} onClick={() => setRecognitionLanguage((language) => language === "en-IN" ? "hi-IN" : "en-IN")}>{recognitionLanguage === "en-IN" ? "English / Hinglish" : "हिंदी / Hinglish"}</button>
              <span className="text-sm text-ink-soft">Enter submits · Shift+Enter new line</span>
            </div>
            <details className="mt-4 border-y-2 border-rule py-3"><summary className="flex min-h-14 cursor-pointer list-none items-center justify-between font-bold">Bank SMS chipkayein (optional) <ChevronDown size={20}/></summary><textarea data-testid="intake-sms" value={sms} onChange={(event) => setSms(event.target.value)} placeholder="Paste the raw debit SMS here. We will compare its UTR with what you said." className="mt-3 min-h-24 w-full border-2 border-ink bg-paper p-3 text-base" /></details>
            <button type="button" data-testid="intake-submit" disabled={busy || !text.trim()} onClick={() => void submitIntake()} className={`${primaryBtn} mt-5 w-full`}>{busy ? "Case taiyaar ho raha hai…" : <>Kagaz / Alert Extract Karein <ArrowRight/></>}</button>
            <div className="mt-6"><p className={sectionLabel}>SAMPLE BOLIYE · ONE TAP TO FILL</p><div className="mt-3 grid gap-2 sm:grid-cols-2">{SAMPLE_CHIPS.map((chip) => <button key={chip.id} data-testid={`sample-chip-${chip.id}`} type="button" onClick={() => selectChip(chip)} className="min-h-16 border-2 border-rule bg-paper px-4 py-3 text-left transition-colors hover:border-ink"><span className="block font-bold">{chip.label}</span><span lang="hi-IN" className="font-hindi block text-sm text-ink-soft">{chip.subtitle}</span></button>)}</div></div>
          </section>

          {envelope?.undo.available && undoSeconds > 0 && <section data-testid="undo-strip" aria-live="polite" className="flex flex-wrap items-center justify-between gap-4 border-2 border-warning bg-warning-pale p-4"><div><p className="font-bold">Galat nikla? Pichhla change wapas karein.</p><p lang="hi-IN" className="font-hindi text-sm">Undo sirf 10 seconds tak available hai.</p></div><button data-testid="undo-button" type="button" disabled={busy} onClick={() => void undo()} className={`${btn} border-warning text-warning`}><RotateCcw size={20}/> Undo <span data-testid="undo-countdown" className={mono}>{undoSeconds}s</span></button></section>}

          {currentCase && <section className="overflow-hidden border-2 border-ink">
            <div className="bg-navy p-5 text-paper md:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-data text-xs font-bold tracking-[.16em]">02 / PHASE 1 · FREEZE WINDOW</p><h3 className="mt-1 font-display text-3xl font-bold">Call 1930 now</h3><p lang="hi-IN" className="font-hindi text-base">पहले बैंक और लेन-देन की जानकारी दें</p></div><span className="border-2 border-paper px-3 py-2 font-data text-sm font-bold">{derived?.deadlines.urgency.title_en ?? "Active Session"}</span></div><p className="mt-4 text-sm text-paper/90">{derived?.deadlines.urgency.detail_en}</p></div>
            <div data-testid="phase1-teleprompter" className="bg-paper p-4 md:p-6"><div className="flex items-center justify-between gap-3"><h4 className="font-display text-2xl font-bold">1930 Call Teleprompter</h4><span className="font-hindi text-sm" lang="hi-IN">धीरे-धीरे पढ़ें</span></div><p className="mt-1 text-sm text-ink-soft">Yeh 4 fields operator ko bilkul aise batayein.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">{fields.map((field) => <div key={field.id} className="border-2 border-ink bg-white/50 p-3"><div className="flex items-center justify-between gap-2"><span className={sectionLabel}>{field.label}</span><button type="button" aria-label={`Copy ${field.label}`} className="min-h-14 min-w-14" onClick={() => void copy(field.label, field.value)}>{copied === field.label ? <ClipboardCheck size={19}/> : <Clipboard size={19}/>}</button></div><p data-testid={field.id} className={`mt-1 break-words text-lg font-bold ${["teleprompter-utr","teleprompter-amount"].includes(field.id) ? mono : ""}`}>{field.value}</p></div>)}</div>
              <div className="mt-4 grid gap-3 md:grid-cols-2"><a href="tel:1930" className={`${primaryBtn} no-underline`}><PhoneCall/> Call 1930</a><div className="flex gap-2"><a href={derived?.bank_desk.portal_url ?? "https://cybercrime.gov.in"} target="_blank" rel="noreferrer" className={`${btn} flex-1 text-center no-underline`}><Landmark/> Bank fraud desk</a><button type="button" aria-label="Copy bank fraud desk number" className={btn} disabled={!bankHelpline} onClick={() => bankHelpline && void copy("bank-number", bankHelpline)}>{copied === "bank-number" ? <Check/> : <Clipboard/>}</button></div></div>
              {derived?.bank_desk && <p className="mt-3 text-sm text-ink-soft"><strong>{derived.bank_desk.display_name}</strong>{bankHelpline ? <> · <a className={`${mono} font-bold underline`} href={`tel:${bankHelpline.replace(/\s/g, "")}`}>{bankHelpline}</a></> : " · Official number not found"}<br/>{derived.bank_desk.note}</p>}
            </div>
            <div data-testid="utr-guard" className={`border-y-2 border-ink p-4 md:px-6 ${derived?.utr_integrity.all_valid ? "bg-verified-pale text-verified" : "bg-red-50 text-signal-dark"}`}><div className="flex items-start gap-3">{derived?.utr_integrity.all_valid ? <ShieldCheck/> : <AlertTriangle/>}<div><p className="font-bold">{derived?.utr_integrity.all_valid ? "UTR verified · all recorded references have 12 digits" : "UTR check needed · dossier export locked"}</p><p className="mt-1 text-sm">{derived?.utr_integrity.invalid_transaction_ids.length ? `${derived.utr_integrity.invalid_transaction_ids.length} incomplete UTR(s). Tap each red tile and correct it from your bank SMS.` : derived?.utr_integrity.conflict_transaction_ids.length ? "Spoken and SMS UTR differ. Tap the correct digit to confirm the bank SMS." : "No verified transaction yet. Add a debit before exporting a dossier."}</p><p lang="hi-IN" className="font-hindi mt-1 text-sm">{derived?.utr_integrity.all_valid ? "UTR theek hai. Aage badhein." : "Laal digit par tap karke sahi karein."}</p></div></div></div>
            <div className="bg-paper p-4 md:p-6"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className={sectionLabel}>4-DIGIT CHUNK UTR VERIFIER</p><h4 className="mt-1 font-display text-2xl font-bold">Har digit ko dhyan se check karein</h4></div><button type="button" data-testid="utr-replay" className={btn} onClick={() => speak(transactions.map((transaction) => `${transaction.bank_name}. UTR ${formatUtrChunks(transaction.utr_12digit)}`).join(". "))}><Volume2/> UTR Dobara Sunein</button></div><div className="mt-4">{transactions.length ? transactions.map(renderUtr) : <p className="border-2 border-rule p-4">No transaction recorded. Intake details add karein; ack unlocks the dossier sections, not an empty export.</p>}</div></div>
            <div className="border-t-2 border-ink bg-paper-deep p-4 md:p-6"><div className="flex flex-wrap items-center justify-between gap-4"><div><p className={sectionLabel}>14-DIGIT 1930 ACK ID GATE</p><h4 className="mt-1 font-display text-2xl font-bold">1930 ka SMS acknowledgment darj karein</h4><p className="text-sm text-ink-soft">Call ke baad SMS mein 14-digit ID milega.</p></div>{derived?.ack_valid && <span data-testid="ack-unlock-stamp" className="border-2 border-verified bg-verified-pale px-3 py-2 font-data text-sm font-bold text-verified">PHASE 2 UNLOCKED / ACK VERIFIED</span>}</div>
              {!derived?.ack_valid && <div className="mt-4 flex flex-col gap-3 sm:flex-row"><input data-testid="ack-input" inputMode="numeric" autoComplete="off" maxLength={14} value={ackInput} onChange={(event) => setAckInput(event.target.value.replace(/\D/g, "").slice(0, 14))} placeholder="31904567891234" aria-label="14-digit 1930 acknowledgement ID" className={`${mono} min-h-14 min-w-0 flex-1 border-2 border-ink bg-paper px-4 text-lg`} /><button data-testid="ack-submit" type="button" disabled={busy || ackInput.length !== 14} className={btn} onClick={() => void submitAck()}>Ack Darj Karein <ArrowRight/></button></div>}
              <label data-testid="phase2-override" className="mt-4 flex min-h-14 cursor-pointer items-center gap-3 text-sm"><input type="checkbox" checked={demoOverride} onChange={(event) => setDemoOverride(event.target.checked)} className="h-6 w-6 accent-navy"/><span><strong>Demo inspection only:</strong> show Phase 2 panels without an ack. This never unlocks copy or dossier export.</span></label>
            </div>
          </section>}

          {currentCase && <section className="border-2 border-ink">
            <div className="border-b-2 border-ink bg-paper-deep p-5 md:p-6"><p className={sectionLabel}>03 / PHASE 2 · REPORT & LOCK-IN</p><h3 className="mt-1 font-display text-3xl font-bold">Within 24 hours: report & lock-in</h3><p lang="hi-IN" className="font-hindi mt-1">NCRP par report karein aur bank ko likhit notice dein.</p></div>
            {!phase2Open ? <div data-testid="phase2-locked" className="flex min-h-48 items-center gap-4 bg-navy p-6 text-paper"><LockKeyhole size={36}/><div><h4 className="font-display text-2xl font-bold">Phase 2 locked</h4><p>1930 acknowledgment ID darj karein. Phase 2 inspection unlocks, but export also needs verified transaction details.</p></div></div> : <div className="space-y-6 p-4 md:p-6">
              <div className="grid gap-3 md:grid-cols-3"><Deadline testId="deadline-3wd" title="3 working days · zero-liability notice" date={derived?.deadlines.three_working_day_deadline ?? null} detail="Report the unauthorized transaction to your bank immediately."/><Deadline testId="deadline-10wd" title="10 working days · provisional credit" date={derived?.deadlines.ten_working_day_credit_date ?? null} detail="Ask the bank for provisional shadow credit."/><Deadline testId="deadline-5cd" title="5 calendar days · small-value notice" date={smallRule?.five_calendar_day_deadline ?? null} detail={smallRule?.active ? smallRule.notice_en ?? "" : "Rule effective 1 Jan 2027: up to ₹25,000 / 85% compensation, subject to eligibility."}/></div>
              {derived?.deadlines.e_zero_fir_eligible && <div data-testid="ezero-badge" className="flex items-center gap-3 border-2 border-signal bg-red-50 p-4 font-bold text-signal-dark"><ShieldAlert/><span>e-Zero FIR ELIGIBILITY · total above ₹10,00,000. Submit through the official NCRP portal.</span></div>}
              <section className="border-2 border-ink"><div className="border-b-2 border-ink p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className={sectionLabel}>NCRP COPY-PASTE BLOCKS</p><h4 className="font-display text-2xl font-bold">cybercrime.gov.in</h4></div><a href="https://cybercrime.gov.in" target="_blank" rel="noreferrer" className={btn}>Open NCRP <ArrowRight/></a></div><p className="mt-2 text-sm text-ink-soft">Copy blocks strip @ # % $ for portal compatibility. Original identifiers stay in your case record.</p><div className="mt-3 flex flex-wrap gap-2">{(["incident","transactions","suspect"] as const).map((tab) => <button key={tab} data-testid={`ncpr-tab-${tab}`} type="button" onClick={() => setActiveTab(tab)} className={activeTab === tab ? "inline-flex min-h-14 items-center justify-center gap-2 border-2 border-ink bg-navy px-4 py-3 font-bold text-paper shadow-stamp transition-transform active:translate-x-1 active:translate-y-1 active:shadow-none" : `${btn} min-h-14 text-sm`}>{tab === "incident" ? "Incident Details" : tab === "transactions" ? "Transactions" : "Suspect Details"}</button>)}</div></div>
                <div className="p-4"><pre className={`${mono} max-h-80 overflow-auto whitespace-pre-wrap border-2 border-rule bg-paper-deep p-4 text-sm leading-relaxed`}>{activeNcpr || "No transaction recorded."}</pre><div className="mt-3 flex flex-wrap items-center justify-between gap-3"><span className="text-sm text-ink-soft">{activeNcpr?.length ?? 0} characters · portal-safe copy</span><button data-testid="ncpr-copy" type="button" disabled={!exportAllowed} className={btn} onClick={() => void copy("ncpr", activeNcpr ?? "")}>{copied === "ncpr" ? <ClipboardCheck/> : <Clipboard/>} Copy block</button></div>{!exportAllowed && <p className="mt-2 text-sm font-bold text-signal-dark">Export locked: verify every transaction UTR first.</p>}<ul className="mt-4 grid gap-2 border-t-2 border-rule pt-4 sm:grid-cols-2"><li className="flex items-center gap-2"><Check size={18}/> Govt ID ≤ 5 MB</li><li className="flex items-center gap-2"><Check size={18}/> Screenshots ≤ 10 MB</li></ul></div>
              </section>
              <section className="border-2 border-ink bg-white/40 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className={sectionLabel}>LEVEL-1 · RBI CUSTOMER-LIABILITY</p><h4 className="font-display text-2xl font-bold">Written bank dispute notice</h4></div><FileText/></div><p className="mt-1 font-bold">{derived?.rbi_letter.subject}</p><pre className="mt-4 max-h-96 overflow-auto whitespace-pre-wrap border-t-2 border-rule pt-4 font-body text-base leading-relaxed">{derived?.rbi_letter.body}</pre><div className="mt-4 flex flex-wrap gap-3"><button data-testid="rbi-copy" type="button" disabled={!exportAllowed} className={btn} onClick={() => void copy("rbi", derived?.rbi_letter.body ?? "")}>{copied === "rbi" ? <ClipboardCheck/> : <Clipboard/>} Copy RBI letter</button><button data-testid="dossier-print" type="button" disabled={!exportAllowed} className={primaryBtn} onClick={() => window.print()}><Printer/> Print / Save PDF Dossier</button></div>{!exportAllowed && <p className="mt-3 text-sm font-bold text-signal-dark">Dossier export locked until one or more transactions are recorded and all UTRs are verified.</p>}</section>
            </div>}
          </section>}
        </div>

        <aside className="space-y-5 xl:sticky xl:top-24">
          <section className="border-2 border-ink bg-paper-deep p-5"><div className="flex items-center justify-between"><p className={sectionLabel}>CASE DOCKET</p><span className="font-data text-xs">{currentCase ? "OPEN" : "READY"}</span></div><p className={`${mono} mt-2 break-all text-lg font-bold`}>{currentCase?.id ?? "NO CASE LOADED"}</p><p className="mt-1 text-sm text-ink-soft">{currentCase ? `Opened ${formatIstDateTime(currentCase.created_at)}` : "Load a demo or describe the incident."}</p><div className="my-5 border-y-2 border-ink py-4"><p className={sectionLabel}>TOTAL REPORTED</p><p className={`${mono} mt-1 text-3xl font-bold`}>{formatInr(total)}</p></div><div className="flex items-center gap-2 font-bold">{derived?.utr_integrity.all_valid ? <ShieldCheck className="text-verified"/> : <AlertTriangle className="text-signal-dark"/>}{derived?.utr_integrity.all_valid ? "All UTRs verified" : "UTR verification needed"}</div><div className="mt-4 border-t-2 border-rule pt-4"><p className={sectionLabel}>URGENCY</p><p className="mt-1 font-bold">{derived?.deadlines.urgency.title_en ?? "Active Session"}</p><p className="text-sm text-ink-soft">{derived?.deadlines.urgency.minutes_remaining !== null && derived?.deadlines.urgency.minutes_remaining !== undefined ? `${derived.deadlines.urgency.minutes_remaining} min in current window` : "Confirm debit time from bank SMS."}</p></div></section>
          <section className="border-2 border-ink bg-navy p-5 text-paper"><p className="font-data text-xs font-bold tracking-[.15em]">REPORTING SEQUENCE</p><ol className="mt-4 space-y-4"><li className="flex gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center border-2 border-paper font-data">1</span><span><strong>1930 helpline</strong><br/><span className="text-sm text-paper/80">Request a freeze. Read the teleprompter fields.</span></span></li><li className="flex gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center border-2 border-paper font-data">2</span><span><strong>NCRP portal</strong><br/><span className="text-sm text-paper/80">File at cybercrime.gov.in within 24 hours.</span></span></li><li className="flex gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center border-2 border-paper font-data">3</span><span><strong>Bank in writing</strong><br/><span className="text-sm text-paper/80">Send the Level-1 dispute letter.</span></span></li></ol></section>
          <section className="border-l-4 border-signal bg-paper-deep p-4 text-sm"><p className="font-bold">Safety note</p><p className="mt-1">Yeh madad tool hai, sarkari portal nahi. Final report <a className="font-bold underline" href="https://cybercrime.gov.in" target="_blank" rel="noreferrer">cybercrime.gov.in</a> par karein. Bank helpline app se confirm karein; scam message ke number par call na karein.</p><p className="mt-2 text-ink-soft">Your case is stored by this app’s server in its local data volume. No account or cloud sync.</p></section>
        </aside>
      </div>
    </main>

    <section className="print-dossier hidden px-8 py-6" aria-label="Print dossier">
      <header className="border-b-2 border-black pb-4"><p className="font-data text-xs font-bold tracking-widest">1930-TEZ · GOLDEN HOUR CASE DOSSIER</p><h1 className="mt-2 font-display text-4xl font-bold">Financial Cybercrime Report</h1><p className="mt-2">Case {currentCase?.id ?? "Not loaded"} · Generated {formatIstDateTime(new Date())} IST</p></header>
      <section className="print-avoid-break mt-6"><h2 className="font-display text-2xl font-bold">1930 Call Teleprompter</h2><dl className="mt-3 grid grid-cols-2 gap-3">{fields.map((field) => <div key={field.id} className="border border-black p-3"><dt className="font-data text-xs">{field.label}</dt><dd className="mt-1 font-data text-lg font-bold">{field.value}</dd></div>)}</dl></section>
      <section className="print-avoid-break mt-6"><h2 className="font-display text-2xl font-bold">Transactions · Total {formatInr(total)}</h2>{transactions.map((transaction) => <p key={transaction.id} className="mt-2 border-b border-black py-2 font-data text-sm">{transaction.bank_name} · {formatInr(transaction.amount_inr)} · {transaction.utr_12digit} · {formatIstDateTime(transaction.timestamp_ist)} · {transaction.beneficiary_upi}</p>)}</section>
      <section className="print-avoid-break mt-6"><h2 className="font-display text-2xl font-bold">Incident Narrative</h2><p className="mt-2">{currentCase?.chronological_narrative}</p></section>
      <section className="print-page-break mt-6"><h2 className="font-display text-2xl font-bold">Deadlines</h2><p>3 working days: {derived?.deadlines.three_working_day_deadline ? formatIstDateTime(derived.deadlines.three_working_day_deadline) : "Not recorded"} IST</p><p>10 working days: {derived?.deadlines.ten_working_day_credit_date ? formatIstDateTime(derived.deadlines.ten_working_day_credit_date) : "Not recorded"} IST</p><h2 className="mt-6 font-display text-2xl font-bold">NCRP Copy Blocks</h2><pre className="mt-2 whitespace-pre-wrap text-xs">{derived?.ncpr_blocks.incident_details}{"\n\n"}{derived?.ncpr_blocks.transactions}{"\n\n"}{derived?.ncpr_blocks.suspect_details}</pre><h2 className="mt-6 font-display text-2xl font-bold">RBI Level-1 Dispute Letter</h2><pre className="mt-2 whitespace-pre-wrap font-body text-sm">{derived?.rbi_letter.body}</pre></section>
      <footer className="mt-8 border-t border-black pt-3 text-xs">This is an assistance document, not a government filing or legal advice. Contact 1930 and submit the final complaint through cybercrime.gov.in.</footer>
    </section>

    <footer className="app-shell border-t-2 border-ink bg-paper-deep px-4 py-5 text-center text-sm text-ink-soft">1930-Tez · Voice-first civic emergency support · <span className="font-data">{online ? "ONLINE" : "OFFLINE"}</span> · Not a government portal</footer>
  </div>;
}

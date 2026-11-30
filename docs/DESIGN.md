# Design — Civic Emergency Dispatch / Official Gazetted Dossier

The app must feel like a calm, official emergency desk that was printed on archival
paper and stamped by a government office — not a SaaS dashboard, not an AI demo.

## Visual language

- **Paper** `#FAF8F3`, secondary paper `#F2EDE3`.
- **Carbon ink** `#111315`, muted ink `#3B4146`, rule `#C9C2B5`.
- **Civic navy** `#102A43` / `#0B1F33` for the teleprompter and authority blocks.
- **Emergency vermilion** `#D92D20` — the single urgent action / crisis accent.
- **Verified emerald** `#067647` + tint `#E7F6EC`.
- **Warning amber** `#B45309` + tint `#FEF3C7`.
- Crisp `2px` ink borders, hard offset shadows (`4px 4px 0`), pressed state translates
  the control by `(2px,2px)` and reduces the shadow. No soft blur, no glass.
- Tight editorial composition, ruled lines, stamp-like labels, small caps/uppercase
  tracking, numbered sections (`01`, `02`, `03`). Generous but purposeful whitespace.
- No purple/blue gradients, no gradient text, no centered generic hero, no emoji icons,
  no rounded white cards, no sparkle motifs.

## Type

- Body: **Atkinson Hyperlegible** 400/700, base **18px**, line-height 1.55.
- Display: **Fraunces** 600/700. Use for the masthead and section titles. Large, but
  left-aligned with a hard rule, not centered.
- Data: **JetBrains Mono** 500/700 with `font-variant-numeric: tabular-nums` for all
  UTRs, amounts, acknowledgment IDs and countdowns.
- Hindi subtitles: **Noto Sans Devanagari** 400/600, `lang="hi-IN"`, smaller, muted.
- UTR tiles: 3 groups of four digits, 4-digit groups separated by a visible em dash and
  a gap. Never wrap a group at 360px.

## Layout

Desktop (≥ 1120px): 12-column editorial grid.
- Sticky masthead: seal + wordmark, "GOLDEN HOUR TRIAGE", live mode chip, A+ control,
  demo/reset.
- Lead block: left-aligned statement, one sentence, a 3-step strip below (Bolo → Check
  → Report), and a key-less/offline banner if needed.
- Main grid: 8 columns operational stack, 4 columns case rail.
- Operational stack: Intake panel → Phase 1 (teleprompter, UTR verifier, ack gate) →
  Phase 2 (deadlines, NCRP, RBI, print).
- Case rail: case number, timeline (Phase 1/2), total at risk, bank desk, safety note.
- Mobile 360px: single column in this order: intake, Phase 1, ack, Phase 2, rail.
  No horizontal scrolling. UTR chunks scale down but never wrap.

## Components

### Masthead
Navy bar or paper with 2px bottom rule. A square vermilion seal with "1930" in mono.
Wordmark "1930-TEZ" in Fraunces. Small line: "GOLDEN HOUR TRIAGE · सुनिए, हम लिखेंगे".
Right: text-size `A+`, demo/reset.

### Intake
- Section label `01 / BOLIYE` and Devanagari `बोलिए या लिखिए`.
- Large textarea, min-height 170px, 18–20px text, ink border 2px, paper background,
  auto-focus. Placeholder: "Jaise: Abhi 5 minute pehle fake bijli bill link pe click
  kiya, HDFC se 45,000 kat gaye, UTR 633018492011..."
- Below: mic button (vermilion) + language toggle `हिंदी / Hinglish`, and the giant
  CTA "Kagaz / Alert Extract Karein" (≥72px, vermilion, hard shadow, arrow icon).
- Collapsible `<details>` for raw SMS paste, labelled "Bank SMS chipkayein (optional)".
- 4 sample chips as ruled paper tickets, each with Hinglish label + Devanagari subtitle.
  Chips fill the textarea (and SMS) and do NOT submit immediately.
- Undo strip: amber paper, "Galat nikla? 10s mein undo karein", big Undo button with
  mono countdown. Disappears at 0.

### Phase 1 — Freeze window
Header navy block with `02 / PHASE 1`, title "0–60 MIN: FREEZE WINDOW", Devanagari
subtitle and elapsed urgency stamp. Inside:
- **1930 Call Teleprompter**: dark navy, paper text. Four fields in a 2×2 grid:
  BANK / 12-DIGIT UTR / AMOUNT / TIMESTAMP. UTR and amount in JetBrains Mono, large.
  Each field has a "Copy" button. Primary `Call 1930` vermilion tel button ≥72px.
  Secondary "Bank fraud desk" button + copy helpline. Small note: read fields slowly.
- **UTR integrity guard**: emerald strip if all valid, red strip if invalid/mismatch.
  Message in Hinglish + Devanagari. Show "Dossier export locked" when blocked.
- **4-digit UTR verifier**: each transaction as a ruled block with bank + amount. Show
  12 digit slots grouped 4/4/4. Valid digits emerald-tinted, invalid red. Click/tap a
  digit → keypad (0–9, backspace) replaces that single digit through the API. Empty
  slots dashed. `UTR Dobara Sunein` replay button with speaker icon. Mono, tabular.
- **14-digit ack gate**: 56px input, numeric, label "1930 SMS acknowledgment ID",
  helper "14 digits, SMS mein aaya hoga". Submit button "Ack Darj Karein". A small,
  explicit demo-only override toggle reveals Phase 2 for inspection. When unlocked,
  replace the gate with an emerald stamp "PHASE 2 UNLOCKED / ACK VERIFIED".

### Phase 2 — NCRP lock-in
Header paper with navy text and `03 / PHASE 2`, title "WITHIN 24 HRS: REPORT & LOCK-IN".
Locked state: a large navy lock panel with the ack gate CTA. Not a blur.
Unlocked state:
- **Deadline cards** in a 3-up ruled grid: 3-working-day zero-liability deadline;
  10-working-day provisional credit; 5-calendar-day small-value notice (Jan 1, 2027
  rule). Include exact IST date/time, mono. Urgency tier and e-Zero FIR stamp.
- **NCRP copy blocks**: 3 tabs (Incident Details, Transactions, Suspect Details) with
  sanitized monospace copy area, character count, big Copy button. Note that
  `@ # % $` are stripped for portal compatibility. Upload checklist: Govt ID ≤ 5MB,
  screenshots ≤ 10MB. Link to cybercrime.gov.in.
- **RBI letter**: formal letter on paper, serif/Fraunces heading, ruled body. Copy and
  print buttons. Include zero-liability demand, provisional credit, UTR list.
- **Print / Save PDF Dossier** primary button. Print-only page includes full case,
  teleprompter fields, deadlines, NCRP blocks, RBI letter and a generated timestamp.

### Case rail
A docket card with case number in mono, opened timestamp, total at risk, UTR integrity
status, urgency, bank desk. A 2-step vertical timeline with stamped states. A safety
note: "Yeh madad tool hai, sarkari portal nahi. 1930 / cybercrime.gov.in par final
report zaroor karein." Include a small "No data leaves this device except the server
that generated this page" statement — accurate: data is stored server-side.

## Motion

Subtle, short, functional. 120–200ms ease-out for reveals, no bouncing, no parallax.
Respect `prefers-reduced-motion`. Do not animate during panic-critical readback.
Phase unlock can use a single stamp-scale (0.98→1) fade. No confetti.

## Accessibility

- Body 18px min; secondary never below 16px except legal fine print at 14px.
- All interactive targets ≥56px; primary CTAs ≥72px; 8px+ gaps.
- Visible 4px focus ring in vermilion with 3px offset.
- Text contrast ≥7:1. UTR digits are text, not images.
- `aria-live="polite"` for extraction status, ack unlock, undo countdown.
- `lang="hi-IN"` on Devanagari, `lang="en-IN"` on English/legal.
- Works at 360px, 200% zoom, keyboard only. Speech is enhancement, never a requirement.
- `prefers-reduced-motion` disables non-essential transitions.

## Copy tone

Calm, direct, respectful. Hinglish for action labels; English for legal blocks.
Examples:
- "Ghabraiye mat. Pehle UTR verify karein."
- "Yeh 4 fields 1930 operator ko bilkul aise batayein."
- "UTR mein digit galat lag raha hai. Tile par tap karke sudharein."
- "Ack ID milte hi NCRP aur bank dispute dossier khul jayega."
- "Dossier export locked hai jab tak saare UTR 12-digit aur match na hon."
- "Bank helpline number app se confirm karein. Scam message ke number par call na karein."

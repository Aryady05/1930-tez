# 60-second demo script

**Goal:** show panic → structured record → 1930 teleprompter → verified UTR → ack unlock
→ NCRP/RBI export, without touching the keyboard.

| Time | Screen action | Narration |
| --- | --- | --- |
| 0:00 | App open, demo loaded | “In the golden hour after a UPI scam, a victim has to talk to 1930, NCRP, and their bank — while reading 12-digit UTRs from SMS with shaking hands. 1930-Tez is the calm layer.” |
| 0:06 | Point at the two debits / red UTR | “We loaded a real-shaped HDFC case: two debits, ₹68,500. One UTR is valid. One is an 11-digit typo — exactly the mistake panic causes.” |
| 0:14 | Show red guard, tap the empty digit, press missing digit | “The deterministic guard blocks the final dossier. Tap the empty slot, add the digit — now it’s 12 digits and verified.” |
| 0:23 | Click **Call 1930** / point at 4 fields | “Phase 1 gives the four fields the operator needs: bank, UTR, amount, exact IST timestamp. One tap copies each.” |
| 0:30 | Click **UTR Dobara Sunein** | “It reads the UTR back in four-digit chunks: six-three-three-zero, one-eight-four-nine, two-zero-one-one. A human can catch a digit error.” |
| 0:37 | Click ack chip or speak the ack line | “After the 1930 call, dictate the 14-digit SMS acknowledgement.” |
| 0:43 | Phase 2 unlocks | “The ack gate unlocks Phase 2: sanitized NCRP blocks, the upload checklist, and a Level-1 RBI zero-liability dispute letter.” |
| 0:49 | Show deadline cards / e-Zero FIR | “Deadlines are computed deterministically in IST. A case above ₹10 lakh gets the e-Zero FIR badge.” |
| 0:54 | Click **Print / Save PDF Dossier** | “One print-ready dossier for the bank and the file. Voice first, but every control is tappable — sixty seconds, no typing.” |

## 20-second fallback

Load demo → show red UTR → fix one digit → show teleprompter → paste ack chip → show
NCRP copy + RBI letter → print.

## Recording notes

- Use Chrome for the cleanest Web Speech API behavior.
- Record at 1440×900 or 390×844; both layouts are first-class.
- If speech synthesis is silent on the recording machine, click **Dobara Sunein** once
  and show the on-screen chunked UTR; do not claim audio that is not audible.
- Do not show a real phone number, account number, UTR from a real person, or key.
- Keep the browser zoom at 100%; the A+ control is for accessibility, not the demo.
- The key-less banner is a feature: say “no API key, fully deterministic demo.”

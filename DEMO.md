# 🎬 Secret Santa, Sorted — 2-minute demo script

**Goal:** show that the circle is valid and the secrets are real — even the host cannot peek.

## Before you start

```bash
npm install
npm run dev
```

- Open the web app at `http://localhost:8081` (press `w` in Expo if needed) **or** scan the Expo QR code with Expo Go on your phone.
- Wait for **“Local API connected”** on the welcome screen.
- Keep the room on the **Priya (host)** persona. The persona switcher is the gold **🎭 Switch persona** pill or the header avatar.

---

## 0:00 – 0:15 · Hook + launch the seeded room

1. On the welcome screen, say: *“Secret Santa for six friends in six cities — one valid circle, a blind host, sealed addresses, and zero spoilers.”*
2. Tap **🎅 Launch the WINTER26 demo**.
3. Point at the Overview:
   - **6 in the circle · 6/6 matched · 0 matches revealed · 2 gifts in motion.**
   - The **Room activity** log shows draw completion and rules, never names or matches.
   - Priya is **Host** and sees no giftee or address.

## 0:15 – 0:35 · Blind host controls

1. Open the **🛡️ Host** tab.
2. Show **Feasibility check**: `✅ FEASIBLE · 6 active · 2 rules · 26 possible gift edges`.
3. Show **Off-limits rules**: `Priya ↔ Omar` and `Neha ↔ Rohan`, **LOCKED** after the draw.
4. Point at **The draw**: `6 assignments sealed` — *“Priya ran the draw, but the API never sends her a single edge.”*
5. Briefly point at **Dropout & replacement**: *“If someone drops out, P → D → N becomes P → N, touching exactly one Santa.”*

## 0:35 – 1:05 · Santa view: reveal, vault, and Gift Elf

1. Tap the header avatar (or **🎭 Switch persona**) → choose **Dev · Delhi**.
2. Open **🎴 My Match** → tap **✨ Reveal my match**.
   - Giftee: **Neha · Mumbai**. Only Dev's screen now shows her wishlist, allergy/clue notes, and shipping address.
   - Point out the **Allergy & dietary alert**, **Please avoid: Already owns Atomic Habits**, and **Shipping vault — released to you**.
3. Tap **✨ Ask the Gift Elf for ideas**.
   - Four ideas, every one **≤ ₹1,000**, including wishlist picks first.
   - Tap **↻ More ideas** → the picks change; previously shown titles are not repeated.
   - Tap **Done**.

## 1:05 – 1:20 · Anonymous Elf Chat

1. Open **💬 Elf Chat**.
2. Open the **📚 Neha** thread (`YOU'RE SANTA`, seeded icebreaker conversation).
3. Go back and open **🎅 Your Secret Santa** (`YOU'RE GIFTEE`) → composer says *“Reply to your Secret Santa…”*. No name, city, avatar or ID is ever shown.
4. Say: *“Giftee-side threads are masked on the server before they leave the API.”*

## 1:20 – 1:35 · Reminders + private outbox

1. Open the header avatar → switch back to **🪴 Priya · Host**.
2. **🛡️ Host** → tap **⏰ Queue shipping reminders** → `6 reminders queued`.
3. Tap it again → `0 reminders queued · 6 skipped — already reminded today.`
4. Tap the **🔔** bell → Priya's own outbox only, with spoiler-free reminders and draw-ready email. No matches or addresses.

## 1:35 – 1:55 · Dropout + late replacement

1. Still in **🛡️ Host**, select **🎧 Dev** under *Who needs to step out?* → tap **🚪 Handle dropout** → confirm **Drop & repair circle**.
   - Banner: *“Dev left. The circle was spliced with zero extra changes — only the affected Santa was notified privately.”*
2. Under **DROPPED PARTICIPANTS**, tap **➕ Add replacement** → leave defaults (or type any name/city) → tap **✂️ Splice replacement in**.
   - Replacement joins the old gap (`P → R → N`); prior matches stay intact, and only the affected Santa was notified.
   - Point out the **Overview** counts update: still one valid circle, plus **Dev · DROPPED** and the replacement marked **FOR DEV**.

## 1:55 – 2:00 · Close + reset

1. Say: *“Valid draw, blind host, server-enforced anonymity, and graceful dropout repair — all running locally with zero cloud credentials.”*
2. Optional reset: header avatar → **🚀 Relaunch demo** → **Yes, relaunch** to restore the pristine seeded room for the next judge.

---

### Memorable proof points

- **Valid circle:** Priya → Dev → Neha → Omar → Ananya → Rohan → Priya (respects both exclusions).
- **Privacy is server-side:** open DevTools → Network on the host persona; room responses contain no `edges`, wishlists or addresses.
- **Budget cap:** try saving a wishlist item over ₹1,000 — the API rejects it with `422`; Gift Elf never suggests anything over the cap.
- **Tests:** `npm test` → **48 passing** across solver, dropout/replacement, privacy gates, API flows and Gift Elf.

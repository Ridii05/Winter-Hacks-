# Secret Santa, Sorted — Mobile App Implementation Plan & Build Workflow

## Goal Description

Build **Secret Santa, Sorted** as a **cross-platform mobile app (React Native + Expo)** for **Winter Hacks (Bharat Builds Tour — Dec 17–20, 2026)**: a privacy-first, cross-city gift exchange app designed around the suggested AWS serverless backend (**Amazon Cognito, AWS Lambda, API Gateway, Amazon DynamoDB**, plus **Amazon Bedrock, Amazon SES, and Amazon EventBridge**) while running **100% locally out of the box** so you can run and demo it immediately on your **real phone via Expo Go** (and browser preview) with zero AWS credentials required.

### Hackathon Alignment
| Requirement / Criterion | How Our Mobile App Delivers |
|---|---|
| **Set a budget** | Per-room currency and strict budget cap (`₹1,000`) enforced across wishlist item tags and AI gift suggestions. |
| **Private wishlists** | Participants submit ranked wishlist items, sizes, and dislikes visible **only** to their assigned Secret Santa after the draw. |
| **Cross-city exchanges** | City badges, shipping deadline countdown, **Shipping Address Vault** (decrypted strictly for the assigned Santa), and parcel status updates. |
| **Off-limits / exclusion rules** | Mutual and one-way exclusion constraints solved via a backtracking Hamiltonian/cycle constraint solver with live feasibility diagnostics. |
| **Late dropout handling without leaking secrets** | **Zero-leakage cycle splicing** (`P → D → N` becomes `P → N`, or `P → R → N` for a replacement) plus minimal-perturbation repair—never reshuffling or exposing unaffected assignments, even to the host (**Blind Host Mode**). |
| **Mobile-first & AWS depth** | Tactile **Tap/Swipe-to-Reveal** match card with haptics, **Anonymous Elf Chat**, **AI Gift Concierge** (Bedrock / Gemini / offline fallback), email/reminder **Notification Outbox** (SES + EventBridge ready), and a **Demo Persona Switcher** for 1-person video demos. |

---

## Problem Statement Walkthrough (Example: "College Crew Winter '26")

To make the **"Secret Santa, Sorted"** problem statement concrete, consider 6 college friends now living in different cities who join room **`WINTER26`** on the mobile app:

| Participant | City | Private Wishlist (Within ₹1,000 Cap) | Dislikes / Notes |
|---|---|---|---|
| **Priya (Host)** | Bengaluru | Pour-over coffee dripper, desk plant | No scented candles |
| **Dev** | Delhi | Thermal travel mug, coding stickers | Allergic to peanuts |
| **Neha** | Mumbai | Knit beanie, mystery paperback | Already owns *Atomic Habits* |
| **Omar** | Pune | Mechanical keycap set, green tea | No dairy chocolates |
| **Ananya** | Hyderabad | Sketchbook, fine-liner pens | Vegan only |
| **Rohan** | Jaipur | Wool socks, indie board game | No mugs |

### Step 1 — Room Setup, Vault & Exclusions
1. **Budget & Deadlines**: Priya creates room `WINTER26` in the app with a **₹1,000** cap and a **Dec 22 shipping deadline**, then shares the invite code via the native mobile Share Sheet.
2. **Private Wishlists & Shipping Vault**: Each friend enters wishlist items and their delivery address on their phone. Addresses remain **locked**—only the person matched to gift you can ever view your address.
3. **Off-Limits Rules**: Before running the draw, Priya taps **Exclusions** and adds two rules:
   - **Priya ↔ Omar** (siblings — mutual exclusion)
   - **Neha ↔ Rohan** (exchanged gifts last year — mutual exclusion)

### Step 2 — Constraint-Aware Draw & Blind Host Mode
The backend solver constructs a valid single-cycle match respecting every rule:

`Priya → Dev → Neha → Omar → Ananya → Rohan → Priya`

- **Blind Host Privacy**: Even though Priya created the room, her app only unlocks **her own match (Dev)**. She sees room progress (`6/6 matched`) but cannot inspect anyone else's match or shipping address.
- **Cross-City Gifting**: Dev opens the **My Match** tab, swipes to reveal **Neha (Mumbai)**, views her locked shipping address, taps **Ask AI Elf** for mystery book ideas under ₹1,000, and sends an anonymous question in **Elf Chat** (*"Your Secret Santa 🎅: Which Agatha Christie books have you already read?"*).

### Step 3 — Late Dropout Without Leaking Secrets
Two days before the shipping deadline, **Dev** has an urgent travel conflict and taps **Drop Out** in the app.

```mermaid
flowchart LR
    subgraph Before["Before Dropout"]
        P1["Priya"] --> D1["Dev (Drops Out)"] --> N1["Neha"] --> O1["Omar"] --> A1["Ananya"] --> R1["Rohan"] --> P1
    end
    subgraph After["After Zero-Leakage Splice"]
        P2["Priya"] --> N2["Neha"] --> O2["Omar"] --> A2["Ananya"] --> R2["Rohan"] --> P2
    end
```

- **Why naive tools fail**: They either force a full re-draw (wasting gifts Omar, Ananya, and Rohan already bought) or force the host to inspect the secret spreadsheet manually (spoiling the surprise).
- **How our app handles it**: The backend checks if `Priya → Neha` violates any exclusion rule (it doesn't!) and **splices `Priya → Dev → Neha` directly into `Priya → Neha`**:
  - **Only Priya** receives a private reassignment notification and sees her new match (**Neha**, Mumbai).
  - **Omar, Ananya, and Rohan** keep their original matches undisturbed—and nobody (not even Host Priya) learns who Dev originally had or who has Priya.
  - *(If `Priya → Neha` had been excluded, the solver runs a minimal 2-edge repair touching the smallest possible subset of the cycle, or splices a late replacement `R` via `Priya → R → Neha`.)*

---

## User Review Required

> [!IMPORTANT]
> **Networking for Expo Go on Your Phone**: For your real phone running **Expo Go** to talk to the local backend on your Windows PC, both devices must be on the **same Wi-Fi / hotspot**, and Windows Firewall must allow inbound Node traffic on port `4000` (or you can run Expo's `--tunnel` / browser preview as fallback). We will auto-detect your PC's LAN IP in the start script and document a 1-command fallback.

> [!NOTE]
> **Monorepo Architecture (Shared Core + Mobile App + AWS IaC)**:
> - `packages/core`: Pure TypeScript graph solver, zero-leakage dropout splicer, and shared Zod schemas.
> - `apps/api`: Node/TypeScript REST API (local mode) + AWS Lambda handlers (AWS mode) sharing one service layer.
> - `apps/mobile`: React Native + Expo Router app (runs in Expo Go on Android/iOS and in the browser).
> - `infra/`: AWS SAM template (`template.yaml`) provisioning Cognito, API Gateway, Lambda, DynamoDB, SES, Bedrock IAM, and EventBridge.

---

## Architecture Overview

```mermaid
flowchart TB
    Mobile["Expo Mobile App (iOS / Android via Expo Go / Web)"]
    Auth["Auth Provider\nLocal JWT / Amazon Cognito"]
    API["API Server & Lambda Handlers\napps/api (Hono/Express on :4000 or AWS API Gateway)"]
    Core["Shared Domain Engine\npackages/core (Constraint Solver + Dropout Splicer)"]
    Store["Storage Provider\nLocal JSON Store (.data/) / Amazon DynamoDB"]
    AI["AI Gift Concierge\nAmazon Bedrock / Gemini / Smart Fallback"]
    Notify["Notification Provider\nIn-App Outbox / Amazon SES + EventBridge"]

    Mobile --> Auth
    Mobile --> API
    API --> Core
    API --> Store
    API --> AI
    API --> Notify
```

---

## Build Workflow: The Path We Will Follow

This is the exact step-by-step path we will follow from an empty folder to a tested, demo-ready mobile app and AWS submission:

```mermaid
flowchart TD
    S0["Step 0: Monorepo Scaffold\nnpm workspaces + TypeScript"]
    S1["Step 1: Domain Engine\nConstraint Solver & Zero-Leakage Splicer + Vitest"]
    S2["Step 2: Backend & Providers\nLocal/AWS Adapters + REST API + Privacy Tests"]
    S3["Step 3: Expo Mobile Shell\nExpo Router + Theme + Auth + Demo Switcher"]
    S4["Step 4: Core Exchange Flows\nRoom Lobby, Wishlist/Vault, Exclusions & Draw"]
    S5["Step 5: Standout Features\nHaptic Reveal, Elf Chat, AI Concierge, Dropout UI, Outbox"]
    S6["Step 6: AWS IaC & Polish\nSAM template.yaml, Expo Go Phone Test & Demo Script"]

    S0 --> S1 --> S2 --> S3 --> S4 --> S5 --> S6
```

### Detailed Step-by-Step Build Path

1. **Step 0 — Workspace Scaffold (`packages/core`, `apps/api`, `apps/mobile`, `infra/`)**
   - Initialize root `package.json` with `npm` workspaces and shared `tsconfig.base.json`.
   - Confirm TypeScript compilation and test runner (`vitest`) work cleanly before writing features.
2. **Step 1 — Pure Graph & Privacy Core (`packages/core`)**
   - Define strongly typed domain models and Zod validation schemas (`Room`, `Participant`, `WishlistItem`, `ShippingAddress`, `ExclusionRule`, `AssignmentEdge`, `ElfMessage`, `NotificationRecord`).
   - Implement `validateConstraints()` and `generateSecretSantaDraw()` (MRV backtracking Hamiltonian/cycle solver + mutual-pair avoidance).
   - Implement `handleParticipantDropout()` and `spliceReplacementParticipant()` (direct splice + minimal-perturbation conflict repair).
   - **Gate**: Run exhaustive unit tests (`matching.test.ts`, `dropout.test.ts`) proving derangement validity, exclusion compliance, and zero unaffected edge changes.
3. **Step 2 — Hybrid Backend API & AWS Adapters (`apps/api`)**
   - Build `StorageProvider` (`localStore` backed by `.data/secret-santa.json` with pre-seeded `WINTER26` room + `dynamoStore` single-table adapter).
   - Build `AuthProvider` (local JWT + Demo Persona Switcher endpoint for quick testing, plus Cognito JWT verifier).
   - Build `AiGiftConcierge` (Bedrock → Gemini → budget-aware offline fallback) and `Notifier` (SES → persistent Outbox).
   - Expose REST endpoints via lightweight Node server (`Hono` / `Express`) and thin AWS Lambda adapters.
   - **Gate**: Run `privacy.test.ts` verifying Blind Host isolation and cross-user shipping vault protection, and verify API server boots on `:4000`.
4. **Step 3 — Expo Mobile App Foundation (`apps/mobile`)**
   - Bootstrap Expo Router + TypeScript app configured for both **Expo Go (Android/iOS)** and **Expo Web**.
   - Create festive Winter design system (deep evergreen/midnight surfaces, warm cranberry & gold accents, typography, card primitives).
   - Build API client (auto-resolving LAN host IP in Expo Go), Session Context, Landing/Join screen, and floating **Demo Persona Switcher** pill.
   - **Gate**: App renders cleanly on Expo Web and Expo Go without bundler errors.
5. **Step 4 — Core Secret Santa Screens**
   - **Room Overview Tab**: Budget badge, shipping deadline countdown, city roster, Blind Host indicator, and privacy-safe audit feed.
   - **Wishlist & Vault Tab**: Add/edit wishlist items within budget, allergies/dislikes, and private shipping address form.
   - **Host Controls Tab**: Interactive off-limits matrix builder with real-time solvability check + **Run Draw** action.
6. **Step 5 — Standout Features & Interactive Polish**
   - **My Match Tab**: Interactive **Reveal Card** (swipe/tap with `expo-haptics`), giftee's wishlist & unlocked shipping address, parcel status stepper (`Matched → Ordered → Shipped → Delivered`), and **AI Gift Concierge** sheet.
   - **Elf Chat Tab**: Real-time polling/refresh anonymous `Santa ↔ Giftee` messaging with clear identity masking.
   - **Late Dropout & Replacement Flow**: Self-withdraw or Host-triggered dropout + optional replacement splice, paired with an in-app **Notification Outbox** drawer showing exact generated emails.
7. **Step 6 — AWS SAM Infrastructure, End-to-End Verification & Demo Prep**
   - Write `infra/template.yaml` (Cognito, DynamoDB, API Gateway v2, Lambda, SES, Bedrock IAM, EventBridge daily reminder cron) and `README.md` with architecture diagram + 2-minute hackathon demo script.
   - **Gate**: Run full `npm test`, `npm run typecheck`, Expo bundle export check, and live end-to-end walkthrough on Expo Go / browser preview.

---

## Proposed File Structure

### Shared Core (`packages/core/`)
- #### [NEW] [types.ts](file:///c:/Users/shash/OneDrive/Desktop/SantaAaGyeeOyee/packages/core/src/types.ts)
  - Shared TypeScript interfaces & Zod schemas for rooms, participants, private vaults, exclusions, edges, anonymous chat, and notifications.
- #### [NEW] [matching.ts](file:///c:/Users/shash/OneDrive/Desktop/SantaAaGyeeOyee/packages/core/src/matching.ts)
  - `validateConstraints()` and `generateSecretSantaDraw()` with MRV backtracking and infeasibility diagnostics.
- #### [NEW] [dropout.ts](file:///c:/Users/shash/OneDrive/Desktop/SantaAaGyeeOyee/packages/core/src/dropout.ts)
  - `handleParticipantDropout()` and `spliceReplacementParticipant()` with minimal-perturbation edge repair.

### Backend API & AWS Adapters (`apps/api/`)
- #### [NEW] [storage](file:///c:/Users/shash/OneDrive/Desktop/SantaAaGyeeOyee/apps/api/src/providers/storage/)
  - `localStore.ts` (file-backed `.data/secret-santa.json` + seeded `WINTER26` room) & `dynamoStore.ts` (Single-Table DynamoDB).
- #### [NEW] [ai & notifications](file:///c:/Users/shash/OneDrive/Desktop/SantaAaGyeeOyee/apps/api/src/providers/)
  - `giftConcierge.ts` (Amazon Bedrock / Gemini / budget-aware offline ideas) & `notifier.ts` (Amazon SES + local Notification Outbox).
- #### [NEW] [roomService.ts](file:///c:/Users/shash/OneDrive/Desktop/SantaAaGyeeOyee/apps/api/src/services/roomService.ts) & [server.ts](file:///c:/Users/shash/OneDrive/Desktop/SantaAaGyeeOyee/apps/api/src/server.ts)
  - All room, wishlist, shipping vault, exclusion, draw, dropout, shipment, reminder, and anonymous Elf Chat handlers with strict caller authorization.

### Mobile App (`apps/mobile/`)
- #### [NEW] [app/](file:///c:/Users/shash/OneDrive/Desktop/SantaAaGyeeOyee/apps/mobile/app/)
  - `index.tsx` — Welcome screen: Create Room, Join with Code, or Launch `WINTER26` Demo Room.
  - `room/[code]/_layout.tsx` — Bottom Tab Navigator (`Overview`, `Wishlist`, `My Match`, `Elf Chat`, `Host`).
  - `room/[code]/index.tsx`, `wishlist.tsx`, `match.tsx`, `chat.tsx`, `host.tsx` — Complete mobile screens with haptic reveal card, AI gift ideas modal, dropout splicing modal, and Notification Outbox sheet.

### AWS IaC & Docs (`infra/` & root)
- #### [NEW] [template.yaml](file:///c:/Users/shash/OneDrive/Desktop/SantaAaGyeeOyee/infra/template.yaml)
  - AWS SAM template for Cognito, DynamoDB Single-Table, API Gateway, Lambda functions, EventBridge reminder rule, SES, and Bedrock permissions.
- #### [NEW] [README.md](file:///c:/Users/shash/OneDrive/Desktop/SantaAaGyeeOyee/README.md) & [.env.example](file:///c:/Users/shash/OneDrive/Desktop/SantaAaGyeeOyee/.env.example)
  - Local Expo Go run instructions, AWS deployment guide, and Winter Hacks demo script.

---

## 4-Day Winter Hacks Schedule (Dec 17–20, 2026)

| Day | Workflow Steps | Milestone |
|---|---|---|
| **Day 1 (Dec 17)** | Steps 0 & 1 | Workspace scaffold + MRV constraint solver + zero-leakage dropout splicer + passing unit tests |
| **Day 2 (Dec 18)** | Steps 2 & 3 | Node/Lambda API + local/AWS providers + privacy tests + Expo Router app shell running in Expo Go |
| **Day 3 (Dec 19)** | Steps 4 & 5 | All 5 mobile tabs, haptic reveal card, Elf Chat, AI Concierge, Dropout modal, Demo Switcher & Outbox |
| **Day 4 (Dec 20)** | Step 6 | AWS SAM `template.yaml`, full E2E phone + browser verification, demo video recording & submission |

---

## Verification Plan

### Automated Tests
1. **`packages/core` tests (`npm test`)**:
   - `matching.test.ts`: Valid derangements (`n = 3..25`), mutual/one-way exclusion adherence, `avoidMutualPairs`, and clear infeasibility diagnostics.
   - `dropout.test.ts`: Direct splice (`P → D → N` → `P → N`), replacement splice (`P → R → N`), and minimal-perturbation conflict repair proving zero unaffected matches change.
2. **`apps/api` tests (`npm test`)**:
   - `privacy.test.ts`: Verifies Blind Host mode (host cannot read others' edges or shipping addresses), non-Santa isolation, and dropout reassignment notifications sent **only** to the affected Santa.
3. **Typecheck (`npm run typecheck`)**: Zero TypeScript errors across `packages/core`, `apps/api`, and `apps/mobile`.

### Mobile & Manual End-to-End Verification
1. Start backend + Expo (`npm run dev`) — launches `apps/api` on `:4000` and Expo Metro bundler with QR code.
2. Open the app on your **phone in Expo Go** (scanning the QR code) and/or **Expo Web** in the browser.
3. Launch the pre-seeded **`WINTER26`** demo room and walk through:
   - Adding an exclusion rule and running **Secret Santa Draw**.
   - Switching personas with the **Demo Persona Switcher** to confirm Blind Host privacy, locked cross-city shipping addresses, AI Gift Concierge within ₹1,000, and Anonymous Elf Chat.
   - Triggering **Dev's late dropout** and confirming in the **Notification Outbox** that only **Priya** is notified and reassigned to **Neha**, while Omar, Ananya, and Rohan keep their original matches.

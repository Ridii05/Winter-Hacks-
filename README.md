# 🎅 Secret Santa Sorted

<p align="center">
  <img src="Readme%20Support/secret%20santa.png" alt="Secret Santa Banner" width="100%">
</p>

<p align="center">
  <strong>A privacy-first Secret Santa for friends who live far apart.</strong>
  <br/>
  One valid circle. A blind host. Sealed addresses.
  <br/>
  And a little elf magic when plans change. 🎄
</p>

<p align="center">
  <a href="https://santa-sorted-7madnm.amplify.app/">🌐 Live Demo</a> •
  <a href="https://youtu.be/2bT2s40mtU8">▶️ Watch Demo</a> •
  <a href="./DEMO.md">📖 Demo Walkthrough</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Winter%20Hacks-2026-9B2335?style=for-the-badge" />
  <img src="https://img.shields.io/badge/React%20Native-Expo-4630EB?style=for-the-badge&logo=expo" />
  <img src="https://img.shields.io/badge/TypeScript-Shared%20Core-3178C6?style=for-the-badge&logo=typescript" />
  <img src="https://img.shields.io/badge/AWS-Optional-FF9900?style=for-the-badge&logo=amazonaws" />
</p>

---

## 🎄 Overview

Secret Santa Sorted is a cross-platform Secret Santa application designed to make gift exchanges fair, private and easy to manage, even when participants are spread across different cities.

Unlike traditional Secret Santa platforms, the application follows a **blind-host architecture**: the organiser can manage the entire exchange without ever discovering who is gifting whom.

Built for **Winter Hacks 2026**, the project combines:

- React Native + Expo Router for mobile and web.
- Node.js + Hono for the backend API.
- A shared TypeScript core for matching and repair algorithms.
- Optional AWS infrastructure for cloud deployment.

**Runs completely locally with zero AWS credentials or external API keys.**

The local setup includes JSON-file storage, demo authentication, an offline Gift Elf and a notification outbox that captures every email.

---

## ✨ Features

### 🎁 Fair Secret Santa Draw
- Every participant gives to exactly one person and receives from exactly one person.
- Single-cycle Hamiltonian matching.
- Self-gifting is forbidden.
- Supports mutual and one-way exclusions.
- Feasibility checks with actionable diagnostics.

### 🕵️ Blind Host & Privacy
- Hosts can manage the exchange without accessing assignments.
- Match identities, wishlists, allergies and addresses remain private.
- Participants only see their own assigned giftee after revealing their match.
- Server-side privacy enforcement, not just UI-level hiding.

### 🔐 Shipping Vault
- Shipping addresses remain sealed until the assigned Santa reveals their match.
- Only the assigned Santa can access the giftee's address.
- Neither the host nor other participants can view it.

### 💬 Anonymous Elf Chat
- Private communication between Santas and giftees.
- Maximum two chat threads per participant.
- Giftees always see their Santa as **"Your Secret Santa"**.
- Identity information such as names, cities, avatars and IDs is stripped server-side.

### 🧝 AI Gift Concierge
- Budget-aware gift recommendations.
- Provider fallback:

  `Amazon Bedrock → Google Gemini → Offline Gift Elf`

- Respects budget caps, allergies, dietary requirements and dislikes.
- "More ideas" excludes previously suggested gifts.

### 🔄 Dropout & Replacement Repair
- Handles participants dropping out after the draw.
- Direct cycle splicing changes only one existing assignment whenever possible.
- Minimal-perturbation repair preserves as many existing matches as possible.
- Late replacements can fill previously opened gaps.
- Only participants whose assignments change receive notifications.

### 📦 Gift Tracking & Notifications
- Track gifts through Matched → Ordered → Shipped → Delivered.
- Anonymous incoming-gift status for giftees.
- Daily spoiler-free shipping reminders.
- Recipient-specific notification outboxes.
- Optional AWS SES email delivery.

---

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| Mobile | React Native, Expo SDK 58, Expo Router |
| Web | Expo Web |
| Backend | Node.js 20+, Hono |
| Language | TypeScript |
| Validation | Zod |
| Matching Engine | Backtracking, MRV |
| AI | Amazon Bedrock, Google Gemini, Offline Gift Elf |
| Local Storage | JSON-file storage |
| Cloud Storage | Amazon DynamoDB |
| Authentication | HMAC sessions, Amazon Cognito |
| Notifications | Local Outbox, Amazon SES |
| Infrastructure | AWS SAM, Lambda, API Gateway, EventBridge |
| Hosting | AWS Amplify |

---

## 🏗️ Architecture

```text
                 ┌──────────────────────────────┐
                 │        Mobile / Web          │
                 │     React Native + Expo      │
                 │                              │
                 │  iOS · Android · Browser     │
                 └──────────────┬───────────────┘
                                │ HTTP
                                ▼
                 ┌──────────────────────────────┐
                 │          Hono API            │
                 │                              │
                 │ Auth · RoomService           │
                 │ Gift Elf · Notifications     │
                 │ Local / DynamoDB Storage     │
                 └──────────────┬───────────────┘
                                │
                 ┌──────────────┴───────────────┐
                 ▼                              ▼
      ┌─────────────────────┐       ┌──────────────────────┐
      │   Shared Core       │       │    AWS Services      │
      │                     │       │                      │
      │ Zod Schemas         │       │ Lambda               │
      │ Matching Solver     │       │ DynamoDB             │
      │ Dropout Repair      │       │ Cognito              │
      │ Replacement Logic   │       │ SES / Bedrock        │
      │ Seed / DTOs         │       │ EventBridge           │
      └─────────────────────┘       └──────────────────────┘
```

### Repository Structure

```text
secret-santa-sorted/
│
├── packages/
│   └── core/
│       ├── src/
│       │   ├── types.ts
│       │   ├── matching.ts
│       │   ├── dropout.ts
│       │   ├── seed.ts
│       │   └── dto.ts
│       └── tests/
│
├── apps/
│   ├── api/
│   │   ├── src/
│   │   │   ├── app.ts
│   │   │   ├── roomService.ts
│   │   │   ├── auth.ts
│   │   │   ├── runtime.ts
│   │   │   ├── server.ts
│   │   │   ├── lambda.ts
│   │   │   ├── ai/
│   │   │   ├── notifications/
│   │   │   └── storage/
│   │   └── tests/
│   │
│   └── mobile/
│       ├── app/
│       └── src/
│           ├── components/
│           ├── features/
│           ├── state/
│           └── lib/
│
├── infra/
│   └── template.yaml
│
├── scripts/
│   ├── dev.mjs
│   └── build-lambda.mjs
│
├── amplify.yml
├── .env.example
└── DEMO.md
```

---

## 🚀 Getting Started

### Prerequisites

- Node.js 20 or above.
- npm.
- Expo Go (optional, for physical-device testing).

No AWS account, Expo account or API keys are required for local development.

### Installation

```bash
git clone <your-repository-url>
cd secret-santa-sorted

npm install
npm run dev
```

The development command starts:

1. **API Server:** `0.0.0.0:4000`
2. **Expo Development Server:** Port `8081`, with a QR code.

### Running the Application

| Platform | Instructions |
|---|---|
| Android / iOS | Install Expo Go, connect to the same Wi-Fi and scan the QR code. |
| Browser | Press `w` in the Expo terminal. |
| Local Web | Open `http://localhost:8081`. |

On the welcome screen, select:

**🎅 Launch the WINTER26 demo**

### Windows Users

If PowerShell blocks `npm.ps1`, use:

```bash
cmd /c "npm run dev"
```

If Windows Firewall prompts for Node.js access, allow private network connections.

### Run Components Separately

```bash
npm run dev:api
npm run dev:mobile
npm run web
npm run bundle:web
```

---

## 🎅 WINTER26 Demo

The application comes with a preconfigured demo room to explore the complete experience.

| Role | Participant | Location |
|---|---|---|
| Host | Priya | Bengaluru |
| Member | Dev | Delhi |
| Member | Neha | Mumbai |
| Member | Omar | Pune |
| Member | Ananya | Hyderabad |
| Member | Rohan | Jaipur |

**Demo configuration:**

- Room code: `WINTER26`
- Budget cap: ₹1,000 per item.
- Exclusions: Priya ↔ Omar, Neha ↔ Rohan.
- Deterministic gift cycle:

```text
Priya → Dev → Neha → Omar → Ananya → Rohan → Priya
```

### Demo Controls

- `POST /api/demo/launch` — Rebuilds the room, executes the draw and seeds chat and gift progress.
- `POST /api/demo/reset` — Resets the room to a fresh, undrawn lobby.
- Relaunching restores the seeded drawn state.

The demo persona switcher lets you explore the application from the perspective of all six participants without logging out.

---

## 🔒 Privacy Architecture

Privacy is enforced at the API and data-transfer level.

| Information | Host | Assigned Santa | Giftee | Others |
|---|---|---|---|---|
| Gift assignments | ❌ | Own match after reveal | ❌ | ❌ |
| Wishlist | ❌ | Own giftee after reveal | Own | ❌ |
| Shipping address | ❌ | Own giftee after reveal | Own | ❌ |
| Exclusion rules | ✅ | ❌ | ❌ | ❌ |
| Elf Chat | ❌ | Own threads | Own threads | ❌ |
| Santa identity | ❌ | — | Anonymous | ❌ |
| Notifications | Own only | Own only | Own only | Own only |
| Gift progress | Aggregate | Own giftee | Anonymous status | ❌ |
| Audit log | ✅ | ✅ | ✅ | ✅ |

### How Privacy Is Enforced

1. **Viewer-scoped API responses:** Different roles receive different response fields. Sensitive information is omitted server-side.
2. **Server-side reveal gate:** Match information, wishlists and shipping addresses remain inaccessible until the assigned Santa reveals the match.
3. **Notification isolation:** Participants can retrieve only notifications addressed to them.
4. **Anonymous chat:** Giftee-side conversations identify the counterpart only as "Your Secret Santa".
5. **Private wishlist updates:** Wishlist contents are never exposed through host summaries or audit events.

Privacy gates are implemented through `buildSummary`, `toPublicParticipant` and role-masked chat DTOs, with dedicated API privacy tests.

---

## 🧠 Matching & Repair Algorithms

### 1. Single-Cycle Matching

Implemented in:

`packages/core/src/matching.ts`

The room is represented as a directed graph:

- Participants represent vertices.
- Allowed gifting relationships represent directed edges.
- Self-edges are removed.
- Mutual and one-way exclusions are respected.

The solver uses:

- Hamiltonian cycle search.
- Backtracking.
- MRV (Minimum Remaining Values) ordering.
- Constraint pruning.
- Feasibility diagnostics.

The result is one continuous gift-giving cycle in which every participant gives and receives exactly one gift.

### 2. Dropout Handling

When a participant drops out:

```text
Before: P → D → N

After:  P → N
```

**Direct splice:** If the new connection is valid, only P's assignment changes.

**Minimal repair:** If the connection violates an exclusion, the solver searches for another valid cycle while preserving as many existing assignments as possible.

Only participants whose assigned giftee actually changes are notified.

### 3. Late Replacements

A replacement participant R can be inserted into the original gap:

```text
Before: P → D → N

After:  P → R → N
```

The repair logic:

- Reuses the original gap whenever possible.
- Can reopen a previously closed gap.
- Falls back to minimal repair when exclusions prevent direct insertion.
- Preserves the existing cycle wherever possible.

Implementation:

- `handleParticipantDropout()`
- `spliceReplacementParticipant()`

Both are implemented in the shared core package.

---

## 🧝 AI Gift Concierge

Endpoint:

`POST /api/rooms/:code/ai/gift-ideas`

The Gift Elf generates gift recommendations using a provider fallback mechanism:

```text
Amazon Bedrock
      ↓
Google Gemini
      ↓
Offline Deterministic Gift Elf
```

### Recommendation Constraints

Every provider's output is filtered server-side.

- Gift prices must be positive and within the room's budget cap.
- Prices are clamped/scaled to the allowed budget.
- Dislikes and dietary restrictions are respected.
- Duplicate recommendations are removed.
- Wishlist-compatible recommendations are prioritised.

The offline Gift Elf uses a deterministic curated catalogue ranked using wishlist tags and interests.

For additional ideas, previously suggested titles are excluded using `excludeTitles`.

---

## 📬 Notifications & Reminders

The notification system uses recipient-specific outboxes.

Supported notification templates:

| Event | Description |
|---|---|
| `draw.match-ready` | Match is ready to reveal |
| `dropout.reassigned` | Private reassignment notification |
| `replacement.welcome` | Welcome message for replacements |
| `reminder.shipping` | Daily shipping reminder |

In local mode, notifications are captured in the recipient's outbox.

With AWS SES enabled, the same notifications can be delivered through email.

Daily reminders are deduplicated per participant per room.

Amazon EventBridge can trigger the scheduled reminder process through the same Lambda deployment.

---

## 📱 Mobile Application Tour

The application is organised around five primary room tabs:

| Tab | Functionality |
|---|---|
| Overview | Personalised greeting, aggregate statistics, crew and activity |
| Wishlist | Gift ideas, dislikes, allergies, sizes and interests |
| My Match | Reveal flow, giftee details, shipping address and gift tracking |
| Elf Chat | Anonymous conversations |
| Host | Feasibility checks, draw, exclusions, dropouts and reminders |

Additional functionality:

- Welcome screen with live API health.
- Create and join room flows.
- Demo persona switcher.
- Notification outbox.
- Responsive layouts for mobile, tablet and web.

**Visual theme:** Dark evergreen, cranberry and gold, with serif display typography and platform system fonts.

---

## 🧪 Testing

The project includes **48 passing tests** covering:

- Matching solver invariants.
- Dropout and replacement logic.
- Privacy enforcement.
- End-to-end API flows.
- Gift Elf budget and exclusion behaviour.

Run the complete test suite:

```bash
npm test
```

Run TypeScript checks:

```bash
npm run typecheck
```

---

## ⚙️ Available Commands

| Command | Description |
|---|---|
| `npm run dev` | Start API + Expo LAN |
| `npm run dev:api` | Start API only |
| `npm run dev:mobile` | Start Expo only |
| `npm run web` | Start Expo web server |
| `npm test` | Run all Vitest suites |
| `npm run typecheck` | TypeScript checks |
| `npm run bundle:web` | Build static web export |
| `npm run seed -w @secret-santa/api` | Reset WINTER26 lobby |
| `npm run seed -w @secret-santa/api -- --launch` | Launch seeded demo |
| `npm run start -w @secret-santa/api` | Start API without watch |

---

## 🔧 Environment Configuration

Copy `.env.example` to `.env` if you need to override defaults.

All settings are optional for local development.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | API port |
| `AUTH_SECRET` | `winter-hacks-local-secret` | HMAC session secret |
| `STORAGE` | `local` | Local JSON or DynamoDB |
| `DATA_FILE` | `.data/secret-santa.json` | Local storage path |
| `ALLOW_DEMO_AUTH` | `true` | Demo authentication |
| `CORS_ORIGINS` | `*` | Allowed origins |
| `AWS_REGION` | `us-east-1` | AWS region |
| `TABLE_NAME` | `secret-santa-sorted` | DynamoDB table |
| `BEDROCK_ENABLED` | `false` | Enable Bedrock |
| `BEDROCK_MODEL_ID` | Claude 3.5 Haiku | Bedrock model |
| `GEMINI_API_KEY` | Unset | Gemini API key |
| `GEMINI_MODEL` | `gemini-2.0-flash` | Gemini model |
| `SES_ENABLED` | `false` | Enable email delivery |
| `SES_FROM_EMAIL` | `no-reply@example.com` | Sender address |
| `COGNITO_USER_POOL_ID` | Unset | Cognito user pool |
| `COGNITO_CLIENT_ID` | Unset | Cognito client |
| `INTERNAL_SECRET` | `local-internal-secret` | Internal reminder secret |
| `EXPO_PUBLIC_API_URL` | Auto-detected | API URL override |
| `EXPO_PUBLIC_API_PORT` | `4000` | API port override |

AWS credentials are not required for local mode.

---

## 🔌 API Reference

All endpoints are prefixed with `/api`.

Authenticated routes use:

```http
Authorization: Bearer <token>
```

### Rooms & Authentication

| Method | Endpoint | Access |
|---|---|---|
| GET | `/health` | Public |
| POST | `/rooms` | Public |
| POST | `/rooms/:code/join` | Public |
| GET | `/rooms/:code` | Member |
| POST | `/auth/demo` | Demo |

### Wishlist & Matching

| Method | Endpoint | Access |
|---|---|---|
| GET / PUT | `/rooms/:code/wishlist` | Member |
| GET / PUT | `/rooms/:code/shipping` | Member |
| GET | `/rooms/:code/match` | Member |
| POST | `/rooms/:code/match/reveal` | Member |
| PATCH | `/rooms/:code/match/parcel` | Member |
| POST | `/rooms/:code/draw` | Host |
| GET | `/rooms/:code/feasibility` | Host |
| POST / DELETE | `/rooms/:code/exclusions[/:ruleId]` | Host |

### Dropout & Replacement

| Method | Endpoint | Access |
|---|---|---|
| POST | `/rooms/:code/dropout` | Member / Host |
| POST | `/rooms/:code/replacement` | Host |

### AI, Chat & Notifications

| Method | Endpoint | Access |
|---|---|---|
| POST | `/rooms/:code/ai/gift-ideas` | Revealed Santa |
| GET | `/rooms/:code/chat/threads` | Member |
| GET / POST | `/rooms/:code/chat/threads/:threadId/messages` | Participant |
| GET | `/rooms/:code/notifications` | Member |
| POST | `/rooms/:code/reminders` | Host |
| POST | `/internal/reminders` | Internal secret |

### Demo

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/demo/personas?roomCode=WINTER26` | List demo personas |
| POST | `/demo/launch` | Launch demo |
| POST | `/demo/reset` | Reset demo |

Errors follow:

```json
{
  "error": {
    "code": "draw_infeasible",
    "message": "Unable to generate a valid draw",
    "details": {}
  }
}
```

Supported HTTP error statuses include `400`, `401`, `403`, `404`, `409` and `422`.

---

## ☁️ Optional AWS Deployment

The project can run entirely locally, but also includes a deployable AWS SAM infrastructure blueprint.

| AWS Service | Responsibility |
|---|---|
| AWS Amplify | Web application hosting |
| Amazon Cognito | Production authentication infrastructure |
| Amazon API Gateway | HTTP API |
| AWS Lambda | Backend execution |
| Amazon DynamoDB | Room storage |
| Amazon SES | Email delivery |
| Amazon Bedrock | AI gift recommendations |
| Amazon EventBridge | Scheduled reminders |

### Deployment

Build the Lambda bundle:

```bash
npm run build:lambda
```

Build the SAM application:

```bash
sam build --template-file infra/template.yaml
```

Deploy:

```bash
sam deploy --guided --template-file infra/template.yaml \
  --parameter-overrides \
    SenderEmail=you@example.com \
    AllowDemoAuth=true \
    AuthSecret="$(openssl rand -hex 24)" \
    InternalSecret="$(openssl rand -hex 24)"
```

After deployment:

1. Verify the SES sender email.
2. Copy the API URL from the CloudFormation stack outputs.
3. Configure `EXPO_PUBLIC_API_URL`.
4. Build the mobile or web application against the deployed API.

### Amplify Web Hosting

The repository includes `amplify.yml`.

1. Connect your repository in AWS Amplify.
2. Set the application root to the repository root.
3. Add `EXPO_PUBLIC_API_URL` as an environment variable.
4. Use Node.js 22.
5. Deploy the web export.
6. Configure the SPA rewrite rule for deep links.
7. Update the SAM `CorsOrigins` parameter to include the Amplify domain.

**Important implementation notes:**

- Cognito is provisioned and server-side token verification is implemented, but the current mobile app still uses HMAC demo sessions. Production Cognito sign-in requires the appropriate custom participant and room claims.
- Set `AllowDemoAuth=false` for a public production deployment and replace demo authentication with Cognito sign-in.
- Bedrock is disabled by default and requires model access in the selected AWS region.
- SES sandbox accounts require recipient verification.
- Production deployments require strong, random `AuthSecret` and `InternalSecret` values.
- DynamoDB saves use revision-based conditional writes and retry handling.

Detailed deployment instructions: [`scripts/deploy.md`](scripts/deploy.md).

---

## 📝 Design Decisions & Trade-offs

- **Shared TypeScript core:** The core package is consumed directly as TypeScript source by tsx, Metro and tsc, avoiding an additional build step during local development.
- **Deterministic demo:** WINTER26 uses a declared candidate order to reproduce the same draw, while normal room draws use MRV ordering.
- **Lightweight frontend:** Emoji icons and system fonts keep the Expo bundle small and avoid font-loading issues.
- **Server-enforced privacy:** Sensitive information is excluded from API responses instead of merely being hidden in the interface.
- **Offline-first functionality:** Core Secret Santa functionality and gift recommendations remain usable without AWS services or external AI providers.

---

## 📜 License

Built for **Winter Hacks 2026**.

Use it, fork it, and make your crew's gift exchange a little less chaotic. 🎄

<p align="center">
  Made with ❤️ and a little bit of elf magic.
</p>

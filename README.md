# Secret Santa, Sorted 🎁

Live demo: https://santa-sorted-7madnm.amplify.app/

**A privacy-first Secret Santa for friends who live far apart.**
One valid circle, a blind host, sealed addresses, and a little elf magic when plans change.

Built for **Winter Hacks 2026** as a cross-platform mobile app (**React Native + Expo Router**), a **Node/Hono API**, a shared **TypeScript core**, and optional **AWS SAM** infrastructure.

Runs **100% locally with zero AWS credentials**: JSON-file storage, local demo auth, deterministic offline Gift Elf, and a notification outbox that captures every email.

> **2-minute demo script:** [`DEMO.md`](./DEMO.md)

---

## What it does

- **Fair single-cycle draw** — every participant gives to exactly one person and receives from exactly one, with self-gifting forbidden and host-defined exclusions respected.
- **Blind host** — the host runs feasibility, the draw, dropouts, replacements and reminders, but the API never sends them matches, wishlists, allergies, addresses or reveal identities. They see counts only.
- **Shipping vault** — a giftee's address is sealed until the one assigned Santa taps **Reveal my match**. The host never sees it, and another Santa never sees it.
- **Anonymous Elf Chat** — at most two threads per person (one as Santa, one as giftee). Giftees only ever see “Your Secret Santa”; name, city, avatar and ID are stripped server-side.
- **Exclusions + diagnostics** — mutual or one-way rules, feasibility checks, and actionable diagnostics (not just “no valid draw”).
- **Zero-leakage dropout repair** — when someone drops out, a direct splice `P → D → N` becomes `P → N` (one changed Santa). If a rule blocks that, minimal-perturbation repair keeps as many existing matches as possible. Only Santas whose match changed are notified privately.
- **Late replacements** — a replacement can re-open the old gap as `P → R → N`, or be woven in by minimal repair if rules block the direct splice. Existing gifts keep moving wherever possible.
- **AI Gift Concierge** — budget-aware ideas with provider fallback: **Amazon Bedrock → Google Gemini → offline deterministic Gift Elf**. Every idea is clamped/enforced to the room's per-item budget cap. “More ideas” excludes what you've already seen.
- **Gift progress + reminders** — Santas track Matched → Ordered → Shipped → Delivered; giftees see an anonymous incoming-gift badge. Daily spoiler-free reminder emails are deduped per participant per day.
- **Notification outbox** — every email is captured in the recipient's own outbox (and only their own). In AWS mode, SES can deliver it.
- **Demo persona switcher** — jump between the six WINTER26 personas to see exactly what each person sees, without logging out.

---

## Architecture

```
┌──────────────────────────────┐        ┌──────────────────────────────────┐
│  apps/mobile                 │  HTTP  │  apps/api                        │
│  Expo SDK 58 · Expo Router   │◄──────►│  Hono · Node 20 · Zod            │
│  React Native 0.88 + Web     │        │  Auth · RoomService · Gift Elf   │
│  iOS · Android (Expo Go) · Web│        │  Notifier · Storage (local/Dynamo)│
└──────────────┬───────────────┘        └────────────────┬─────────────────┘
               │                                         │
               └──────────────┐           ┌──────────────┴───────────────┐
                              ▼           ▼                              ▼
                     ┌──────────────────────────┐        ┌────────────────────────────┐
                     │ packages/core            │        │ infra/template.yaml (SAM)  │
                     │ Zod schemas · solver     │        │ HTTP API · Lambda · Dynamo │
                     │ dropout/replacement      │        │ Cognito · SES · Bedrock ·  │
                     │ seed · DTOs              │        │ EventBridge daily schedule │
                     └──────────────────────────┘        └────────────────────────────┘
```

**Local mode** (default) uses `.data/secret-santa.json`, HMAC session tokens, and an in-memory/outbox email capture. **AWS mode** swaps in DynamoDB, SES and Bedrock via environment variables; the same API code runs in Lambda. For a hosted web demo, **AWS Amplify Hosting** builds and serves the Expo web export (`amplify.yml`) and the browser calls the API Gateway URL directly (CORS), so `EXPO_PUBLIC_API_URL` must be set before the build.

### Problem statement → AWS service mapping

| PS tag | How this project uses it |
|---|---|
| **Amplify** | `amplify.yml` at the repo root builds `npm run bundle:web` and hosts `apps/mobile/dist` on Amplify Hosting (S3 + CloudFront under the hood), with `EXPO_PUBLIC_API_URL` pointing at the deployed API. |
| **Cognito** | `UserPool` + `UserPoolClient` are provisioned in `infra/template.yaml`; `AuthService` verifies Cognito RS256 ID tokens when `COGNITO_USER_POOL_ID` / `COGNITO_CLIENT_ID` are set. **Current status:** the app signs in with HMAC-signed session tokens (demo personas and `/join`); the mobile client does not sign in through Cognito yet, and Cognito tokens need `custom:participant_id` / `custom:room_code` claims that nothing issues today. Cognito is provisioned and verified server-side (issuer, audience and `token_use` checked) as the production sign-in path. |
| **Lambda** | One Node 22 arm64 Lambda (`apps/api/src/lambda.ts`) runs the whole Hono API and the EventBridge reminder job. |
| **DynamoDB** | Single `RoomsTable` with `GSI1`; `DynamoStore` persists one JSON room item per code in AWS mode. |

### Repository layout

```
secret-santa-sorted/
├─ packages/core/          Shared Zod types, MRV backtracking solver, dropout/replacement, seed, DTOs
│  ├─ src/                 types.ts · matching.ts · dropout.ts · seed.ts · dto.ts
│  └─ tests/               matching.test.ts · dropout.test.ts
├─ apps/api/               Hono API (local Node server + Lambda handler)
│  ├─ src/                 app.ts · roomService.ts · auth.ts · runtime.ts · server.ts · lambda.ts
│  │                       ai/giftConcierge.ts · notifications/notifier.ts · storage/{local,dynamo}Store.ts
│  └─ tests/               privacy.test.ts · flow.test.ts
├─ apps/mobile/            Expo Router app (phone + web)
│  ├─ app/                 index (welcome) · create · join · room · +not-found
│  └─ src/                 components/ · features/ · state/ · lib/ · theme.ts
├─ infra/template.yaml     Optional AWS SAM stack (HTTP API, Lambda, DynamoDB, Cognito, SES, Bedrock, EventBridge)
├─ amplify.yml             Amplify Hosting build spec for the Expo web export
├─ scripts/dev.mjs         One-command local dev with LAN IP discovery
├─ scripts/build-lambda.mjs Pre-bundles the Lambda (workspace deps included)
├─ .env.example            Every setting is optional locally
└─ DEMO.md                 2-minute judge walkthrough
```

---

## Quick start

**Requirements:** Node.js 20+ and npm. No AWS account, Expo account, or API keys needed.

```bash
cd secret-santa-sorted
npm install
npm run dev
```

`npm run dev` starts:

1. **API** on `0.0.0.0:4000` (reachable from your phone on the same Wi-Fi), with `WINTER26` seeded automatically.
2. **Expo** in LAN mode on port `8081` with a QR code.

Then:

- **Phone (real device):** install **Expo Go**, connect to the same Wi-Fi, scan the QR code. The app discovers the API from Expo's `hostUri` (your computer's LAN IP) and port `4000` automatically.
- **Browser:** press `w` in the Expo terminal, or open `http://localhost:8081` after `npm run web`.
- On the welcome screen tap **🎅 Launch the WINTER26 demo** and explore with the persona switcher.

> **Windows note:** if PowerShell blocks `npm.ps1`, run commands through `cmd /c "npm run dev"` (or use Git Bash / WSL). If Windows Firewall prompts for Node.js, allow private networks so your phone can reach ports 4000 and 8081.

### Run pieces separately

```bash
npm run dev:api       # API only (tsx watch, 0.0.0.0:4000)
npm run dev:mobile    # Expo only (LAN, QR code)
npm run web           # Expo web dev server
npm run bundle:web    # Static web export → apps/mobile/dist
```

### Seeded demo room: `WINTER26`

- **Host:** Priya (Bengaluru 🪴). Crew: Dev (Delhi 🎧), Neha (Mumbai 📚), Omar (Pune ⌨️), Ananya (Hyderabad 🎨), Rohan (Jaipur 🎲).
- **Deterministic cycle:** Priya → Dev → Neha → Omar → Ananya → Rohan → Priya.
- **Exclusions:** Priya ↔ Omar, Neha ↔ Rohan.
- **Per-item budget cap:** ₹1,000.
- **Launch demo** (`POST /api/demo/launch`) rebuilds the room, runs the draw, seeds a Dev ↔ Neha Elf Chat and sets two gifts in motion (Ananya ordered, Rohan shipped).
- **Reset lobby** (`POST /api/demo/reset`) returns WINTER26 to a fresh, undrawn lobby for a live draw.
- **Relaunch demo** restores the seeded drawn state.

The normal “create room” flow uses the same rules; after the host draws, rules and membership are locked.

---

## Privacy model

| Data | Host | Assigned Santa | Giftee | Other participants |
| --- | --- | --- | --- | --- |
| Edges / who drew whom | ❌ never sent | Only their own giftee, after tapping Reveal | ❌ | ❌ |
| Giftee wishlist, dislikes, allergies, sizes | ❌ | ✅ after Reveal, for their giftee only | Own data only | ❌ |
| Shipping address | ❌ | ✅ after Reveal, for their giftee only | Own data only | ❌ |
| Reveal progress | ✅ count only | — | — | — |
| Exclusions / rules | ✅ | ❌ | ❌ | ❌ |
| Elf Chat | ❌ | Their own threads | Their own threads | ❌ |
| Giftee's view of Santa | — | — | Always “Your Secret Santa” — no name, city, avatar or ID | — |
| Notifications / outbox | Own only | Own only | Own only | Own only |
| Audit log | ✅ | ✅ | ✅ | ✅ | 
| Gift progress | Aggregate counts | Own giftee | Anonymous incoming-gift status | ❌ |

Audit events, summaries and DTOs are built through privacy gates (`buildSummary`, `toPublicParticipant`, role-masked chat DTOs), and covered by API privacy tests.

### How anonymity is enforced

- **API responses are viewer-scoped.** `GET /api/rooms/:code` returns different fields for host vs member vs revealed Santa; edges, exclusions (for non-hosts), wishlists and addresses are omitted rather than hidden in the UI.
- **Reveal is a server-side gate.** `POST /match/reveal` stamps `revealedAt`; `GET /match` and AI gift ideas return `409`/`404` until revealed. The reveal write also unlocks the address and wishlist for that Santa.
- **Outbox isolation.** `GET /notifications` returns only records whose recipient is the caller.
- **Chat masking.** Each participant has at most two threads. On a giftee's thread the counterpart is normalized to `"Your Secret Santa"` with no identity fields.
- **Wishlist edits stay private.** Saving a wishlist writes a spoiler-free audit event (no item contents), and the host summary only exposes an idea count.

---

## The draw and repair algorithms

### Solver (`packages/core/src/matching.ts`)

- Models the room as a directed graph on active participants, removing self-edges and respecting **mutual** (`A ↮ B`) and **one-way** (`A ↛ B`) exclusions.
- Finds a **Hamiltonian cycle** (single gift-giving circle) with backtracking and **MRV** (minimum remaining values) ordering plus pruning. For 2 participants the only cycle is mutual; for 1 participant a draw is infeasible.
- **Feasibility diagnostics** detect too few participants, no outgoing/incoming edges, forbidden mutual pairs, or a graph that is not strongly connected, with suggestions the host can act on.
- **Repair mode** keeps a maximum number of existing assignments while still returning a valid single cycle (`preferExisting`, `maximizeRetained`).
- A connect check via the API is available to the host without leaking any edge: `GET /api/rooms/:code/feasibility`.

### Dropout: `P → D → N`

`handleParticipantDropout(participants, exclusions, edges, droppedId)`:

1. **Direct splice** — if `P → N` is allowed, only `P`'s giftee changes. `changedSantaIds = [P]`; one private reassignment notification.
2. **Minimal repair** — if `P → N` is forbidden, search for a valid cycle on the remaining participants maximizing retained edges. Only Santas whose giftee actually changed are reported and notified; the dropped person is never mentioned in others' notifications.
3. `no-draw` handles dropping before any draw (including a 2-person exchange).

Affected participant metadata (`replacesParticipantId/Name`) lets the host UI show which gap a replacement filled without revealing edges.

### Replacement: `P → D → N` becomes `P → R → N`

`spliceReplacementParticipant(participants, exclusions, edges, droppedId, replacementId, { preferredGap })`:

- If the original gap is still open, uses the original `P`/`N` neighbours when both `P → R` and `R → N` are allowed.
- If the gap was already closed (`P → N` exists) and a late replacement joins, splits the **preferred gap edge** back open.
- If rules block the direct splice, falls back to minimal repair, retaining the maximum existing matches.
- Notifies only changed Santas, new replacement receives a welcome notification, and the room stays a valid single cycle.

---

## Gift Elf (AI Gift Concierge)

`POST /api/rooms/:code/ai/gift-ideas` (revealed Santas only) with optional `{ "excludeTitles": ["…"] }` for “More ideas”.

Provider order:

1. **Amazon Bedrock** when `BEDROCK_ENABLED=true` and AWS credentials are available (SigV4 signed `InvokeModel`, model from `BEDROCK_MODEL_ID`).
2. **Google Gemini** when `GEMINI_API_KEY` is set.
3. **Offline Gift Elf** — deterministic, curated catalog ranked by wishlist tags + interests.

Every provider path is post-filtered server-side:

- Each idea must have a positive numeric price **≤ the room's per-item `budgetCap`**. Prices are clamped/scaled to the cap and currency; invalid ideas are dropped.
- Ideas are screened against dislikes, allergies/dietary needs (e.g. vegan-only, peanut, dairy), and duplicate titles.
- Wishlist ideas that fit are preferred, then complementary catalog ideas.
- External provider failures silently fall back to the offline elf; the response `source` shows what answered.

The mobile sheet also lets the Santa request fresh picks; excluded titles are sent to the API and filtered before returning.

---

## Notifications & reminders

Templates (spoiler-free, stored in each recipient's own outbox):

- `draw.match-ready` — “Your match is ready to reveal” (no names).
- `dropout.reassigned` — only to Santas whose giftee changed (never mentions the dropped person).
- `replacement.welcome` — to a replacement participant.
- `reminder.shipping` — daily spoiler-free shipping nudges.

Local mode captures every notification in the outbox (`provider: "outbox"`, `status: "captured"`). When `SES_ENABLED=true` and AWS credentials are configured, the notifier sends via SES.

- Host **Queue shipping reminders** (`POST /api/rooms/:code/reminders`) creates at most one reminder per active participant per room per day; repeats skip already-reminded people.
- Scheduled path: EventBridge invokes the same Lambda with a non-API event (no `requestContext`), which runs `service.runScheduledReminders()` for every drawn room. `POST /api/internal/reminders` with `x-internal-secret` is the local equivalent.

---

## Mobile app tour

- **Welcome** — live API health pill, architecture highlights, **Launch WINTER26 demo**, Create a room, Join with a code.
- **Create / Join** — validated forms; new rooms start in a lobby, then the host can add rules, check feasibility and run the live draw.
- **Room** — bottom tabs: **Overview · Wishlist · My Match · Elf Chat · Host**.
  - **Overview:** personalised greeting, days to shipping deadline, aggregate stats, reveal progress count (host-safe), anonymous incoming gift tracker, crew list with privacy pills, spoiler-free activity log.
  - **Wishlist:** edit/add/remove up to 24 ideas with cap enforcement, dislikes, allergies, sizes, interests; shipping vault address form. Only visible to the owner (and their Santa after reveal).
  - **My Match:** sealed → reveal flow; giftee card with allergy alert, avoid list, sizes, interests, wishlist; released address with handling note; Gift Elf; progress tracker Matched/Ordered/Shipped/Delivered.
  - **Elf Chat:** thread list (at most two: Santa role + giftee role), message composer, server-masked giftee inbox.
  - **Host:** blind-host banner, live feasibility check, draw status, locked exclusion rules, dropout & replacement controls, reminder queue.
  - **Header:** avatar opens **Persona sheet** (demo switch, reset/relaunch/sign out); bell opens **Notification outbox**.
- **Theme:** dark evergreen, cranberry, gold; serif display + system UI; safe-area aware; responsive up to a centered max width on web/tablet.

---

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start API + Expo LAN (QR code) together |
| `npm run dev:api` | API only (`tsx watch`, port 4000) |
| `npm run dev:mobile` | Expo only |
| `npm run web` | Expo web dev server |
| `npm test` | Run all Vitest suites (core + API) |
| `npm run typecheck` | TypeScript checks for all workspaces |
| `npm run bundle:web` | Static web export → `apps/mobile/dist` |
| `npm run seed -w @secret-santa/api` | Reset WINTER26 to a fresh lobby |
| `npm run seed -w @secret-santa/api -- --launch` | Seed WINTER26 fully launched (draw + chat + gifts) |
| `npm run start -w @secret-santa/api` | Start API once (no watch) |

Tests: **48** passing — solver and dropout/replacement invariants in `packages/core`, privacy gates and end-to-end flows (including Gift Elf budget/exclusion behavior) in `apps/api`.

---

## Configuration (`.env`)

Copy `.env.example` to `.env` only if you need overrides. Every value is optional locally.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | API port |
| `AUTH_SECRET` | `winter-hacks-local-secret` | HMAC secret for session tokens |
| `STORAGE` | `local` | `local` (JSON file) or `dynamo` |
| `DATA_FILE` | `.data/secret-santa.json` | Local JSON store path |
| `ALLOW_DEMO_AUTH` | `true` | Enable `/api/demo/*` and `/api/auth/demo` |
| `CORS_ORIGINS` | `*` | Comma-separated allowed origins |
| `AWS_REGION` | `us-east-1` | AWS region for DynamoDB / SES / Bedrock |
| `TABLE_NAME` | `secret-santa-sorted` | DynamoDB table name |
| `BEDROCK_ENABLED` | `false` | Enable Bedrock for Gift Elf (also needs AWS credentials) |
| `BEDROCK_MODEL_ID` | `anthropic.claude-3-5-haiku-20241022-v1:0` | Bedrock model |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | unset / `gemini-2.0-flash` | Optional Gemini fallback |
| `SES_ENABLED` / `SES_FROM_EMAIL` | `false` / `no-reply@example.com` | SES delivery (otherwise outbox capture) |
| `COGNITO_USER_POOL_ID` / `COGNITO_CLIENT_ID` | unset | Verify Cognito RS256 tokens |
| `INTERNAL_SECRET` | `local-internal-secret` | Secret for `POST /api/internal/reminders` |
| `EXPO_PUBLIC_API_URL` | auto-detected | Override API base for Expo Go / web / tunnel |
| `EXPO_PUBLIC_API_PORT` | `4000` | Override API port used by auto-detection |

**How the phone finds the API:** on native Expo Go the app reads Expo's `hostUri`, takes its host (your computer's LAN IP) and uses port `4000`; on web it uses `window.location.hostname` with port `4000`; `EXPO_PUBLIC_API_URL` wins over both. The API listens on `0.0.0.0`.

AWS credentials (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, optional `AWS_SESSION_TOKEN`) are never needed for local mode.

---

## API overview

All routes are under `/api`. Authenticated routes take `Authorization: Bearer <token>`.

| Method | Route | Auth | Notes |
| --- | --- | --- | --- |
| `GET` | `/health` | — | Service + storage + AI mode |
| `POST` | `/rooms` | — | Create room; creates host + session |
| `POST` | `/rooms/:code/join` | — | Join lobby with invite code |
| `GET` | `/rooms/:code` | member | Viewer-scoped room summary (no spoilers) |
| `GET` / `PUT` | `/rooms/:code/wishlist` | member | Own wishlist + clue fields |
| `GET` / `PUT` | `/rooms/:code/shipping` | member | Own sealed shipping address |
| `GET` | `/rooms/:code/match` | member | Sealed/revealed match view |
| `POST` | `/rooms/:code/match/reveal` | member | Reveal own giftee + unlock vault |
| `PATCH` | `/rooms/:code/match/parcel` | member | Update own giftee's gift progress |
| `POST` | `/rooms/:code/ai/gift-ideas` | revealed Santa | Gift Elf; optional `excludeTitles` |
| `POST` / `DELETE` | `/rooms/:code/exclusions[/:ruleId]` | host | Add/remove rule before draw |
| `GET` | `/rooms/:code/feasibility` | host | Diagnostics; no edges revealed |
| `POST` | `/rooms/:code/draw` | host | Draw or redraw (`candidateOrder`, `avoidMutualPairs`) |
| `POST` | `/rooms/:code/dropout` | member self or host | Zero-leakage splice/repair |
| `POST` | `/rooms/:code/replacement` | host | Add replacement for a dropped participant |
| `GET` | `/rooms/:code/chat/threads` | member | Own threads only |
| `GET` / `POST` | `/rooms/:code/chat/threads/:threadId/messages` | participant | Read/send; giftee side masked |
| `GET` | `/rooms/:code/notifications` | member | Own outbox only |
| `POST` | `/rooms/:code/reminders` | host | Queue daily-deduped reminders |
| `POST` | `/internal/reminders` | `x-internal-secret` | Run scheduled reminders for all rooms |
| `GET` | `/demo/personas?roomCode=WINTER26` | demo mode | Active personas for the switcher |
| `POST` | `/auth/demo` | demo mode | Switch persona session |
| `POST` | `/demo/launch` / `/demo/reset` | demo mode | Relaunch seeded demo / reset lobby |

Errors use `{ "error": { "code", "message", "details?" } }` with appropriate `400/401/403/404/409/422` statuses (e.g. `left_room`, `not_a_member`, `invalid_state`, `draw_infeasible`, `over_budget`).

---

## Optional AWS deployment (SAM)

The hackathon demo does **not** need AWS. `infra/template.yaml` is a deployable blueprint for the same API:

- **Amazon Cognito** user pool + app client (email sign-in, optional MFA; `AuthService` can verify RS256 ID tokens with `custom:participant_id` / `custom:room_code` claims).
- **Amazon DynamoDB** single table (`RoomsTable`) with `GSI1` for listing rooms; `DynamoStore` reads/writes one JSON item per room.
- **Amazon API Gateway HTTP API** → **AWS Lambda** (Node 22, arm64). `npm run build:lambda` pre-bundles `apps/api/src/lambda.ts` plus the workspace core into one CJS file at `infra/lambda-dist/lambda.js`, so SAM/DynamoDB deployment does not depend on workspace symlinks at build time.
- **Amazon SES** sender identity + IAM send permissions.
- **Amazon Bedrock** `InvokeModel` permission for the Gift Elf; falls back to offline ideas if the model is unavailable or `EnableBedrock=false`.
- **Amazon EventBridge** daily schedule on the same Lambda; scheduled events have no `requestContext`, so the handler runs `runScheduledReminders()` (one reminder per participant per day).

```bash
# 1. Bundle the Lambda (esbuild CJS, ~170 KB).
npm run build:lambda

# 2. Requires AWS CLI + AWS SAM CLI and credentials for a deploy account.
sam build --template-file infra/template.yaml
sam deploy --guided --template-file infra/template.yaml \
  --parameter-overrides \
    SenderEmail=you@example.com \
    AllowDemoAuth=true \
    AuthSecret="$(openssl rand -hex 24)" \
    InternalSecret="$(openssl rand -hex 24)"
```

> On Windows PowerShell, generate the secrets with
> `[Convert]::ToHexString((1..24 | ForEach-Object { Get-Random -Maximum 256 }))` and pass them as plain strings.
> `aws cloudformation package` + `aws cloudformation deploy` also works with the same template if you prefer not to install SAM CLI.

After deploy:

1. Click the SES verification link sent to `SenderEmail` (check spam).
2. Copy the `ApiUrl` stack output.
3. Point a build/dev session at the deployed API:

```bash
EXPO_PUBLIC_API_URL=https://<api-id>.execute-api.<region>.amazonaws.com npm run dev:mobile
```

Or build a web export wired to the cloud API:

```bash
EXPO_PUBLIC_API_URL=https://<api-id>.execute-api.<region>.amazonaws.com npm run bundle:web
```

### Optional: host the web build on AWS Amplify

The repo root includes `amplify.yml`, so Amplify Hosting can build the Expo web app directly:

1. In the Amplify console, connect the repository and set the app root to the repo root.
2. Add an environment variable:

   ```text
   EXPO_PUBLIC_API_URL=https://<api-id>.execute-api.<region>.amazonaws.com
   ```

3. Use Node 22 in the Amplify build image if available.
4. Deploy. Amplify runs `npm ci` and `npm run bundle:web`, then publishes `apps/mobile/dist`.
5. Add a **rewrite** (Amplify console → Hosting → Rewrites and redirects) so deep links such as `/join` load the single-page app: source `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webmanifest)$)([^.]+$)/>`, target `/index.html`, type `200 (Rewrite)`.
6. Set the `CorsOrigins` SAM parameter to the Amplify domain (for example `https://main.<app-id>.amplifyapp.com`) and redeploy the stack so the HTTP API accepts browser calls.

This is the “Amplify + Cognito + Lambda + DynamoDB” path: Amplify hosts the web client, API Gateway + Lambda run the API, DynamoDB stores rooms, and Cognito is provisioned for production sign-in.

**AWS notes:**

- The local mode remains the zero-credentials default. The SAM stack deploys the same Hono app, room service, sigv4 signer and core solver; DynamoDB stores one JSON item per room.
- Set `AllowDemoAuth=false` for a real public deployment and replace the demo/persona flow with Cognito sign-in. The template provisions Cognito for that next step, while demo auth stays enabled for the hackathon demo.
- In the SES sandbox, recipient addresses must also be verified before delivery succeeds. Notifications are still captured in the in-app outbox either way.
- Bedrock model access must be enabled in your account/region for `BedrockModelId`; otherwise, or with `EnableBedrock=false`, the offline Gift Elf answers. The model call uses the same SigV4 signer, no AWS SDK required.
- **Secrets:** `AuthSecret` and `InternalSecret` have no defaults and must be random, 32+ characters. With `NODE_ENV=production` (set in the template) the API refuses to start if either is missing, too short, or one of the publicly known repo defaults.
- **Concurrency:** each room is one DynamoDB item with a `rev` attribute. Saves are conditional on the revision that was loaded; a stale write raises a conflict and `RoomService` reloads and retries (3 attempts, then HTTP 409). SES emails are sent before the room is saved, so a conflict retry can in rare cases resend an email.
- A hosted web build needs `EXPO_PUBLIC_API_URL` at build time. Without it, on a public host the welcome screen shows a red "API URL is not configured" banner instead of guessing `<host>:4000`.
- `EnableBedrock` defaults to `false` (offline Gift Elf). Turn it on only after enabling model access in your region.
- Step-by-step ordered commands: [`scripts/deploy.md`](scripts/deploy.md).
- DynamoDB `DynamoStore` expects `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY` in the process environment (the Lambda runtime provides role credentials there), or local AWS credentials for `STORAGE=dynamo` runs.
- Free-tier/credit watch-outs: Lambda, HTTP API, DynamoDB on-demand, EventBridge and Cognito have generous free allowances, but SES and especially Bedrock are metered. Set `EnableBedrock=false` if you want the demo to stay strictly within free-tier credits; the AWS deployment still proves Lambda + API Gateway + DynamoDB + Cognito + SES + EventBridge.

---

## Design notes & trade-offs

- **`@secret-santa/core` is consumed as TypeScript source** (`"main": "./src/index.ts"`) by tsx, Metro and tsc, so there is no build step during local dev. `npm run build:core` exists for a compiled output.
- **Deterministic seeded draw:** the WINTER26 draw passes `candidateOrder: "declared"` so the demo cycle is reproducible; normal room draws default to MRV ordering. Both use the same backtracking feasibility-checked solver.
- **No custom fonts/assets:** emoji icons + platform system fonts keep the Expo bundle lean and avoid font-loading flakiness on web and Expo Go.
- **Privacy is server-enforced, not UI-only:** tests assert that host summaries never contain edges or addresses, that non-hosts receive no exclusion list, that giftee chat payloads contain no Santa identity, and that outboxes are caller-scoped.
- **Demo timestamps** for seeded chat are anchored to the recent past so newly sent messages naturally sort last.

---

## License

Built for Winter Hacks 2026. Use it, fork it, and make your crew's exchange a little less chaotic. 🎄

# Deploy guide: API on AWS, web app on Amplify

Order matters: **API first → copy `ApiUrl` → build the web app with that URL → host it.**
The web build bakes the API URL in, so the API must exist before you build.

Run everything from the repo root in PowerShell. Use one region throughout (examples use `ap-south-1`).

## 0. One-time setup

| What | Why |
|---|---|
| AWS account + IAM user with an access key | lets your laptop deploy; run `aws configure` once |
| AWS CLI, SAM CLI, Node 22 | SAM turns `infra/template.yaml` into one CloudFormation stack |
| A real email address | the stack creates an SES identity and mails a verification link to it |
| Billing → Budgets → "Zero spend" alert | warns you before credits are used |

```powershell
aws sts get-caller-identity     # prints your account ID if credentials work
```

## 1. Check the code (≈1 min)

```powershell
npm ci                  # installs exactly what package-lock.json says
npm test                # all suites must pass
npm run typecheck       # zero TypeScript errors
```

## 2. Bundle the Lambda

```powershell
npm run build:lambda    # writes infra/lambda-dist/lambda.js (the file SAM uploads)
```

`infra/lambda-dist` is gitignored, so **re-run this after every code change** before deploying.

## 3. Generate two random secrets

The template has no default secrets, and in production the API refuses to start with weak or well-known ones.

```powershell
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"   # run twice
```

Use one value as `AuthSecret` and the other as `InternalSecret` (48 hex characters each). Keep them out of git.

## 4. Deploy the stack

```powershell
sam deploy --guided --template-file infra/template.yaml --region ap-south-1 `
  --stack-name secret-santa-sorted --capabilities CAPABILITY_IAM `
  --parameter-overrides `
    SenderEmail=you@example.com `
    AuthSecret=<secret-1> `
    InternalSecret=<secret-2> `
    AllowDemoAuth=true `
    EnableBedrock=false
```

Accept the guided prompts (answer `y` to "Save arguments to samconfig.toml" only if you will not commit that file; it contains the secrets).

Then **click the SES verification link** that arrives at `SenderEmail` (check spam). In SES sandbox mode only verified addresses receive real email; everything is also captured in the in-app Outbox.

## 5. Check the API

```powershell
aws cloudformation describe-stacks --stack-name secret-santa-sorted --region ap-south-1 `
  --query "Stacks[0].Outputs" --output table
```

Copy `ApiUrl`, then:

```powershell
curl.exe <ApiUrl>/api/health
```

You should see JSON with `"ok": true` and `"storage": "dynamo"`.

## 6. Build and host the web app (Amplify)

The URL must be set **before** the build.

```powershell
$env:EXPO_PUBLIC_API_URL = "<ApiUrl>"       # no trailing slash
npm run bundle:web                          # output: apps/mobile/dist
Compress-Archive -Path apps/mobile/dist/* -DestinationPath site.zip -Force
```

Amplify console → **Create new app → Deploy without Git** → upload `site.zip`.
(Alternatively connect the repo; `amplify.yml` builds it, and you must add `EXPO_PUBLIC_API_URL` under *Environment variables* first.)

Then add the single-page-app rewrite (Hosting → *Rewrites and redirects*) so deep links like `/join` work:

| Source | Target | Type |
|---|---|---|
| `</^[^.]+$\|\.(?!(css\|gif\|ico\|jpg\|js\|png\|txt\|svg\|woff\|woff2\|ttf\|map\|json\|webmanifest)$)([^.]+$)/>` | `/index.html` | 200 (Rewrite) |

## 7. Lock down CORS (after the site works)

Redeploy with the Amplify domain instead of `*`:

```powershell
sam deploy --template-file infra/template.yaml --region ap-south-1 --stack-name secret-santa-sorted `
  --capabilities CAPABILITY_IAM --parameter-overrides `
  SenderEmail=you@example.com AuthSecret=<secret-1> InternalSecret=<secret-2> `
  AllowDemoAuth=true EnableBedrock=false CorsOrigins=https://main.<app-id>.amplifyapp.com
```

## Troubleshooting

- **Red "API URL is not configured" banner** → `EXPO_PUBLIC_API_URL` was not set when the web app was built. Set it and rebuild.
- **"Refusing to start in production" in CloudWatch logs** → a secret is missing, shorter than 32 characters, or a repo default.
- **Browser CORS error** → `CorsOrigins` does not include the exact Amplify domain (scheme included).
- **Deep link (e.g. `/join`) shows a 404** → the rewrite rule in step 6 is missing.
- **Gift Elf answers are generic** → expected with `EnableBedrock=false` (offline curator).

## Demo-day checklist

`AllowDemoAuth=true` is what lets judges switch personas, so keep it on for the demo. It also means anyone with the URL can act as any persona, so tear the stack down afterwards:
`aws cloudformation delete-stack --stack-name secret-santa-sorted --region ap-south-1`

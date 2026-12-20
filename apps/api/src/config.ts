import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

/**
 * Works both when run from TS source (tsx, ESM) and when esbuild bundles the
 * Lambda as CommonJS (where `import.meta.url` is empty). The relative math
 * below resolves apps/api/src (or the tsx module) up to the repository root.
 */
function resolveModuleDir(): string {
  try {
    const metaUrl = import.meta.url;
    if (metaUrl) return path.dirname(fileURLToPath(metaUrl));
  } catch {
    // Bundled CommonJS has no import.meta — fall through to __dirname.
  }
  try {
    if (typeof __dirname !== "undefined") return __dirname;
  } catch {
    // Neither is available — fall through to the working directory.
  }
  return process.cwd();
}

const here = resolveModuleDir();
const repoRoot = path.resolve(here, "../../..");

for (const candidate of [
  process.env.ENV_FILE,
  path.join(repoRoot, ".env"),
  path.join(repoRoot, ".env.local"),
  path.join(here, "../.env"),
]) {
  if (candidate && existsSync(candidate)) dotenv.config({ path: candidate });
}

const envSchema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  AUTH_SECRET: z.string().min(8).default("winter-hacks-local-secret"),
  STORAGE: z.enum(["local", "dynamo"]).default("local"),
  DATA_FILE: z.string().default(".data/secret-santa.json"),
  ALLOW_DEMO_AUTH: z.string().default("true"),
  CORS_ORIGINS: z.string().default("*"),
  AWS_REGION: z.string().default("us-east-1"),
  TABLE_NAME: z.string().default("secret-santa-sorted"),
  BEDROCK_MODEL_ID: z.string().default("anthropic.claude-3-5-haiku-20241022-v1:0"),
  BEDROCK_ENABLED: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-2.0-flash"),
  SES_FROM_EMAIL: z.string().default("no-reply@example.com"),
  SES_ENABLED: z.string().optional(),
  COGNITO_USER_POOL_ID: z.string().optional(),
  COGNITO_CLIENT_ID: z.string().optional(),
  INTERNAL_SECRET: z.string().default("local-internal-secret"),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  AWS_SESSION_TOKEN: z.string().optional(),
});

const parsed = envSchema.parse(process.env);

export interface AppConfig {
  nodeEnv: string;
  port: number;
  authSecret: string;
  storage: "local" | "dynamo";
  dataFile: string;
  allowDemoAuth: boolean;
  corsOrigins: string[];
  awsRegion: string;
  tableName: string;
  bedrockModelId: string;
  bedrockEnabled: boolean;
  geminiApiKey?: string;
  geminiModel: string;
  sesFromEmail: string;
  sesEnabled: boolean;
  cognitoUserPoolId?: string;
  cognitoClientId?: string;
  internalSecret: string;
  awsCredentials?: {
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken?: string;
  };
}

function hasAwsCredentials(): boolean {
  return Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
}

/**
 * Secrets that ship in this repository (code defaults, template defaults, docs).
 * Anyone can read them, so a production deploy must never run with them.
 */
const KNOWN_DEFAULT_SECRETS = new Set([
  "winter-hacks-local-secret",
  "local-internal-secret",
  "winter-hacks-change-me-please",
  "winter-hacks-internal-change-me",
]);

const MIN_PRODUCTION_SECRET_LENGTH = 32;

/**
 * Fails fast when a production process would sign session tokens (or accept the
 * internal reminders call) with a guessable secret. Development/test runs are
 * unaffected so local demos still need zero configuration.
 */
export function assertProductionSecrets(config: Pick<AppConfig, "nodeEnv" | "authSecret" | "internalSecret">): void {
  if (config.nodeEnv !== "production") return;
  const problems: string[] = [];
  for (const [name, value] of [
    ["AUTH_SECRET", config.authSecret],
    ["INTERNAL_SECRET", config.internalSecret],
  ] as const) {
    if (!value || KNOWN_DEFAULT_SECRETS.has(value)) {
      problems.push(`${name} is missing or still a publicly known default`);
    } else if (value.length < MIN_PRODUCTION_SECRET_LENGTH) {
      problems.push(`${name} must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters`);
    }
  }
  if (problems.length > 0) {
    throw new Error(
      `Refusing to start in production: ${problems.join("; ")}. ` +
        "Pass random values for the AuthSecret and InternalSecret parameters when deploying.",
    );
  }
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const creds = hasAwsCredentials()
    ? {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
        ...(process.env.AWS_SESSION_TOKEN ? { sessionToken: process.env.AWS_SESSION_TOKEN } : {}),
      }
    : undefined;

  const config: AppConfig = {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    authSecret: parsed.AUTH_SECRET,
    storage: parsed.STORAGE,
    dataFile: path.isAbsolute(parsed.DATA_FILE) ? parsed.DATA_FILE : path.join(repoRoot, parsed.DATA_FILE),
    allowDemoAuth: parsed.ALLOW_DEMO_AUTH !== "false",
    corsOrigins: parsed.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean),
    awsRegion: parsed.AWS_REGION,
    tableName: parsed.TABLE_NAME,
    bedrockModelId: parsed.BEDROCK_MODEL_ID,
    bedrockEnabled: parsed.BEDROCK_ENABLED ? parsed.BEDROCK_ENABLED === "true" : false,
    ...(parsed.GEMINI_API_KEY ? { geminiApiKey: parsed.GEMINI_API_KEY } : {}),
    geminiModel: parsed.GEMINI_MODEL,
    sesFromEmail: parsed.SES_FROM_EMAIL,
    sesEnabled: parsed.SES_ENABLED ? parsed.SES_ENABLED === "true" : false,
    ...(parsed.COGNITO_USER_POOL_ID ? { cognitoUserPoolId: parsed.COGNITO_USER_POOL_ID } : {}),
    ...(parsed.COGNITO_CLIENT_ID ? { cognitoClientId: parsed.COGNITO_CLIENT_ID } : {}),
    internalSecret: parsed.INTERNAL_SECRET,
    ...(creds ? { awsCredentials: creds } : {}),
    ...overrides,
  };
  assertProductionSecrets(config);
  return config;
}

export { repoRoot };

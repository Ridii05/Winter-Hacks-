import { GiftConcierge } from "./ai/giftConcierge";
import { createApp } from "./app";
import { AuthService } from "./auth";
import { loadConfig, type AppConfig } from "./config";
import { Notifier } from "./notifications/notifier";
import { RoomService } from "./roomService";
import { DynamoStore } from "./storage/dynamoStore";
import { LocalStore } from "./storage/localStore";
import type { StorageProvider } from "./storage/types";

export interface AppRuntime {
  config: AppConfig;
  store: StorageProvider;
  auth: AuthService;
  notifier: Notifier;
  concierge: GiftConcierge;
  service: RoomService;
  app: ReturnType<typeof createApp>;
}

export function buildStore(config: AppConfig): StorageProvider {
  if (config.storage === "dynamo") {
    if (!config.awsCredentials) {
      throw new Error(
        "STORAGE=dynamo requires AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY (or an IAM role).",
      );
    }
    return new DynamoStore({
      tableName: config.tableName,
      region: config.awsRegion,
      credentials: config.awsCredentials,
      ...(process.env.DYNAMODB_ENDPOINT ? { endpoint: process.env.DYNAMODB_ENDPOINT } : {}),
    });
  }
  return new LocalStore(config.dataFile);
}

export async function createRuntime(overrides: Partial<AppConfig> = {}): Promise<AppRuntime> {
  const config = loadConfig(overrides);
  const store = buildStore(config);

  const auth = new AuthService(config.authSecret, {
    ...(config.cognitoUserPoolId ? { cognitoUserPoolId: config.cognitoUserPoolId } : {}),
    ...(config.cognitoClientId ? { cognitoClientId: config.cognitoClientId } : {}),
    cognitoRegion: config.awsRegion,
  });

  const notifier = new Notifier({
    sesEnabled: config.sesEnabled,
    sesFromEmail: config.sesFromEmail,
    region: config.awsRegion,
    ...(config.awsCredentials ? { awsCredentials: config.awsCredentials } : {}),
  });

  const concierge = new GiftConcierge({
    bedrockEnabled: config.bedrockEnabled,
    bedrockModelId: config.bedrockModelId,
    region: config.awsRegion,
    ...(config.awsCredentials ? { awsCredentials: config.awsCredentials } : {}),
    ...(config.geminiApiKey ? { geminiApiKey: config.geminiApiKey } : {}),
    geminiModel: config.geminiModel,
  });

  const aiMode = config.bedrockEnabled && config.awsCredentials
    ? "bedrock"
    : config.geminiApiKey
      ? "gemini"
      : "offline";

  const service = new RoomService({ store, notifier, concierge, aiMode });
  await service.bootstrap();

  const app = createApp({ service, auth, config });
  return { config, store, auth, notifier, concierge, service, app };
}

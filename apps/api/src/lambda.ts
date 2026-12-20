import { handle } from "hono/aws-lambda";
import { createRuntime, type AppRuntime } from "./runtime";

let runtimePromise: Promise<AppRuntime> | null = null;

function getRuntime(): Promise<AppRuntime> {
  if (!runtimePromise) runtimePromise = createRuntime();
  return runtimePromise;
}

/**
 * Single Lambda entry point for:
 *  - API Gateway HTTP API proxied requests (all /api routes + /auth/demo)
 *  - EventBridge scheduled reminder events (no requestContext)
 */
export const handler = async (event: any, context: any) => {
  const runtime = await getRuntime();

  const isApiGatewayEvent = Boolean(event?.requestContext);
  if (!isApiGatewayEvent) {
    // EventBridge cron (daily shipping reminders) or manual invocation.
    const result = await runtime.service.runScheduledReminders();
    return { ok: true, ...result };
  }

  return handle(runtime.app)(event, context);
};

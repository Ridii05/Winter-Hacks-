import { timingSafeEqual } from "node:crypto";
import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { z } from "zod";
import {
  createRoomInputSchema,
  drawInputSchema,
  dropoutInputSchema,
  elfMessageInputSchema,
  exclusionInputSchema,
  giftIdeasInputSchema,
  joinRoomInputSchema,
  normalizeCode,
  parcelUpdateSchema,
  replacementInputSchema,
  shippingUpdateSchema,
  toPublicParticipant,
  wishlistUpdateSchema,
  type HealthView,
  type Room,
} from "@secret-santa/core";
import type { AuthClaims, AuthService } from "./auth";
import type { AppConfig } from "./config";
import { RoomService, ServiceError } from "./roomService";

type AppEnv = {
  Variables: {
    callerId: string;
    roomCode: string;
    claims: AuthClaims;
  };
};

export interface AppDependencies {
  service: RoomService;
  auth: AuthService;
  config: AppConfig;
}

const demoAuthBodySchema = z.object({
  roomCode: z.string().min(1).default("WINTER26"),
  participantId: z.string().min(1),
});

async function parseJson<S extends z.ZodTypeAny>(
  request: { json: () => Promise<unknown> },
  schema: S,
): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new ServiceError(400, "invalid_json", "Request body must be valid JSON.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ServiceError(
      400,
      "validation_error",
      parsed.error.issues[0]?.message ?? "Invalid request.",
      parsed.error.flatten(),
    );
  }
  return parsed.data;
}

function aiMode(config: AppConfig): "bedrock" | "gemini" | "offline" {
  if (config.bedrockEnabled && config.awsCredentials) return "bedrock";
  if (config.geminiApiKey) return "gemini";
  return "offline";
}

/** Constant-time string comparison (length-checked) for shared secrets. */
function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function createApp(deps: AppDependencies): Hono<AppEnv> {
  const { service, auth, config } = deps;
  const app = new Hono<AppEnv>();

  const allowedOrigins = config.corsOrigins.includes("*") ? "*" : config.corsOrigins;
  app.use(
    "*",
    cors({
      origin: allowedOrigins,
      allowHeaders: ["Content-Type", "Authorization", "X-Internal-Secret"],
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      maxAge: 600,
    }),
  );

  if (config.nodeEnv !== "test") {
    app.use("/api/*", async (c, next) => {
      const started = Date.now();
      await next();
      console.log(`${c.req.method} ${c.req.path} → ${c.res.status} (${Date.now() - started}ms)`);
    });
  }

  const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
    const header = c.req.header("authorization") ?? "";
    const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
    if (!token) throw new ServiceError(401, "unauthorized", "Sign in to continue.");
    const claims = await auth.verify(token);
    if (!claims) {
      throw new ServiceError(
        401,
        "unauthorized",
        "Your session is invalid or has expired. Pick a persona or join the room again.",
      );
    }
    c.set("claims", claims);
    c.set("callerId", claims.participantId);
    c.set("roomCode", claims.roomCode);
    await next();
  });

  const roomCodeForCaller = (c: Context<AppEnv>): string => {
    const claims = c.get("claims");
    const code = normalizeCode(c.req.param("code") ?? "");
    if (code !== claims.roomCode) {
      throw new ServiceError(403, "wrong_room", "This session is for a different room.");
    }
    return code;
  };

  const issueSession = (room: Room, participantId: string, name: string) => ({
    token: auth.issue(participantId, room.code, name),
    roomCode: room.code,
  });

  /* --------------------------------- public -------------------------------- */

  app.get("/api/health", (c) => {
    const view: HealthView = {
      ok: true,
      service: "secret-santa-sorted-api",
      mode: config.storage,
      storage: config.storage,
      ai: aiMode(config),
      time: new Date().toISOString(),
    };
    return c.json(view);
  });

  app.post("/api/rooms", async (c) => {
    const input = await parseJson(c.req, createRoomInputSchema);
    const { room, participant } = await service.createRoom(input);
    const session = issueSession(room, participant.id, participant.name);
    return c.json(
      {
        ...session,
        participant: toPublicParticipant(participant),
        summary: await service.getRoomSummary(room.code, participant.id),
      },
      201,
    );
  });

  app.post("/api/rooms/:code/join", async (c) => {
    const code = normalizeCode(c.req.param("code") ?? "");
    const input = await parseJson(c.req, joinRoomInputSchema);
    const { room, participant } = await service.joinRoom(code, input);
    const session = issueSession(room, participant.id, participant.name);
    return c.json(
      {
        ...session,
        participant: toPublicParticipant(participant),
        summary: await service.getRoomSummary(room.code, participant.id),
      },
      201,
    );
  });

  if (config.allowDemoAuth) {
    app.get("/api/demo/personas", async (c) => {
      const code = normalizeCode(c.req.query("roomCode") ?? "WINTER26");
      const result = await service.getDemoPersonas(code);
      return c.json({ ...result, demoAuthEnabled: true });
    });

    app.post("/api/auth/demo", async (c) => {
      const input = await parseJson(c.req, demoAuthBodySchema);
      const code = normalizeCode(input.roomCode);
      const { room, participant } = await service.demoAuth(code, input.participantId);
      const session = issueSession(room, participant.id, participant.name);
      return c.json({
        ...session,
        participant: toPublicParticipant(participant),
        summary: await service.getRoomSummary(room.code, participant.id),
      });
    });

    app.post("/api/demo/launch", async (c) => {
      const room = await service.launchDemo();
      const host = room.participants.find((p) => p.id === room.hostId)!;
      const session = issueSession(room, host.id, host.name);
      const personas = await service.getDemoPersonas(room.code);
      return c.json({
        ...session,
        participant: toPublicParticipant(host),
        personas: personas.participants,
        summary: await service.getRoomSummary(room.code, host.id),
      });
    });

    app.post("/api/demo/reset", async (c) => {
      const room = await service.resetDemo();
      const host = room.participants.find((p) => p.id === room.hostId)!;
      const session = issueSession(room, host.id, host.name);
      const personas = await service.getDemoPersonas(room.code);
      return c.json({
        ...session,
        participant: toPublicParticipant(host),
        personas: personas.participants,
        summary: await service.getRoomSummary(room.code, host.id),
      });
    });
  }

  /* ------------------------------ room summary ----------------------------- */

  app.get("/api/rooms/:code", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    return c.json(await service.getRoomSummary(code, c.get("callerId")));
  });

  /* -------------------------------- wishlist ------------------------------- */

  app.get("/api/rooms/:code/wishlist", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    return c.json(await service.getMyWishlist(code, c.get("callerId")));
  });

  app.put("/api/rooms/:code/wishlist", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    const input = await parseJson(c.req, wishlistUpdateSchema);
    return c.json(await service.updateMyWishlist(code, c.get("callerId"), input));
  });

  /* ------------------------------ shipping vault --------------------------- */

  app.get("/api/rooms/:code/shipping", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    return c.json(await service.getMyShipping(code, c.get("callerId")));
  });

  app.put("/api/rooms/:code/shipping", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    const input = await parseJson(c.req, shippingUpdateSchema);
    return c.json(await service.updateMyShipping(code, c.get("callerId"), input));
  });

  /* ---------------------------------- match -------------------------------- */

  app.get("/api/rooms/:code/match", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    return c.json(await service.getMyMatch(code, c.get("callerId")));
  });

  app.post("/api/rooms/:code/match/reveal", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    return c.json(await service.revealMatch(code, c.get("callerId")));
  });

  app.patch("/api/rooms/:code/match/parcel", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    const input = await parseJson(c.req, parcelUpdateSchema);
    return c.json(await service.updateParcel(code, c.get("callerId"), input));
  });

  app.post("/api/rooms/:code/ai/gift-ideas", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    const raw = await c.req.text();
    let body: unknown = {};
    if (raw.trim()) {
      try {
        body = JSON.parse(raw);
      } catch {
        throw new ServiceError(400, "invalid_json", "Request body must be valid JSON.");
      }
    }
    const parsed = giftIdeasInputSchema.safeParse(body);
    if (!parsed.success) {
      throw new ServiceError(400, "validation_error", "Invalid gift ideas request.", parsed.error.flatten());
    }
    return c.json(await service.suggestGifts(code, c.get("callerId"), parsed.data));
  });

  /* -------------------------------- exclusions ------------------------------ */

  app.post("/api/rooms/:code/exclusions", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    const input = await parseJson(c.req, exclusionInputSchema);
    return c.json(await service.addExclusion(code, c.get("callerId"), input), 201);
  });

  app.delete("/api/rooms/:code/exclusions/:ruleId", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    const ruleId = c.req.param("ruleId") ?? "";
    return c.json(await service.removeExclusion(code, c.get("callerId"), ruleId));
  });

  app.get("/api/rooms/:code/feasibility", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    return c.json(await service.getFeasibility(code, c.get("callerId")));
  });

  /* ----------------------------------- draw --------------------------------- */

  app.post("/api/rooms/:code/draw", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    const raw = await c.req.json().catch(() => ({}));
    const parsed = drawInputSchema.safeParse(raw ?? {});
    if (!parsed.success) {
      throw new ServiceError(400, "validation_error", "Invalid draw options.", parsed.error.flatten());
    }
    return c.json(await service.runDraw(code, c.get("callerId"), parsed.data));
  });

  /* ------------------------- dropout + replacement -------------------------- */

  app.post("/api/rooms/:code/dropout", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    const input = await parseJson(c.req, dropoutInputSchema);
    return c.json(await service.dropout(code, c.get("callerId"), input));
  });

  app.post("/api/rooms/:code/replacement", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    const input = await parseJson(c.req, replacementInputSchema);
    return c.json(await service.addReplacement(code, c.get("callerId"), input), 201);
  });

  /* ----------------------------------- chat --------------------------------- */

  app.get("/api/rooms/:code/chat/threads", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    return c.json({ threads: await service.getChatThreads(code, c.get("callerId")) });
  });

  app.get("/api/rooms/:code/chat/threads/:threadId/messages", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    const threadId = c.req.param("threadId") ?? "";
    return c.json(await service.getThreadMessages(code, c.get("callerId"), threadId));
  });

  app.post("/api/rooms/:code/chat/threads/:threadId/messages", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    const threadId = c.req.param("threadId") ?? "";
    const input = await parseJson(c.req, elfMessageInputSchema);
    return c.json(await service.sendThreadMessage(code, c.get("callerId"), threadId, input), 201);
  });

  /* --------------------- notifications + reminders -------------------------- */

  app.get("/api/rooms/:code/notifications", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    return c.json({ notifications: await service.getMyNotifications(code, c.get("callerId")) });
  });

  app.post("/api/rooms/:code/reminders", requireAuth, async (c) => {
    const code = roomCodeForCaller(c);
    return c.json(await service.sendReminders(code, c.get("callerId")));
  });

  app.post("/api/internal/reminders", async (c) => {
    const secret = c.req.header("x-internal-secret") ?? "";
    if (!safeEqual(secret, config.internalSecret)) {
      throw new ServiceError(403, "forbidden", "Internal endpoint.");
    }
    return c.json(await service.runScheduledReminders());
  });

  /* --------------------------------- errors --------------------------------- */

  app.notFound((c) => c.json({ error: { code: "not_found", message: "Route not found." } }, 404));

  app.onError((err, c) => {
    if (err instanceof ServiceError) {
      return c.json(
        {
          error: {
            code: err.code,
            message: err.message,
            ...(err.details !== undefined ? { details: err.details } : {}),
          },
        },
        err.status as ContentfulStatusCode,
      );
    }
    if (err instanceof z.ZodError) {
      return c.json(
        {
          error: {
            code: "validation_error",
            message: err.issues[0]?.message ?? "Invalid request.",
            details: err.flatten(),
          },
        },
        400,
      );
    }
    if (err instanceof HTTPException) {
      return c.json(
        { error: { code: "http_error", message: err.message } },
        err.status as ContentfulStatusCode,
      );
    }
    console.error("[api] Unhandled error:", err);
    return c.json(
      { error: { code: "internal_error", message: "Something went wrong on the server." } },
      500,
    );
  });

  return app;
}

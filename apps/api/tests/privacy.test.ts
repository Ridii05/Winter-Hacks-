import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createRuntime, type AppRuntime } from "../src/runtime";

/* -------------------------------------------------------------------------- */
/*  Harness                                                                    */
/* -------------------------------------------------------------------------- */

const tempDirs: string[] = [];
const runtimes: AppRuntime[] = [];

async function makeRuntime(): Promise<AppRuntime> {
  const dir = await mkdtemp(path.join(tmpdir(), "secret-santa-test-"));
  tempDirs.push(dir);
  const runtime = await createRuntime({
    storage: "local",
    dataFile: path.join(dir, "store.json"),
    authSecret: "unit-test-secret-key",
    allowDemoAuth: true,
    nodeEnv: "test",
    bedrockEnabled: false,
    awsCredentials: undefined,
    geminiApiKey: undefined,
    geminiModel: "gemini-2.0-flash",
    sesEnabled: false,
    corsOrigins: ["*"],
  });
  runtimes.push(runtime);
  return runtime;
}

afterEach(async () => {
  while (runtimes.length) await runtimes.pop();
  while (tempDirs.length) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
});

interface ApiResult {
  status: number;
  json: any;
  text: string;
}

async function call(
  runtime: AppRuntime,
  method: string,
  route: string,
  options: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<ApiResult> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const response = await runtime.app.request(route, {
    method,
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const text = await response.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: response.status, json, text };
}

async function launchDemo(runtime: AppRuntime) {
  const response = await call(runtime, "POST", "/api/demo/launch");
  expect(response.status).toBe(200);
  return response.json as {
    token: string;
    roomCode: string;
    personas: Array<{ id: string; name: string }>;
  };
}

async function demoToken(runtime: AppRuntime, participantId: string): Promise<string> {
  const response = await call(runtime, "POST", "/api/auth/demo", {
    body: { roomCode: "WINTER26", participantId },
  });
  expect(response.status).toBe(200);
  return response.json.token as string;
}

async function allWinterTokens(runtime: AppRuntime): Promise<Record<string, string>> {
  const ids = ["p_priya", "p_dev", "p_neha", "p_omar", "p_ananya", "p_rohan"];
  const tokens: Record<string, string> = {};
  for (const id of ids) tokens[id] = await demoToken(runtime, id);
  return tokens;
}

const WINTER_CYCLE: Record<string, string> = {
  p_priya: "p_dev",
  p_dev: "p_neha",
  p_neha: "p_omar",
  p_omar: "p_ananya",
  p_ananya: "p_rohan",
  p_rohan: "p_priya",
};

/* -------------------------------------------------------------------------- */
/*  1. Public surfaces never expose private data                               */
/* -------------------------------------------------------------------------- */

describe("public surfaces and vault privacy", () => {
  it("never exposes wishlists, addresses, emails, or edges in summaries/personas", async () => {
    const runtime = await makeRuntime();
    const launch = await launchDemo(runtime);

    const secrets = [
      "Indiranagar",
      "Hauz Khas",
      "Bandra",
      "Koregaon",
      "Jubilee Hills",
      "C-Scheme",
      "Pour-over coffee dripper",
      "Thermal travel mug",
      "Mystery paperback",
      "Mechanical keycap set",
      "Fine-liner pens",
      "Indie board game",
      "@winter26.demo",
    ];

    const personas = await call(runtime, "GET", "/api/demo/personas?roomCode=WINTER26");
    expect(personas.status).toBe(200);
    for (const secret of secrets) expect(personas.text).not.toContain(secret);
    for (const persona of personas.json.participants) {
      expect(persona).not.toHaveProperty("wishlist");
      expect(persona).not.toHaveProperty("shipping");
      expect(persona).not.toHaveProperty("email");
      expect(persona).not.toHaveProperty("allergies");
    }

    const summary = await call(runtime, "GET", "/api/rooms/WINTER26", { token: launch.token });
    expect(summary.status).toBe(200);
    for (const secret of secrets) expect(summary.text).not.toContain(secret);
    expect(summary.json).not.toHaveProperty("edges");
    expect(summary.json.participants).toHaveLength(6);
    expect(summary.json.progress.matchedCount).toBe(6);
    expect(summary.json.exclusions).toHaveLength(2);
    expect(summary.json.draw.status).toBe("complete");
    // Only aggregate progress is exposed.
    expect(JSON.stringify(summary.json)).not.toContain("p_priya->");
  });

  it("shows exclusion rules only to the host", async () => {
    const runtime = await makeRuntime();
    await launchDemo(runtime);
    const dev = await demoToken(runtime, "p_dev");
    const host = await demoToken(runtime, "p_priya");

    const asGuest = await call(runtime, "GET", "/api/rooms/WINTER26", { token: dev });
    expect(asGuest.status).toBe(200);
    expect(asGuest.json.exclusions).toEqual([]);
    expect(asGuest.json.exclusionCount).toBe(2);
    expect(asGuest.json.viewer.isHost).toBe(false);

    const asHost = await call(runtime, "GET", "/api/rooms/WINTER26", { token: host });
    expect(asHost.json.exclusions).toHaveLength(2);
    expect(asHost.json.exclusions.map((e: any) => e.type)).toEqual(["mutual", "mutual"]);
    expect(asHost.json.viewer.isHost).toBe(true);
  });

  it("only returns the caller's own wishlist and shipping vault through /wishlist and /shipping", async () => {
    const runtime = await makeRuntime();
    await launchDemo(runtime);
    const priya = await demoToken(runtime, "p_priya");
    const dev = await demoToken(runtime, "p_dev");

    const devWishlist = await call(runtime, "GET", "/api/rooms/WINTER26/wishlist?participantId=p_neha", {
      token: dev,
    });
    expect(devWishlist.status).toBe(200);
    expect(devWishlist.json.participantId).toBe("p_dev");
    expect(devWishlist.json.items.map((i: any) => i.title)).toEqual([
      "Thermal travel mug",
      "Coding stickers",
    ]);
    expect(devWishlist.text).not.toContain("Mystery paperback");
    expect(devWishlist.text).not.toContain("Knit beanie");

    const priyaShipping = await call(runtime, "GET", "/api/rooms/WINTER26/shipping?participantId=p_dev", {
      token: priya,
    });
    expect(priyaShipping.json.participantId).toBe("p_priya");
    expect(priyaShipping.json.shipping.line1).toBe("14 Indiranagar 2nd Stage");
    expect(priyaShipping.text).not.toContain("Hauz Khas");

    // Editing one's own vault never touches anyone else's.
    const update = await call(runtime, "PUT", "/api/rooms/WINTER26/shipping", {
      token: dev,
      body: {
        line1: "Flat 9, New Secret Lane",
        city: "Delhi",
        state: "Delhi",
        postalCode: "110016",
        country: "India",
      },
    });
    expect(update.status).toBe(200);
    const priyaAfter = await call(runtime, "GET", "/api/rooms/WINTER26/shipping", { token: priya });
    expect(priyaAfter.json.shipping.line1).toBe("14 Indiranagar 2nd Stage");
  });

  it("rejects unauthenticated and cross-room tokens", async () => {
    const runtime = await makeRuntime();
    await launchDemo(runtime);
    const dev = await demoToken(runtime, "p_dev");

    expect((await call(runtime, "GET", "/api/rooms/WINTER26")).status).toBe(401);
    expect(
      (await call(runtime, "GET", "/api/rooms/WINTER26", { token: "not-a-jwt" })).status,
    ).toBe(401);
    expect((await call(runtime, "GET", "/api/rooms/OTHER1", { token: dev })).status).toBe(403);
    expect((await call(runtime, "GET", "/api/rooms/NOPE99", { token: dev })).status).toBe(403);
  });
});

/* -------------------------------------------------------------------------- */
/*  2. Blind host + vault isolation                                            */
/* -------------------------------------------------------------------------- */

describe("Blind Host Mode and the Shipping Address Vault", () => {
  it("keeps a host blind to everyone else's match, even their own giftee's giftee", async () => {
    const runtime = await makeRuntime();
    await launchDemo(runtime);
    const tokens = await allWinterTokens(runtime);

    const hidden = await call(runtime, "GET", "/api/rooms/WINTER26/match", { token: tokens.p_priya! });
    expect(hidden.status).toBe(200);
    expect(hidden.json).toMatchObject({ hasMatch: true, revealed: false, giftee: null, edge: null });
    expect(hidden.text).not.toContain("Dev");
    expect(hidden.text).not.toContain("Neha");
    expect(hidden.text).not.toContain("Bandra");

    const revealed = await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", {
      token: tokens.p_priya!,
    });
    expect(revealed.status).toBe(200);
    expect(revealed.json.match.giftee.name).toBe("Dev");
    expect(revealed.json.match.revealed).toBe(true);
    expect(revealed.json.match.giftee.shipping.line1).toBe("Flat 3B, Hauz Khas Village");
    expect(revealed.text).not.toContain("Bandra");
    expect(revealed.text).not.toContain("Mystery paperback");

    // Query params are ignored: asking for someone else's match returns yours.
    const spoofed = await call(runtime, "GET", "/api/rooms/WINTER26/match?participantId=p_dev", {
      token: tokens.p_priya!,
    });
    expect(spoofed.json.giftee.id).toBe("p_dev");

    // Even after every other Santa reveals, the host's view is still only her own match.
    const devReveal = await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", {
      token: tokens.p_dev!,
    });
    expect(devReveal.json.match.giftee.name).toBe("Neha");
    expect(devReveal.text).toContain("Bandra");
    expect(devReveal.text).not.toContain("Hauz Khas");

    const priyaAgain = await call(runtime, "GET", "/api/rooms/WINTER26/match", {
      token: tokens.p_priya!,
    });
    expect(priyaAgain.json.giftee.id).toBe("p_dev");
    expect(priyaAgain.text).not.toContain("Bandra");

    const summary = await call(runtime, "GET", "/api/rooms/WINTER26", { token: tokens.p_priya! });
    expect(summary.text).not.toContain("Bandra");
    expect(summary.text).not.toContain("Mystery paperback");
    expect(summary.json).not.toHaveProperty("edges");
  });

  it("unlocks each giftee's address only for their assigned Santa after reveal", async () => {
    const runtime = await makeRuntime();
    await launchDemo(runtime);
    const tokens = await allWinterTokens(runtime);

    const expected: Record<string, { name: string; line: string; wish: string }> = {
      p_priya: { name: "Dev", line: "Flat 3B, Hauz Khas Village", wish: "Thermal travel mug" },
      p_dev: { name: "Neha", line: "7 Bandra West, Turner Road", wish: "Mystery paperback" },
      p_neha: { name: "Omar", line: "22 Koregaon Park, Lane 6", wish: "Mechanical keycap set" },
      p_omar: { name: "Ananya", line: "9 Jubilee Hills, Road No. 36", wish: "Sketchbook" },
      p_ananya: { name: "Rohan", line: "5 C-Scheme, Ashok Marg", wish: "Indie board game" },
      p_rohan: { name: "Priya", line: "14 Indiranagar 2nd Stage", wish: "Pour-over coffee dripper" },
    };

    for (const [santaId, want] of Object.entries(expected)) {
      const before = await call(runtime, "GET", "/api/rooms/WINTER26/match", {
        token: tokens[santaId]!,
      });
      expect(before.json.revealed).toBe(false);
      expect(before.json.giftee).toBeNull();

      const reveal = await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", {
        token: tokens[santaId]!,
      });
      expect(reveal.status).toBe(200);
      expect(reveal.json.match.giftee.id).toBe(WINTER_CYCLE[santaId]);
      expect(reveal.json.match.giftee.name).toBe(want.name);
      expect(reveal.json.match.giftee.shipping.line1).toBe(want.line);
      expect(reveal.json.match.giftee.wishlist.map((i: any) => i.title)).toContain(want.wish);
    }

    // Addresses never appear in the audit feed or summaries.
    const summary = await call(runtime, "GET", "/api/rooms/WINTER26", { token: tokens.p_neha! });
    for (const line of Object.values(expected).map((e) => e.line)) {
      expect(summary.text).not.toContain(line);
    }
  });
});

/* -------------------------------------------------------------------------- */
/*  3. Anonymous Elf Chat masking                                              */
/* -------------------------------------------------------------------------- */

describe("Anonymous Elf Chat", () => {
  it("masks the Santa from the giftee and never exposes the giftee to the host", async () => {
    const runtime = await makeRuntime();
    await launchDemo(runtime);
    const tokens = await allWinterTokens(runtime);

    // Dev is Priya's giftee's ... no: Dev is the Santa of Neha, and the seeded conversation exists.
    const devThreads = await call(runtime, "GET", "/api/rooms/WINTER26/chat/threads", {
      token: tokens.p_dev!,
    });
    expect(devThreads.status).toBe(200);
    // Dev has two inboxes: Santa → Neha, and an anonymous giftee thread from Rohan.
    expect(devThreads.json.threads).toHaveLength(2);
    const devThread = devThreads.json.threads.find((t: any) => t.role === "santa");
    expect(devThread).toBeTruthy();
    expect(devThread.counterpart.label).toBe("Neha");
    expect(devThread.counterpart.city).toBe("Mumbai");
    expect(devThread).not.toHaveProperty("santaId");
    expect(devThread).not.toHaveProperty("gifteeId");
    expect(devThreads.json.threads.find((t: any) => t.role === "giftee")).toMatchObject({
      counterpart: { label: "Your Secret Santa" },
      lastMessage: null,
    });
    expect(devThreads.json.threads.find((t: any) => t.role === "giftee").counterpart.city).toBeUndefined();

    const nehaThreads = await call(runtime, "GET", "/api/rooms/WINTER26/chat/threads", {
      token: tokens.p_neha!,
    });
    expect(nehaThreads.status).toBe(200);
    expect(nehaThreads.json.threads).toHaveLength(2);
    const nehaThread = nehaThreads.json.threads.find((t: any) => t.role === "giftee");
    expect(nehaThread.role).toBe("giftee");
    expect(nehaThread.counterpart.label).toBe("Your Secret Santa");
    expect(nehaThread.counterpart.city).toBeUndefined();
    expect(nehaThread.lastMessage.preview).toContain("locked-room");
    expect(nehaThreads.json.threads.find((t: any) => t.role === "santa").counterpart.label).toBe(
      "Omar",
    );
    expect(nehaThreads.text).not.toContain("Dev");
    expect(nehaThreads.text).not.toContain("Delhi");
    expect(nehaThreads.text).not.toContain("p_dev");

    const nehaMessages = await call(
      runtime,
      "GET",
      `/api/rooms/WINTER26/chat/threads/${nehaThread.id}/messages`,
      { token: tokens.p_neha! },
    );
    expect(nehaMessages.status).toBe(200);
    expect(nehaMessages.json.messages).toHaveLength(3);
    expect(nehaMessages.json.messages[0]).toMatchObject({
      fromMe: false,
      label: "Your Secret Santa",
    });
    expect(nehaMessages.json.messages[1]).toMatchObject({
      fromMe: true,
      label: "You (Giftee)",
    });
    expect(nehaMessages.text).not.toContain("Dev");
    expect(nehaMessages.text).not.toContain("Delhi");
    expect(nehaMessages.text).not.toContain("p_dev");
    expect(nehaMessages.text).not.toContain("senderId");

    const devMessages = await call(
      runtime,
      "GET",
      `/api/rooms/WINTER26/chat/threads/${devThread.id}/messages`,
      { token: tokens.p_dev! },
    );
    expect(devMessages.json.messages[0].label).toBe("You (Secret Santa)");
    expect(devMessages.json.messages[1].label).toBe("Neha");

    // The host cannot open a conversation that isn't hers.
    const hostPeek = await call(
      runtime,
      "GET",
      `/api/rooms/WINTER26/chat/threads/${nehaThread.id}/messages`,
      { token: tokens.p_priya! },
    );
    expect(hostPeek.status).toBe(404);
    const hostThreads = await call(runtime, "GET", "/api/rooms/WINTER26/chat/threads", {
      token: tokens.p_priya!,
    });
    expect(hostThreads.json.threads).toHaveLength(2);
    expect(hostThreads.json.threads.find((t: any) => t.role === "santa").counterpart.label).toBe(
      "Dev",
    );
    expect(hostThreads.json.threads.some((t: any) => t.counterpart.label === "Neha")).toBe(false);
  });

  it("delivers anonymous messages both ways and masks the sender for the giftee", async () => {
    const runtime = await makeRuntime();
    await launchDemo(runtime);
    const neha = await demoToken(runtime, "p_neha");
    const dev = await demoToken(runtime, "p_dev");

    const threads = await call(runtime, "GET", "/api/rooms/WINTER26/chat/threads", { token: neha });
    const threadId = threads.json.threads.find((t: any) => t.role === "giftee").id as string;

    const sent = await call(runtime, "POST", `/api/rooms/WINTER26/chat/threads/${threadId}/messages`, {
      token: neha,
      body: { body: "Would a locked-room mystery box work?" },
    });
    expect(sent.status).toBe(201);
    const mine = sent.json.messages[sent.json.messages.length - 1];
    expect(mine).toMatchObject({ fromMe: true, label: "You (Giftee)" });
    expect(sent.text).toContain("Would a locked-room");
    expect(sent.text).not.toContain("p_dev");
    expect(sent.text).not.toContain("Dev");

    const asDev = await call(runtime, "GET", `/api/rooms/WINTER26/chat/threads/${threadId}/messages`, {
      token: dev,
    });
    const last = asDev.json.messages[asDev.json.messages.length - 1];
    expect(last).toMatchObject({ fromMe: false, label: "Neha" });
    expect(last.body).toBe("Would a locked-room mystery box work?");

    const empty = await call(runtime, "POST", `/api/rooms/WINTER26/chat/threads/${threadId}/messages`, {
      token: neha,
      body: { body: "   " },
    });
    expect(empty.status).toBe(400);

    const outsider = await demoToken(runtime, "p_omar");
    const forbidden = await call(
      runtime,
      "GET",
      `/api/rooms/WINTER26/chat/threads/${threadId}/messages`,
      { token: outsider },
    );
    expect(forbidden.status).toBe(404);
  });
});

/* -------------------------------------------------------------------------- */
/*  4. Late dropout — zero-leakage splice                                      */
/* -------------------------------------------------------------------------- */

describe("Late dropout without leaking secrets", () => {
  it("splices Priya → Dev → Neha into Priya → Neha, touching only Priya", async () => {
    const runtime = await makeRuntime();
    await launchDemo(runtime);
    const tokens = await allWinterTokens(runtime);

    for (const token of Object.values(tokens)) {
      await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", { token });
    }
    const before: Record<string, string> = {};
    for (const [santaId, token] of Object.entries(tokens)) {
      const match = await call(runtime, "GET", "/api/rooms/WINTER26/match", { token });
      before[santaId] = match.json.giftee.id;
    }
    expect(before).toEqual(WINTER_CYCLE);

    const dropped = await call(runtime, "POST", "/api/rooms/WINTER26/dropout", {
      token: tokens.p_dev!,
      body: { reason: "Urgent travel conflict" },
    });
    expect(dropped.status).toBe(200);
    expect(dropped.json).toMatchObject({
      status: "ok",
      droppedParticipantId: "p_dev",
      mode: "splice",
      activeCount: 5,
      matchedCount: 5,
      yourMatchUpdated: false,
    });
    expect(dropped.json).not.toHaveProperty("changedSantaIds");
    expect(dropped.json).not.toHaveProperty("pairs");

    // Dev's old token is now useless.
    const devAfter = await call(runtime, "GET", "/api/rooms/WINTER26", { token: tokens.p_dev! });
    expect(devAfter.status).toBe(403);
    expect(devAfter.json.error.code).toBe("left_room");

    // Priya was already revealed, so her updated assignment is immediately visible — to her only.
    const priyaMatch = await call(runtime, "GET", "/api/rooms/WINTER26/match", {
      token: tokens.p_priya!,
    });
    expect(priyaMatch.status).toBe(200);
    expect(priyaMatch.json).toMatchObject({
      hasMatch: true,
      revealed: true,
      edge: { parcelStatus: "matched" },
    });
    expect(priyaMatch.json.giftee.id).toBe("p_neha");
    expect(priyaMatch.json.giftee.name).toBe("Neha");
    expect(priyaMatch.json.giftee.city).toBe("Mumbai");
    expect(priyaMatch.text).not.toContain("p_dev");
    expect(priyaMatch.json.giftee.wishlist.map((i: any) => i.title)).toContain("Mystery paperback");

    // Unaffected Santas keep their exact matches.
    const after: Record<string, string> = { p_priya: "p_neha" };
    for (const id of ["p_neha", "p_omar", "p_ananya", "p_rohan"]) {
      const match = await call(runtime, "GET", "/api/rooms/WINTER26/match", { token: tokens[id]! });
      after[id] = match.json.giftee.id;
    }
    expect(after).toEqual({
      p_priya: "p_neha",
      p_neha: "p_omar",
      p_omar: "p_ananya",
      p_ananya: "p_rohan",
      p_rohan: "p_priya",
    });
    // Omar, Ananya and Rohan are untouched.
    expect(after.p_omar).toBe(before.p_omar);
    expect(after.p_ananya).toBe(before.p_ananya);
    expect(after.p_rohan).toBe(before.p_rohan);
    // Neha's own giftee didn't change — and she never learns who her Santa was.
    expect(after.p_neha).toBe(before.p_neha);

    // Only Priya receives a reassignment notification.
    for (const id of ["p_priya", "p_neha", "p_omar", "p_ananya", "p_rohan"]) {
      const notifications = await call(runtime, "GET", "/api/rooms/WINTER26/notifications", {
        token: tokens[id]!,
      });
      expect(notifications.status).toBe(200);
      expect(notifications.json.notifications.every((n: any) => n.participantId === id)).toBe(true);
      const reassignments = notifications.json.notifications.filter(
        (n: any) => n.template === "dropout.reassigned",
      );
      if (id === "p_priya") {
        expect(reassignments).toHaveLength(1);
        expect(reassignments[0].status).toBe("captured");
        expect(reassignments[0].provider).toBe("outbox");
        expect(reassignments[0].subject).toContain("updated");
        // The email itself is spoiler-free.
        expect(reassignments[0].body).not.toContain("Neha");
        expect(reassignments[0].body).not.toContain("Dev");
        expect(reassignments[0].body).not.toContain("Mumbai");
      } else {
        expect(reassignments).toHaveLength(0);
      }
    }

    // The host's audit feed knows a generic splice happened, never who got whom.
    const summary = await call(runtime, "GET", "/api/rooms/WINTER26", { token: tokens.p_priya! });
    expect(summary.json.progress).toMatchObject({
      activeCount: 5,
      matchedCount: 5,
      droppedCount: 1,
    });
    expect(summary.json.participants.find((p: any) => p.id === "p_dev").status).toBe("dropped");
    const spliceAudit = summary.json.audit.find((e: any) => e.type === "dropout.repaired");
    expect(spliceAudit).toBeTruthy();
    expect(spliceAudit.message).not.toContain("Neha");
    expect(spliceAudit.message).not.toContain("Dev");
    expect(spliceAudit.message).not.toContain("p_");
    expect(summary.json).not.toHaveProperty("edges");

    // Dev's old thread with Neha disappeared; Priya gets a fresh anonymous thread with Neha.
    const nehaThreads = await call(runtime, "GET", "/api/rooms/WINTER26/chat/threads", {
      token: tokens.p_neha!,
    });
    expect(nehaThreads.json.threads).toHaveLength(2);
    const nehaGifteeThread = nehaThreads.json.threads.find((t: any) => t.role === "giftee");
    expect(nehaGifteeThread.counterpart.label).toBe("Your Secret Santa");
    expect(nehaGifteeThread.lastMessage).toBeNull();
    expect(nehaThreads.text).not.toContain("Priya");
    expect(nehaThreads.text).not.toContain("p_priya");

    const priyaThreads = await call(runtime, "GET", "/api/rooms/WINTER26/chat/threads", {
      token: tokens.p_priya!,
    });
    expect(priyaThreads.json.threads).toHaveLength(2);
    const santaThread = priyaThreads.json.threads.find((t: any) => t.role === "santa");
    expect(santaThread.counterpart.label).toBe("Neha");
    expect(santaThread.lastMessage).toBeNull();
  });

  it("keeps the host blind and the affected Santa uniquely notified when the host is not affected", async () => {
    const runtime = await makeRuntime();
    await launchDemo(runtime);
    const tokens = await allWinterTokens(runtime);
    for (const token of Object.values(tokens)) {
      await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", { token });
    }

    // Drop Omar: Neha → Omar → Ananya becomes Neha → Ananya. Host Priya is unaffected.
    const dropped = await call(runtime, "POST", "/api/rooms/WINTER26/dropout", {
      token: tokens.p_omar!,
      body: {},
    });
    expect(dropped.status).toBe(200);
    expect(dropped.json.mode).toBe("splice");
    expect(dropped.json.yourMatchUpdated).toBe(false);

    const priyaMatch = await call(runtime, "GET", "/api/rooms/WINTER26/match", {
      token: tokens.p_priya!,
    });
    expect(priyaMatch.json.giftee.id).toBe("p_dev");

    const priyaNotifications = await call(runtime, "GET", "/api/rooms/WINTER26/notifications", {
      token: tokens.p_priya!,
    });
    expect(
      priyaNotifications.json.notifications.filter(
        (n: any) => n.template === "dropout.reassigned",
      ),
    ).toHaveLength(0);

    const nehaNotifications = await call(runtime, "GET", "/api/rooms/WINTER26/notifications", {
      token: tokens.p_neha!,
    });
    expect(
      nehaNotifications.json.notifications.filter(
        (n: any) => n.template === "dropout.reassigned",
      ),
    ).toHaveLength(1);

    const nehaMatch = await call(runtime, "GET", "/api/rooms/WINTER26/match", {
      token: tokens.p_neha!,
    });
    expect(nehaMatch.json.giftee.id).toBe("p_ananya");
    expect(nehaMatch.json.revealed).toBe(true);

    // Host summary reveals neither the changed Santa nor the new edge.
    const summary = await call(runtime, "GET", "/api/rooms/WINTER26", { token: tokens.p_priya! });
    expect(summary.json).not.toHaveProperty("edges");
    expect(summary.json.progress.matchedCount).toBe(5);
    expect(summary.json.audit.some((e: any) => e.visibility === "private")).toBe(false);
    expect(summary.json.audit.some((e: any) => e.type === "dropout.repaired")).toBe(true);
    // Asking with a spoofed query still returns Priya's own match.
    const spoof = await call(runtime, "GET", "/api/rooms/WINTER26/match?participantId=p_neha", {
      token: tokens.p_priya!,
    });
    expect(spoof.json.giftee.id).toBe("p_dev");
  });

  it("lets only the host trigger someone else's dropout and protects the host", async () => {
    const runtime = await makeRuntime();
    await launchDemo(runtime);
    const priya = await demoToken(runtime, "p_priya");
    const omar = await demoToken(runtime, "p_omar");

    const notHost = await call(runtime, "POST", "/api/rooms/WINTER26/dropout", {
      token: omar,
      body: { participantId: "p_ananya" },
    });
    expect(notHost.status).toBe(403);
    expect(notHost.json.error.code).toBe("host_only");

    const hostDrop = await call(runtime, "POST", "/api/rooms/WINTER26/dropout", {
      token: priya,
      body: {},
    });
    expect(hostDrop.status).toBe(409);
    expect(hostDrop.json.error.code).toBe("host_cannot_drop");
  });
});

/* -------------------------------------------------------------------------- */
/*  5. Replacement splice                                                      */
/* -------------------------------------------------------------------------- */

describe("Late replacement splice", () => {
  it("turns Priya → Dev → Neha into Priya → Riya → Neha without touching others", async () => {
    const runtime = await makeRuntime();
    await launchDemo(runtime);
    const tokens = await allWinterTokens(runtime);
    for (const token of Object.values(tokens)) {
      await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", { token });
    }
    await call(runtime, "POST", "/api/rooms/WINTER26/dropout", { token: tokens.p_dev!, body: {} });

    const notHost = await call(runtime, "POST", "/api/rooms/WINTER26/replacement", {
      token: tokens.p_omar!,
      body: { droppedParticipantId: "p_dev", name: "Riya", city: "Kolkata" },
    });
    expect(notHost.status).toBe(403);

    const added = await call(runtime, "POST", "/api/rooms/WINTER26/replacement", {
      token: tokens.p_priya!,
      body: { droppedParticipantId: "p_dev", name: "Riya", city: "Kolkata" },
    });
    expect(added.status).toBe(201);
    expect(added.json).toMatchObject({
      mode: "splice",
      activeCount: 6,
      matchedCount: 6,
      replacement: {
        name: "Riya",
        city: "Kolkata",
        status: "replacement",
        isHost: false,
        hasWishlist: false,
        hasShippingAddress: false,
      },
    });
    const replacementId = added.json.replacement.id as string;

    const priyaMatch = await call(runtime, "GET", "/api/rooms/WINTER26/match", {
      token: tokens.p_priya!,
    });
    expect(priyaMatch.json.giftee.id).toBe(replacementId);
    expect(priyaMatch.json.giftee.name).toBe("Riya");
    expect(priyaMatch.json.revealed).toBe(true);

    // The replacement starts unrevealed and then sees Neha (never Dev's assignment).
    const riyaToken = await demoToken(runtime, replacementId);
    const riyaHidden = await call(runtime, "GET", "/api/rooms/WINTER26/match", { token: riyaToken });
    expect(riyaHidden.json).toMatchObject({ hasMatch: true, revealed: false, giftee: null });
    const riyaReveal = await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", {
      token: riyaToken,
    });
    expect(riyaReveal.json.match.giftee.id).toBe("p_neha");
    expect(riyaReveal.json.match.giftee.city).toBe("Mumbai");
    expect(riyaReveal.json.match.giftee.shipping.line1).toBe("7 Bandra West, Turner Road");

    // Everyone else's match is unchanged.
    for (const [santaId, expected] of [
      ["p_neha", "p_omar"],
      ["p_omar", "p_ananya"],
      ["p_ananya", "p_rohan"],
      ["p_rohan", "p_priya"],
    ] as const) {
      const match = await call(runtime, "GET", "/api/rooms/WINTER26/match", {
        token: tokens[santaId]!,
      });
      expect(match.json.giftee.id).toBe(expected);
    }

    // Welcome email for the replacement; reassignment email for Priya only.
    const riyaNotifications = await call(runtime, "GET", "/api/rooms/WINTER26/notifications", {
      token: riyaToken,
    });
    expect(riyaNotifications.json.notifications.map((n: any) => n.template)).toContain(
      "replacement.welcome",
    );
    for (const id of ["p_neha", "p_omar", "p_ananya", "p_rohan"]) {
      const notifications = await call(runtime, "GET", "/api/rooms/WINTER26/notifications", {
        token: tokens[id]!,
      });
      expect(
        notifications.json.notifications.filter(
          (n: any) => n.template === "dropout.reassigned" || n.template === "replacement.welcome",
        ),
      ).toHaveLength(0);
    }
    const priyaNotifications = await call(runtime, "GET", "/api/rooms/WINTER26/notifications", {
      token: tokens.p_priya!,
    });
    expect(
      priyaNotifications.json.notifications.filter(
        (n: any) => n.template === "dropout.reassigned",
      ),
    ).toHaveLength(2);

    // Cannot replace the same dropout twice.
    const again = await call(runtime, "POST", "/api/rooms/WINTER26/replacement", {
      token: tokens.p_priya!,
      body: { droppedParticipantId: "p_dev", name: "Mira", city: "Goa" },
    });
    expect(again.status).toBe(409);
    expect(again.json.error.code).toBe("already_replaced");

    // The replacement can chat with Neha anonymously.
    const riyaThreads = await call(runtime, "GET", "/api/rooms/WINTER26/chat/threads", {
      token: riyaToken,
    });
    expect(riyaThreads.json.threads).toHaveLength(2);
    const riyaGifteeThread = riyaThreads.json.threads.find((t: any) => t.role === "giftee");
    expect(riyaGifteeThread.counterpart.label).toBe("Your Secret Santa");
    expect(riyaGifteeThread.counterpart.city).toBeUndefined();
    expect(riyaThreads.json.threads.find((t: any) => t.role === "santa").counterpart.label).toBe(
      "Neha",
    );
  });
});

/* -------------------------------------------------------------------------- */
/*  6. Wishlist budget + AI Gift Concierge                                     */
/* -------------------------------------------------------------------------- */

describe("Wishlist budget cap and AI Gift Concierge", () => {
  it("rejects wishlist items over the room cap and keeps edits private", async () => {
    const runtime = await makeRuntime();
    await launchDemo(runtime);
    const tokens = await allWinterTokens(runtime);

    const over = await call(runtime, "PUT", "/api/rooms/WINTER26/wishlist", {
      token: tokens.p_dev!,
      body: {
        items: [{ title: "Luxury espresso machine", price: 1001, tags: ["coffee"] }],
        dislikes: "No noisy gadgets",
        allergies: "Peanut allergy",
        sizes: "Unisex M",
        interests: ["coding"],
      },
    });
    expect(over.status).toBe(422);
    expect(over.json.error.code).toBe("item_over_budget");
    expect(over.json.error.details).toMatchObject({ budgetCap: 1000, currency: "INR" });

    // The rejected edit did not change anything.
    const unchanged = await call(runtime, "GET", "/api/rooms/WINTER26/wishlist", { token: tokens.p_dev! });
    expect(unchanged.json.items).toHaveLength(2);

    const ok = await call(runtime, "PUT", "/api/rooms/WINTER26/wishlist", {
      token: tokens.p_dev!,
      body: {
        items: [
          { title: "Mystery box subscription", price: 950, tags: ["mystery", "fun"] },
          { title: "Mechanical pencil", price: 250, tags: ["desk"] },
        ],
        dislikes: "No noisy gadgets",
        allergies: "Peanut allergy",
        sizes: "Unisex M",
        interests: ["coding", "mystery"],
      },
    });
    expect(ok.status).toBe(200);
    expect(ok.json.items.map((i: any) => i.title)).toEqual([
      "Mystery box subscription",
      "Mechanical pencil",
    ]);
    expect(ok.json.items.map((i: any) => i.rank)).toEqual([0, 1]);

    // Hidden from summaries and from every Santa except Dev's own Santa (Priya).
    const summary = await call(runtime, "GET", "/api/rooms/WINTER26", { token: tokens.p_priya! });
    expect(summary.text).not.toContain("Mystery box subscription");
    const omarMatch = await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", {
      token: tokens.p_omar!,
    });
    expect(omarMatch.text).not.toContain("Mystery box subscription");
    const priyaMatch = await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", {
      token: tokens.p_priya!,
    });
    expect(priyaMatch.json.match.giftee.wishlist.map((i: any) => i.title)).toContain(
      "Mystery box subscription",
    );
  });

  it("returns 4 budget-safe offline gift ideas tailored to the giftee", async () => {
    const runtime = await makeRuntime();
    await launchDemo(runtime);
    const tokens = await allWinterTokens(runtime);

    const early = await call(runtime, "POST", "/api/rooms/WINTER26/ai/gift-ideas", {
      token: tokens.p_priya!,
    });
    expect(early.status).toBe(409);
    expect(early.json.error.code).toBe("not_revealed");

    await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", { token: tokens.p_priya! });
    const ideas = await call(runtime, "POST", "/api/rooms/WINTER26/ai/gift-ideas", {
      token: tokens.p_priya!,
    });
    expect(ideas.status).toBe(200);
    expect(ideas.json.source).toBe("offline");
    expect(ideas.json.budgetCap).toBe(1000);
    expect(ideas.json.currency).toBe("INR");
    expect(ideas.json.ideas).toHaveLength(4);
    for (const idea of ideas.json.ideas) {
      expect(idea.estimatedPrice).toBeGreaterThan(0);
      expect(idea.estimatedPrice).toBeLessThanOrEqual(1000);
      expect(idea.source).toBe("offline");
      expect(typeof idea.title).toBe("string");
      expect(idea.title.length).toBeGreaterThan(2);
    }
    // Dev has a peanut allergy and dislikes noisy gadgets.
    expect(JSON.stringify(ideas.json.ideas).toLowerCase()).not.toContain("peanut");
    expect(JSON.stringify(ideas.json.ideas).toLowerCase()).not.toContain("noisy");

    // Dev is now revealed too and asks for Neha (wishlist-driven).
    await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", { token: tokens.p_dev! });
    const devIdeas = await call(runtime, "POST", "/api/rooms/WINTER26/ai/gift-ideas", {
      token: tokens.p_dev!,
    });
    expect(devIdeas.status).toBe(200);
    const titles = devIdeas.json.ideas.map((i: any) => i.title);
    expect(titles).toContain("Knit beanie");
    expect(titles).toContain("Mystery paperback");
    for (const idea of devIdeas.json.ideas) {
      expect(idea.estimatedPrice).toBeLessThanOrEqual(1000);
    }

    // Rohan is gifting Priya, who dislikes scented candles.
    await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", { token: tokens.p_rohan! });
    const rohanIdeas = await call(runtime, "POST", "/api/rooms/WINTER26/ai/gift-ideas", {
      token: tokens.p_rohan!,
    });
    expect(JSON.stringify(rohanIdeas.json.ideas).toLowerCase()).not.toMatch(/candle|scented/);

    // Ananya is gifting Rohan, who dislikes mugs.
    await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", { token: tokens.p_ananya! });
    const ananyaIdeas = await call(runtime, "POST", "/api/rooms/WINTER26/ai/gift-ideas", {
      token: tokens.p_ananya!,
    });
    expect(JSON.stringify(ananyaIdeas.json.ideas).toLowerCase()).not.toMatch(/\bmug\b/);

    // Omar is gifting Ananya, who is vegan-only.
    await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", { token: tokens.p_omar! });
    const omarIdeas = await call(runtime, "POST", "/api/rooms/WINTER26/ai/gift-ideas", {
      token: tokens.p_omar!,
    });
    const ananyaWish = ["Sketchbook", "Fine-liner pens"];
    for (const idea of omarIdeas.json.ideas) {
      expect(idea.estimatedPrice).toBeLessThanOrEqual(1000);
      if (idea.tags.includes("wishlist")) {
        expect(ananyaWish).toContain(idea.title);
      } else {
        expect(idea.tags).toContain("vegan");
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/*  7. Reminders + notification isolation                                      */
/* -------------------------------------------------------------------------- */

describe("Reminder emails and outbox isolation", () => {
  it("queues one reminder per participant per day, for the host only", async () => {
    const runtime = await makeRuntime();
    await launchDemo(runtime);
    const host = await demoToken(runtime, "p_priya");
    const dev = await demoToken(runtime, "p_dev");

    const notHost = await call(runtime, "POST", "/api/rooms/WINTER26/reminders", { token: dev });
    expect(notHost.status).toBe(403);

    const first = await call(runtime, "POST", "/api/rooms/WINTER26/reminders", { token: host });
    expect(first.status).toBe(200);
    expect(first.json).toEqual({ sent: 6, skipped: 0 });

    const second = await call(runtime, "POST", "/api/rooms/WINTER26/reminders", { token: host });
    expect(second.json).toEqual({ sent: 0, skipped: 6 });

    const own = await call(runtime, "GET", "/api/rooms/WINTER26/notifications", { token: host });
    expect(own.json.notifications.every((n: any) => n.participantId === "p_priya")).toBe(true);
    const reminder = own.json.notifications.find((n: any) => n.template === "reminder.shipping");
    expect(reminder.subject).toContain("shipping deadline");
    expect(reminder.to).toBe("priya@winter26.demo");
    expect(reminder.body).toContain("Priya");
    expect(reminder.body).not.toContain("Dev");

    const other = await call(runtime, "GET", "/api/rooms/WINTER26/notifications", { token: dev });
    expect(other.json.notifications).toHaveLength(2);
    expect(other.json.notifications.every((n: any) => n.participantId === "p_dev")).toBe(true);

    const noSecret = await call(runtime, "POST", "/api/internal/reminders");
    expect(noSecret.status).toBe(403);
    const internal = await call(runtime, "POST", "/api/internal/reminders", {
      headers: { "x-internal-secret": runtime.config.internalSecret },
    });
    expect(internal.status).toBe(200);
    expect(internal.json).toEqual({ sent: 0, skipped: 6 });
  });
});

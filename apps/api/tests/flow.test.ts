import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createRuntime, type AppRuntime } from "../src/runtime";

const tempDirs: string[] = [];
const runtimes: AppRuntime[] = [];

async function makeRuntime(): Promise<AppRuntime> {
  const dir = await mkdtemp(path.join(tmpdir(), "secret-santa-flow-"));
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
    await rm(tempDirs.pop()!, { recursive: true, force: true }).catch(() => undefined);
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

async function createRoom(runtime: AppRuntime, overrides: Record<string, unknown> = {}) {
  const response = await call(runtime, "POST", "/api/rooms", {
    body: {
      name: "Test Crew",
      hostName: "Asha",
      city: "Chennai",
      currency: "INR",
      budgetCap: 1000,
      shippingDeadline: "2026-12-25T18:00:00+05:30",
      ...overrides,
    },
  });
  return response;
}

async function join(runtime: AppRuntime, code: string, name: string, city: string) {
  const response = await call(runtime, "POST", `/api/rooms/${code}/join`, {
    body: { name, city },
  });
  return response;
}

describe("room lifecycle, exclusions, and feasibility diagnostics", () => {
  it("walks create → join → rules → infeasible diagnostics → draw", async () => {
    const runtime = await makeRuntime();
    const created = await createRoom(runtime, { name: "Feasibility Lab", budgetCap: 1500 });
    expect(created.status).toBe(201);
    const code = created.json.roomCode as string;
    const hostToken = created.json.token as string;
    const hostId = created.json.participant.id as string;
    expect(code).toMatch(/^[A-Z0-9]{4,10}$/);
    expect(created.json.summary.viewer.isHost).toBe(true);
    expect(created.json.summary.draw.status).toBe("not-run");

    // One participant cannot draw.
    const solo = await call(runtime, "POST", `/api/rooms/${code}/draw`, {
      token: hostToken,
      body: {},
    });
    expect(solo.status).toBe(409);
    expect(solo.json.error.code).toBe("draw_infeasible");
    expect(solo.json.error.details.issues.some((i: any) => i.code === "too-few-participants")).toBe(
      true,
    );

    const joinNames = ["Ben", "Cara", "Diya", "Esha"];
    const tokens: Record<string, string> = { Asha: hostToken };
    const ids: Record<string, string> = { Asha: hostId };
    for (const name of joinNames) {
      const joined = await join(runtime, code, name, "Mumbai");
      expect(joined.status).toBe(201);
      tokens[name] = joined.json.token;
      ids[name] = joined.json.participant.id;
    }

    const duplicate = await join(runtime, code, "ben", "Pune");
    expect(duplicate.status).toBe(409);
    expect(duplicate.json.error.code).toBe("name_taken");

    // Only the host may manage rules.
    const notHost = await call(runtime, "POST", `/api/rooms/${code}/exclusions`, {
      token: tokens.Ben!,
      body: { aId: ids.Asha, bId: ids.Ben, type: "mutual" },
    });
    expect(notHost.status).toBe(403);
    expect(notHost.json.error.code).toBe("host_only");
    expect(
      (await call(runtime, "GET", `/api/rooms/${code}/feasibility`, { token: tokens.Ben! })).status,
    ).toBe(403);

    const ruleIds: Record<string, string> = {};
    for (const other of joinNames) {
      const added = await call(runtime, "POST", `/api/rooms/${code}/exclusions`, {
        token: hostToken,
        body: { aId: ids.Asha, bId: ids[other], type: "mutual" },
      });
      expect(added.status).toBe(201);
      ruleIds[other] = added.json.exclusion.id;
      expect(added.json.exclusion.aName).toBe("Asha");
      expect(added.json.exclusion.bName).toBe(other);
    }

    // Asha is now excluded from everyone → she has nobody to gift.
    const blocked = await call(runtime, "GET", `/api/rooms/${code}/feasibility`, {
      token: hostToken,
    });
    expect(blocked.status).toBe(200);
    expect(blocked.json.feasible).toBe(false);
    expect(blocked.json.issues.some((i: any) => i.code === "no-outgoing-edge")).toBe(true);
    expect(blocked.json.issues.find((i: any) => i.code === "no-outgoing-edge").message).toContain(
      "Asha",
    );

    const duplicateRule = await call(runtime, "POST", `/api/rooms/${code}/exclusions`, {
      token: hostToken,
      body: { aId: ids.Ben, bId: ids.Asha, type: "mutual" },
    });
    expect(duplicateRule.status).toBe(409);
    expect(duplicateRule.json.error.code).toBe("duplicate_exclusion");

    const deniedDraw = await call(runtime, "POST", `/api/rooms/${code}/draw`, {
      token: hostToken,
      body: {},
    });
    expect(deniedDraw.status).toBe(409);
    expect(deniedDraw.json.error.code).toBe("draw_infeasible");
    expect(deniedDraw.json.error.details.feasible).toBe(false);

    // Removing one rule still forces Asha ↔ Esha to be a 2-cycle, which cannot
    // live inside a single 5-person cycle — the solver must say so, not guess.
    const removeOne = await call(
      runtime,
      "DELETE",
      `/api/rooms/${code}/exclusions/${ruleIds.Esha}`,
      { token: hostToken },
    );
    expect(removeOne.status).toBe(200);
    expect(removeOne.json.exclusionCount).toBe(3);
    expect(removeOne.json.feasibility.feasible).toBe(false);

    const removeTwo = await call(
      runtime,
      "DELETE",
      `/api/rooms/${code}/exclusions/${ruleIds.Diya}`,
      { token: hostToken },
    );
    expect(removeTwo.status).toBe(200);
    expect(removeTwo.json.exclusionCount).toBe(2);
    expect(removeTwo.json.feasibility.feasible).toBe(true);

    // Non-host summary hides the rules themselves.
    const guestSummary = await call(runtime, "GET", `/api/rooms/${code}`, {
      token: tokens.Ben!,
    });
    expect(guestSummary.json.exclusionCount).toBe(2);
    expect(guestSummary.json.exclusions).toEqual([]);

    const drawn = await call(runtime, "POST", `/api/rooms/${code}/draw`, {
      token: hostToken,
      body: {},
    });
    expect(drawn.status).toBe(200);
    expect(drawn.json.edgeCount).toBe(5);
    expect(drawn.json.draw.status).toBe("complete");
    expect(drawn.text).not.toContain("pairs");

    const revealed = await call(runtime, "POST", `/api/rooms/${code}/match/reveal`, {
      token: hostToken,
    });
    const giftee = revealed.json.match.giftee;
    expect(giftee).not.toBeNull();
    expect(giftee.id).not.toBe(hostId);
    // Asha excluded Ben and Cara; Diya and Esha are the only valid giftees for her.
    expect([ids.Ben, ids.Cara]).not.toContain(giftee.id);
    expect([ids.Diya, ids.Esha]).toContain(giftee.id);
    // Nobody has filled a shipping address yet, so the vault has nothing to hand over.
    expect(giftee.shipping).toBeNull();
    expect(giftee.wishlist).toEqual([]);

    // Rules and membership freeze after the draw.
    const lockedAdd = await call(runtime, "POST", `/api/rooms/${code}/exclusions`, {
      token: hostToken,
      body: { aId: ids.Ben, bId: ids.Cara, type: "mutual" },
    });
    expect(lockedAdd.status).toBe(409);
    expect(lockedAdd.json.error.code).toBe("exclusions_locked");
    const lateJoin = await join(runtime, code, "Farhan", "Delhi");
    expect(lateJoin.status).toBe(409);
    expect(lateJoin.json.error.code).toBe("room_closed");

    // The host can redraw intentionally.
    const redraw = await call(runtime, "POST", `/api/rooms/${code}/draw`, {
      token: hostToken,
      body: {},
    });
    expect(redraw.status).toBe(200);

    // Budget cap comes from the room (₹1,500 here).
    const wishlist = await call(runtime, "PUT", `/api/rooms/${code}/wishlist`, {
      token: tokens.Ben!,
      body: {
        items: [{ title: "Noise-cancelling headphones", price: 1501, tags: ["tech"] }],
        dislikes: "",
        allergies: "",
        sizes: "",
        interests: [],
      },
    });
    expect(wishlist.status).toBe(422);
    expect(wishlist.json.error.details.budgetCap).toBe(1500);
    const wishlistOk = await call(runtime, "PUT", `/api/rooms/${code}/wishlist`, {
      token: tokens.Ben!,
      body: {
        items: [{ title: "Noise-cancelling headphones", price: 1500, tags: ["tech"] }],
        dislikes: "",
        allergies: "",
        sizes: "",
        interests: [],
      },
    });
    expect(wishlistOk.status).toBe(200);
  });
});

describe("conflict-aware dropout repair through the API", () => {
  it("repairs a forbidden direct splice, preserving the maximum number of matches and notifying only changed Santas", async () => {
    const runtime = await makeRuntime();
    const created = await createRoom(runtime, { name: "Repair Room", hostName: "Asha" });
    const code = created.json.roomCode as string;
    const tokens: Record<string, string> = { Asha: created.json.token };
    const ids: Record<string, string> = { Asha: created.json.participant.id };

    for (const name of ["Ben", "Cara", "Diya", "Esha", "Farhan"]) {
      const joined = await join(runtime, code, name, "Pune");
      expect(joined.status).toBe(201);
      tokens[name] = joined.json.token;
      ids[name] = joined.json.participant.id;
    }

    // Ben cannot give to Diya. The declared draw Asha→Ben→Cara→Diya→Esha→Farhan→Asha
    // never uses that edge, so the original draw is valid.
    const rule = await call(runtime, "POST", `/api/rooms/${code}/exclusions`, {
      token: tokens.Asha!,
      body: { aId: ids.Ben, bId: ids.Diya, type: "one-way" },
    });
    expect(rule.status).toBe(201);
    expect(rule.json.feasibility.feasible).toBe(true);

    const drawn = await call(runtime, "POST", `/api/rooms/${code}/draw`, {
      token: tokens.Asha!,
      body: {},
    });
    expect(drawn.status).toBe(200);

    for (const token of Object.values(tokens)) {
      expect(
        (await call(runtime, "POST", `/api/rooms/${code}/match/reveal`, { token })).status,
      ).toBe(200);
    }

    const before: Record<string, string> = {};
    for (const name of Object.keys(tokens)) {
      const match = await call(runtime, "GET", `/api/rooms/${code}/match`, { token: tokens[name] });
      before[ids[name]!] = match.json.giftee.id;
    }
    expect(Object.values(before)).toHaveLength(6);
    expect(new Set(Object.values(before)).size).toBe(6);

    // Cara drops out: Ben → Cara → Diya would need the forbidden Ben → Diya edge.
    const dropped = await call(runtime, "POST", `/api/rooms/${code}/dropout`, {
      token: tokens.Cara!,
      body: { reason: "Exams" },
    });
    expect(dropped.status).toBe(200);
    expect(dropped.json.mode).toBe("repair");
    expect(dropped.json.activeCount).toBe(5);
    expect(dropped.json.matchedCount).toBe(5);
    expect(dropped.json.yourMatchUpdated).toBe(false);
    expect(dropped.json).not.toHaveProperty("changedSantaIds");
    expect(dropped.text).not.toContain("p_santa");

    const after: Record<string, string> = {};
    for (const name of ["Asha", "Ben", "Diya", "Esha", "Farhan"]) {
      const match = await call(runtime, "GET", `/api/rooms/${code}/match`, {
        token: tokens[name]!,
      });
      expect(match.status).toBe(200);
      expect(match.json.revealed).toBe(true);
      after[ids[name]!] = match.json.giftee.id;
    }

    // Valid single cycle on the remaining 5, with the exclusion respected.
    expect(new Set(Object.values(after)).size).toBe(5);
    expect(after[ids.Ben!]).not.toBe(ids.Diya);
    for (const [santaId, gifteeId] of Object.entries(after)) {
      expect(santaId).not.toBe(gifteeId);
      expect(gifteeId).not.toBe(ids.Cara);
    }
    // The repaired cycle visits everyone exactly once.
    let cursor = ids.Asha!;
    const visited: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      visited.push(cursor);
      cursor = after[cursor]!;
    }
    expect(new Set(visited).size).toBe(5);
    expect(cursor).toBe(ids.Asha);

    // Some assignments survived, some changed — and notifications follow exactly.
    const changed = Object.keys(after).filter((santaId) => after[santaId] !== before[santaId]);
    expect(changed.length).toBeGreaterThan(0);
    expect(changed.length).toBeLessThan(5);
    expect(changed).not.toContain(ids.Cara);

    for (const name of ["Asha", "Ben", "Diya", "Esha", "Farhan"]) {
      const notifications = await call(runtime, "GET", `/api/rooms/${code}/notifications`, {
        token: tokens[name]!,
      });
      const reassigned = notifications.json.notifications.filter(
        (n: any) => n.template === "dropout.reassigned",
      );
      expect(reassigned).toHaveLength(changed.includes(ids[name]!) ? 1 : 0);
    }

    const summary = await call(runtime, "GET", `/api/rooms/${code}`, { token: tokens.Asha! });
    expect(summary.json.progress.activeCount).toBe(5);
    expect(summary.json.progress.matchedCount).toBe(5);
    expect(summary.json).not.toHaveProperty("edges");
    expect(summary.text).not.toContain("pairs");
    expect(summary.text).not.toContain("dropout.reassigned");

    const gone = await call(runtime, "GET", `/api/rooms/${code}`, { token: tokens.Cara! });
    expect(gone.status).toBe(403);
    expect(gone.json.error.code).toBe("left_room");
  });
});

describe("demo seed, reset, and launch", () => {
  it("boots with WINTER26 seeded in the lobby, resets cleanly, and launches a fully drawn demo", async () => {
    const runtime = await makeRuntime();
    const health = await call(runtime, "GET", "/api/health");
    expect(health.status).toBe(200);
    expect(health.json).toMatchObject({ ok: true, storage: "local", ai: "offline" });

    const personas = await call(runtime, "GET", "/api/demo/personas?roomCode=WINTER26");
    expect(personas.status).toBe(200);
    expect(personas.json.participants).toHaveLength(6);
    expect(personas.json.participants.map((p: any) => p.city)).toEqual([
      "Bengaluru",
      "Delhi",
      "Mumbai",
      "Pune",
      "Hyderabad",
      "Jaipur",
    ]);

    const loggedIn = await call(runtime, "POST", "/api/auth/demo", {
      body: { roomCode: "WINTER26", participantId: "p_priya" },
    });
    expect(loggedIn.status).toBe(200);
    const lobby = await call(runtime, "GET", "/api/rooms/WINTER26", { token: loggedIn.json.token });
    expect(lobby.json.draw.status).toBe("not-run");
    expect(lobby.json.progress.matchedCount).toBe(0);
    expect(lobby.json.exclusions).toHaveLength(2);
    expect(lobby.json.viewer.isHost).toBe(true);

    const hostDraw = await call(runtime, "POST", "/api/rooms/WINTER26/draw", {
      token: loggedIn.json.token,
      body: {},
    });
    expect(hostDraw.status).toBe(200);
    expect(hostDraw.json.edgeCount).toBe(6);

    const reset = await call(runtime, "POST", "/api/demo/reset");
    expect(reset.status).toBe(200);
    expect(reset.json.summary.draw.status).toBe("not-run");
    expect(reset.json.summary.progress.matchedCount).toBe(0);
    const afterReset = await call(runtime, "GET", "/api/rooms/WINTER26", {
      token: reset.json.token,
    });
    expect(afterReset.json.draw.status).toBe("not-run");

    const launched = await call(runtime, "POST", "/api/demo/launch");
    expect(launched.status).toBe(200);
    expect(launched.json.summary.draw.status).toBe("complete");
    expect(launched.json.summary.progress.matchedCount).toBe(6);
    expect(launched.json.personas).toHaveLength(6);

    const hostToken = launched.json.token as string;
    const devToken = (
      await call(runtime, "POST", "/api/auth/demo", {
        body: { roomCode: "WINTER26", participantId: "p_dev" },
      })
    ).json.token as string;

    // Priya reveals Dev; Dev reveals Neha; the seeded chat exists for Dev ↔ Neha.
    const priyaMatch = await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", {
      token: hostToken,
    });
    expect(priyaMatch.json.match.giftee.name).toBe("Dev");
    const devReveal = await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", {
      token: devToken,
    });
    expect(devReveal.json.match.giftee.name).toBe("Neha");
    const devThreads = await call(runtime, "GET", "/api/rooms/WINTER26/chat/threads", {
      token: devToken,
    });
    const devSantaThread = devThreads.json.threads.find((t: any) => t.role === "santa");
    expect(devSantaThread.lastMessage.preview).toBe(
      "Perfect — locked-room it is. Stay cozy, Mumbai ❄️",
    );
    const devMessages = await call(
      runtime,
      "GET",
      `/api/rooms/WINTER26/chat/threads/${devSantaThread.id}/messages`,
      { token: devToken },
    );
    expect(devMessages.json.messages).toHaveLength(3);
    expect(devMessages.json.messages[0].body).toContain("Agatha Christie");
    expect(devMessages.json.messages[0].label).toBe("You (Secret Santa)");

    // Gifts seeded in motion are visible only through aggregate progress + the giftee's own incoming status.
    const summary = await call(runtime, "GET", "/api/rooms/WINTER26", { token: hostToken });
    expect(summary.json.progress.giftsInMotion).toBe(2);
    expect(summary.json.progress.revealedCount).toBe(2);
  });
});

describe("Gift Elf concierge", () => {
  it("keeps every idea under the cap and returns fresh picks when earlier titles are excluded", async () => {
    const runtime = await makeRuntime();
    const launched = await call(runtime, "POST", "/api/demo/launch");
    const token = launched.json.token as string;

    const unrevealed = await call(runtime, "POST", "/api/rooms/WINTER26/ai/gift-ideas", { token });
    expect(unrevealed.status).toBe(409);
    expect(unrevealed.json.error.code).toBe("not_revealed");

    const revealed = await call(runtime, "POST", "/api/rooms/WINTER26/match/reveal", { token });
    expect(revealed.status).toBe(200);

    const first = await call(runtime, "POST", "/api/rooms/WINTER26/ai/gift-ideas", { token });
    expect(first.status).toBe(200);
    expect(first.json.source).toBe("offline");
    expect(first.json.ideas).toHaveLength(4);
    for (const idea of first.json.ideas) {
      expect(idea.estimatedPrice).toBeGreaterThan(0);
      expect(idea.estimatedPrice).toBeLessThanOrEqual(1000);
    }

    const firstTitles = first.json.ideas.map((idea: any) => idea.title as string);
    const more = await call(runtime, "POST", "/api/rooms/WINTER26/ai/gift-ideas", {
      token,
      body: { excludeTitles: firstTitles },
    });
    expect(more.status).toBe(200);
    expect(more.json.ideas).toHaveLength(4);
    for (const idea of more.json.ideas) {
      expect(firstTitles).not.toContain(idea.title);
      expect(idea.estimatedPrice).toBeLessThanOrEqual(1000);
    }

    const badBody = await call(runtime, "POST", "/api/rooms/WINTER26/ai/gift-ideas", {
      token,
      body: { excludeTitles: "not-an-array" },
    });
    expect(badBody.status).toBe(400);
  });
});

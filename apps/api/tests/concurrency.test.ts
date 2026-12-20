import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildDemoRoom } from "@secret-santa/core";
import { DynamoStore } from "../src/storage/dynamoStore";
import { LocalStore } from "../src/storage/localStore";
import { ConflictError } from "../src/storage/types";

describe("LocalStore optimistic concurrency", () => {
  it("rejects a stale save and accepts it after reloading", async () => {
    const store = new LocalStore(path.join(mkdtempSync(path.join(tmpdir(), "santa-")), "data.json"));
    await store.saveRoom(buildDemoRoom());

    const first = (await store.getRoom("WINTER26"))!;
    const second = (await store.getRoom("WINTER26"))!;

    first.name = "Saved first";
    await store.saveRoom(first);

    second.name = "Saved second from a stale copy";
    await expect(store.saveRoom(second)).rejects.toBeInstanceOf(ConflictError);

    const fresh = (await store.getRoom("WINTER26"))!;
    expect(fresh.name).toBe("Saved first");
    fresh.name = "Retry on fresh copy";
    await store.saveRoom(fresh);
    // The same object may be saved repeatedly (revision follows the save).
    fresh.name = "Saved again";
    await store.saveRoom(fresh);
    expect((await store.getRoom("WINTER26"))!.name).toBe("Saved again");
  });

  it("writes rooms that were never loaded (seed/reset) unconditionally", async () => {
    const store = new LocalStore(path.join(mkdtempSync(path.join(tmpdir(), "santa-")), "data.json"));
    await store.saveRoom(buildDemoRoom());
    await expect(store.saveRoom(buildDemoRoom())).resolves.toBeUndefined();
  });
});

/** Minimal fake DynamoDB that honours the two ConditionExpressions the adapter emits. */
describe("DynamoStore conditional writes (fake DynamoDB endpoint)", () => {
  let server: Server;
  let endpoint = "";
  let item: Record<string, { S?: string }> | null = null;
  const puts: any[] = [];

  beforeAll(async () => {
    server = createServer((req, res) => {
      let raw = "";
      req.on("data", (chunk) => (raw += chunk));
      req.on("end", () => {
        const target = String(req.headers["x-amz-target"] ?? "").split(".")[1];
        const body = raw ? JSON.parse(raw) : {};
        res.setHeader("content-type", "application/x-amz-json-1.0");
        if (target === "GetItem") {
          res.end(JSON.stringify(item ? { Item: item } : {}));
          return;
        }
        if (target === "PutItem") {
          puts.push(body);
          const cond: string | undefined = body.ConditionExpression;
          const storedRev = item?.rev?.S;
          let ok = true;
          if (cond === "#rev = :expected") ok = storedRev === body.ExpressionAttributeValues[":expected"].S;
          if (cond === "attribute_exists(PK) AND attribute_not_exists(#rev)") ok = Boolean(item) && storedRev === undefined;
          if (!ok) {
            res.statusCode = 400;
            res.end(JSON.stringify({ __type: "com.amazonaws.dynamodb.v20120810#ConditionalCheckFailedException", message: "The conditional request failed" }));
            return;
          }
          item = body.Item;
          res.end("{}");
          return;
        }
        res.end("{}");
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  });
  afterAll(() => server.close());

  const makeStore = () =>
    new DynamoStore({
      tableName: "t",
      region: "ap-south-1",
      endpoint,
      credentials: { accessKeyId: "AKIATEST", secretAccessKey: "secret" },
    });

  it("sends a revision condition and maps a failed condition to ConflictError", async () => {
    const store = makeStore();
    await store.saveRoom(buildDemoRoom()); // never loaded -> unconditional
    expect(puts.at(-1).ConditionExpression).toBeUndefined();

    const a = (await store.getRoom("WINTER26"))!;
    const b = (await store.getRoom("WINTER26"))!;
    a.name = "A wins";
    await store.saveRoom(a);
    expect(puts.at(-1).ConditionExpression).toBe("#rev = :expected");

    b.name = "B is stale";
    await expect(store.saveRoom(b)).rejects.toBeInstanceOf(ConflictError);
    expect(JSON.parse(item!.data!.S!).name).toBe("A wins");
  });

  it("treats items written before revisions existed as revision-less", async () => {
    const store = makeStore();
    const legacy = buildDemoRoom();
    item = { PK: { S: "ROOM#WINTER26" }, SK: { S: "META" }, data: { S: JSON.stringify(legacy) } };
    const loaded = (await store.getRoom("WINTER26"))!;
    loaded.name = "Upgraded legacy item";
    await store.saveRoom(loaded);
    expect(puts.at(-1).ConditionExpression).toBe("attribute_exists(PK) AND attribute_not_exists(#rev)");
    expect(JSON.parse(item!.data!.S!).name).toBe("Upgraded legacy item");
    expect(item!.rev?.S).toBeTruthy();
  });
});

describe("RoomService retries on concurrent writers", () => {
  it("keeps every write when two service instances mutate the same room", async () => {
    const { createRuntime } = await import("../src/runtime");
    const { RoomService } = await import("../src/roomService");
    const dir = mkdtempSync(path.join(tmpdir(), "santa-svc-"));
    const runtime = await createRuntime({
      storage: "local",
      dataFile: path.join(dir, "store.json"),
      authSecret: "unit-test-secret-key",
      nodeEnv: "test",
      bedrockEnabled: false,
      sesEnabled: false,
    });
    // A second "Lambda container": same store, separate in-process lock.
    const other = new RoomService({
      store: runtime.store,
      notifier: runtime.notifier,
      concierge: runtime.concierge,
      aiMode: "offline",
    });

    const append = (service: any, id: string) =>
      service.mutateRoom("WINTER26", async (room: any) => {
        await new Promise((resolve) => setTimeout(resolve, 5)); // widen the race window
        room.notifications.push({
          id,
          participantId: "p_priya",
          channel: "in-app",
          to: "x",
          subject: id,
          body: id,
          template: "test",
          status: "captured",
          provider: "outbox",
          createdAt: new Date().toISOString(),
        });
      });

    const ids = ["a1", "a2", "a3", "b1", "b2", "b3"];
    await Promise.all([
      append(runtime.service, "a1"),
      append(other, "b1"),
      append(runtime.service, "a2"),
      append(other, "b2"),
      append(runtime.service, "a3"),
      append(other, "b3"),
    ]);

    const room = (await runtime.store.getRoom("WINTER26"))!;
    const saved = room.notifications.map((n) => n.id);
    for (const id of ids) expect(saved).toContain(id);
  });
});

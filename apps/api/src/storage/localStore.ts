import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { Room } from "@secret-santa/core";
import { ConflictError, type StorageProvider } from "./types";

interface StoreFile {
  schemaVersion: number;
  rooms: Record<string, Room>;
}

/**
 * File-backed provider used for 100% local demos. Writes are serialized and
 * atomic (tmp file + rename) so a crash mid-demo cannot corrupt the room.
 */
export class LocalStore implements StorageProvider {
  readonly kind = "local" as const;
  private rooms = new Map<string, Room>();
  private loaded = false;
  private writeChain: Promise<void> = Promise.resolve();
  /** Current revision per room code ("" = never saved through this process). */
  private revs = new Map<string, string>();
  /** Revision each loaded Room object was read at. */
  private loadedRevs = new WeakMap<Room, string>();

  constructor(private readonly filePath: string) {}

  async init(): Promise<void> {
    if (this.loaded) return;
    await mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      const raw = await readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<StoreFile>;
      for (const [code, room] of Object.entries(parsed.rooms ?? {})) {
        if (room && typeof room === "object") this.rooms.set(code.toUpperCase(), room as Room);
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT") {
        console.warn("[storage] Could not parse existing data file, starting with a memory store.", error);
      }
    }
    this.loaded = true;
  }

  async getRoom(code: string): Promise<Room | null> {
    await this.init();
    const key = code.toUpperCase();
    const room = this.rooms.get(key);
    if (!room) return null;
    const copy = structuredClone(room);
    this.loadedRevs.set(copy, this.revs.get(key) ?? "");
    return copy;
  }

  async saveRoom(room: Room): Promise<void> {
    await this.init();
    const code = room.code.toUpperCase();
    const expected = this.loadedRevs.get(room);
    if (expected !== undefined && (this.revs.get(code) ?? "") !== expected) {
      throw new ConflictError(code);
    }
    const next = randomUUID();
    this.revs.set(code, next);
    this.loadedRevs.set(room, next);
    this.rooms.set(code, structuredClone(room));
    await this.flush();
  }

  async deleteRoom(code: string): Promise<void> {
    await this.init();
    this.rooms.delete(code.toUpperCase());
    this.revs.delete(code.toUpperCase());
    await this.flush();
  }

  async listRoomCodes(): Promise<string[]> {
    await this.init();
    return [...this.rooms.keys()].sort();
  }

  private async flush(): Promise<void> {
    this.writeChain = this.writeChain.then(async () => {
      const payload: StoreFile = {
        schemaVersion: 1,
        rooms: Object.fromEntries([...this.rooms.entries()].sort(([a], [b]) => a.localeCompare(b))),
      };
      const tmp = `${this.filePath}.${process.pid}.tmp`;
      await writeFile(tmp, JSON.stringify(payload, null, 2), "utf8");
      try {
        await rename(tmp, this.filePath);
      } catch {
        // Windows can briefly lock a file being read by another process.
        await writeFile(this.filePath, JSON.stringify(payload, null, 2), "utf8");
      }
    });
    await this.writeChain;
  }
}

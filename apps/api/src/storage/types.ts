import type { Room } from "@secret-santa/core";

/**
 * Thrown by saveRoom when the stored room changed after it was loaded (another
 * Lambda container or request saved first). RoomService reloads and retries.
 */
export class ConflictError extends Error {
  constructor(readonly roomCode: string) {
    super(`Room ${roomCode} was modified concurrently.`);
    this.name = "ConflictError";
  }
}

/**
 * Optimistic concurrency contract: a Room returned by getRoom remembers the
 * revision it was read at. saveRoom on that same object only succeeds if the
 * stored revision is unchanged (otherwise ConflictError). A Room that was never
 * loaded (new/seeded/reset rooms) is written unconditionally.
 */
export interface StorageProvider {
  readonly kind: "local" | "dynamo";
  init(): Promise<void>;
  getRoom(code: string): Promise<Room | null>;
  saveRoom(room: Room): Promise<void>;
  deleteRoom(code: string): Promise<void>;
  listRoomCodes(): Promise<string[]>;
}

export function normalizeRoomCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
}

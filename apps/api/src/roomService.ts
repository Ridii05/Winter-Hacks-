import {
  activeParticipants,
  buildDemoRoom,
  formatMoney,
  generateSecretSantaDraw,
  handleParticipantDropout,
  makeId,
  normalizeCode,
  nowIso,
  seedDemoConversation,
  seedDemoProgress,
  spliceReplacementParticipant,
  toPublicParticipant,
  verifyCycle,
  type AssignmentEdge,
  type AssignmentPair,
  type AuditEvent,
  type ChatMessageView,
  type ChatThread,
  type ChatThreadDetail,
  type ChatThreadView,
  type CreateRoomInput,
  type Currency,
  type DrawInput,
  type DrawResultView,
  type DrawSummary,
  type DropoutInput,
  type DropoutResultView,
  type ElfMessageInput,
  type ExclusionInput,
  type ExclusionMutationResult,
  type ExclusionRule,
  type ExclusionView,
  type FeasibilityDiagnostics,
  type GiftIdeasInput,
  type GiftIdeasResult,
  type JoinRoomInput,
  type MatchView,
  type NotificationRecord,
  type ParcelStatus,
  type ParcelUpdate,
  type Participant,
  type PublicParticipant,
  type ReminderResultView,
  type ReplacementInput,
  type ReplacementResultView,
  type RevealResponse,
  type Room,
  type RoomSummary,
  type ShippingAddress,
  type ShippingUpdate,
  type ShippingView,
  type SolverExclusion,
  type SpliceOptions,
  type WishlistItem,
  type WishlistUpdate,
  type WishlistView,
} from "@secret-santa/core";
import type { GiftConcierge, ConciergeInput } from "./ai/giftConcierge";
import {
  deadlineReminderEmail,
  drawReadyEmail,
  reassignmentEmail,
  replacementWelcomeEmail,
  type Notifier,
} from "./notifications/notifier";
import { ConflictError, type StorageProvider } from "./storage/types";

export class ServiceError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

export interface RoomServiceDeps {
  store: StorageProvider;
  notifier: Notifier;
  concierge: GiftConcierge;
  aiMode: "bedrock" | "gemini" | "offline";
}

export interface AuthResult {
  token?: string;
  participant: PublicParticipant;
  roomCode: string;
}

const MAX_PARTICIPANTS = 40;
const AUDIT_LIMIT = 300;

/* -------------------------------------------------------------------------- */
/*  Small helpers                                                              */
/* -------------------------------------------------------------------------- */

function emailFor(participant: Participant): string {
  return participant.email ?? `${participant.id}@secret-santa.local`;
}

function deadlineLabel(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function addAudit(
  room: Room,
  event: Omit<AuditEvent, "id" | "createdAt"> & { createdAt?: string },
): void {
  room.audit.push({
    id: makeId("aud"),
    type: event.type,
    message: event.message,
    createdAt: event.createdAt ?? nowIso(),
    ...(event.actorId ? { actorId: event.actorId } : {}),
    visibility: event.visibility,
    ...(event.audience ? { audience: event.audience } : {}),
  });
  if (room.audit.length > AUDIT_LIMIT) room.audit = room.audit.slice(-AUDIT_LIMIT);
}

function toSolverExclusions(exclusions: ExclusionRule[]): SolverExclusion[] {
  return exclusions.map(({ aId, bId, type }) => ({ aId, bId, type }));
}

function sortEdgesForCaller(pairs: AssignmentPair[], room: Room): AssignmentEdge[] {
  const now = nowIso();
  return pairs.map((pair) => ({
    id: makeId("edge"),
    santaId: pair.santaId,
    gifteeId: pair.gifteeId,
    threadId: makeId("th"),
    createdAt: now,
    parcelStatus: "matched" as ParcelStatus,
  }));
}

/* -------------------------------------------------------------------------- */
/*  RoomService                                                                */
/* -------------------------------------------------------------------------- */

export class RoomService {
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(private readonly deps: RoomServiceDeps) {}

  /* ----------------------------- infrastructure ---------------------------- */

  async bootstrap(): Promise<void> {
    await this.deps.store.init();
    if (!(await this.deps.store.getRoom("WINTER26"))) {
      await this.deps.store.saveRoom(buildDemoRoom());
    }
  }

  private withLock<T>(code: string, fn: () => Promise<T>): Promise<T> {
    const key = code.toUpperCase();
    const previous = this.locks.get(key) ?? Promise.resolve();
    const attempt = () => this.retryOnConflict(fn);
    const run = previous.then(attempt, attempt);
    this.locks.set(
      key,
      run.then(
        () => undefined,
        () => undefined,
      ),
    );
    return run;
  }

  /**
   * The in-process lock only serializes one Lambda container. Across containers
   * the store rejects stale writes (ConflictError); every locked block loads a
   * fresh room, mutates and saves, so re-running it is a safe retry.
   */
  private async retryOnConflict<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await fn();
      } catch (error) {
        if (!(error instanceof ConflictError)) throw error;
        if (attempt >= maxAttempts) {
          throw new ServiceError(
            409,
            "conflict",
            "Someone else updated this room at the same moment. Please try again.",
          );
        }
        await new Promise((resolve) => setTimeout(resolve, 20 * attempt + Math.random() * 40));
      }
    }
  }

  private async load(code: string): Promise<Room> {
    const normalized = normalizeCode(code);
    if (!normalized) throw new ServiceError(404, "room_not_found", "That room code does not exist.");
    const room = await this.deps.store.getRoom(normalized);
    if (!room) throw new ServiceError(404, "room_not_found", "That room code does not exist.");
    return room;
  }

  private async mutateRoom<T>(code: string, fn: (room: Room) => Promise<T> | T): Promise<T> {
    return this.withLock(code, async () => {
      const room = await this.load(code);
      const result = await fn(room);
      room.updatedAt = nowIso();
      room.version = (room.version ?? 0) + 1;
      await this.deps.store.saveRoom(room);
      return result;
    });
  }

  private requireMember(room: Room, participantId: string): Participant {
    const participant = room.participants.find((p) => p.id === participantId);
    if (!participant) {
      throw new ServiceError(403, "not_a_member", "You are not a member of this room.");
    }
    if (participant.status === "dropped") {
      throw new ServiceError(403, "left_room", "You have left this room.");
    }
    return participant;
  }

  private requireHost(room: Room, participantId: string): Participant {
    const participant = this.requireMember(room, participantId);
    if (room.hostId !== participant.id) {
      throw new ServiceError(403, "host_only", "Only the room host can do that.");
    }
    return participant;
  }

  /** Replace raw participant ids in solver diagnostics with human names. */
  private localizeDiagnostics(
    room: Room,
    diagnostics: FeasibilityDiagnostics,
  ): FeasibilityDiagnostics {
    const nameById = new Map(room.participants.map((p) => [p.id, p.name]));
    const localize = (text: string): string => {
      let output = text;
      for (const [id, name] of nameById) {
        if (output.includes(id)) output = output.split(id).join(name);
      }
      return output;
    };
    return {
      ...diagnostics,
      issues: diagnostics.issues.map((issue) => ({
        ...issue,
        message: localize(issue.message),
        ...(issue.suggestion ? { suggestion: localize(issue.suggestion) } : {}),
      })),
      suggestions: diagnostics.suggestions.map(localize),
    };
  }

  private requireThread(room: Room, callerId: string, threadId: string): AssignmentEdge {
    const edge = room.edges.find((e) => e.threadId === threadId);
    if (!edge || (edge.santaId !== callerId && edge.gifteeId !== callerId)) {
      // Deliberately 404 for both "missing" and "not yours" so thread ids
      // cannot be probed.
      throw new ServiceError(404, "thread_not_found", "Conversation not found.");
    }
    return edge;
  }

  /* ------------------------------ projections ------------------------------ */

  private drawSummary(room: Room): DrawSummary {
    if (!room.draw || room.status === "lobby") {
      return {
        status: "not-run",
        edgeCount: room.edges.length,
        ...(room.draw?.avoidMutualPairs !== undefined
          ? { avoidMutualPairs: room.draw.avoidMutualPairs }
          : {}),
      };
    }
    return {
      status: "complete",
      runAt: room.draw.runAt,
      edgeCount: room.draw.edgeCount,
      algorithm: room.draw.algorithm,
      mode: room.draw.mode,
      avoidMutualPairs: room.draw.avoidMutualPairs,
      ...(room.draw.lastRepairAt ? { lastRepairAt: room.draw.lastRepairAt } : {}),
      ...(room.draw.lastRepairMode ? { lastRepairMode: room.draw.lastRepairMode } : {}),
      ...(room.draw.lastRepairRetained !== undefined
        ? { lastRepairRetained: room.draw.lastRepairRetained }
        : {}),
    };
  }

  private buildSummary(room: Room, caller: Participant): RoomSummary {
    const active = activeParticipants(room.participants);
    const activeIds = new Set(active.map((p) => p.id));
    const isHost = room.hostId === caller.id;
    const nameById = new Map(room.participants.map((p) => [p.id, p.name]));

    const matchedSantaIds = new Set(
      room.edges
        .filter((e) => activeIds.has(e.santaId) && activeIds.has(e.gifteeId))
        .map((e) => e.santaId),
    );
    const relevantEdges = room.edges.filter(
      (e) => activeIds.has(e.santaId) && activeIds.has(e.gifteeId),
    );

    const exclusions: ExclusionView[] = isHost
      ? room.exclusions.map((rule) => ({
          id: rule.id,
          aId: rule.aId,
          bId: rule.bId,
          aName: nameById.get(rule.aId) ?? "Former member",
          bName: nameById.get(rule.bId) ?? "Former member",
          type: rule.type,
          createdAt: rule.createdAt,
        }))
      : [];

    const audit = room.audit
      .filter((event) => {
        if (event.visibility === "room") return true;
        if (event.visibility === "host") return isHost;
        return Boolean(event.audience?.includes(caller.id));
      })
      .slice(-60)
      .reverse()
      .map((event) => ({
        id: event.id,
        type: event.type,
        message: event.message,
        createdAt: event.createdAt,
        ...(event.actorId
          ? { actorName: nameById.get(event.actorId) ?? "A participant" }
          : {}),
        visibility: event.visibility,
      }));

    const incomingEdge = room.edges.find(
      (e) => e.gifteeId === caller.id && activeIds.has(e.santaId),
    );

    return {
      room: {
        code: room.code,
        name: room.name,
        currency: room.currency,
        budgetCap: room.budgetCap,
        shippingDeadline: room.shippingDeadline,
        status: room.status,
        hostId: room.hostId,
        createdAt: room.createdAt,
        updatedAt: room.updatedAt,
      },
      viewer: {
        participantId: caller.id,
        name: caller.name,
        city: caller.city,
        avatar: caller.avatar,
        isHost,
        status: caller.status,
        hasWishlist: caller.wishlist.length > 0,
        hasShippingAddress: Boolean(caller.shipping),
      },
      participants: room.participants.map((participant) => {
        const view = toPublicParticipant(participant);
        if (participant.status !== "replacement") return view;
        const gap = room.participants.find((p) => p.replacedBy === participant.id);
        return gap
          ? {
              ...view,
              replacedParticipantId: gap.id,
              replacedParticipantName: gap.name,
            }
          : view;
      }),
      exclusions,
      exclusionCount: room.exclusions.length,
      draw: this.drawSummary(room),
      progress: {
        activeCount: active.length,
        matchedCount: matchedSantaIds.size,
        revealedCount: relevantEdges.filter((e) => Boolean(e.revealedAt)).length,
        droppedCount: room.participants.filter((p) => p.status === "dropped").length,
        replacementCount: room.participants.filter((p) => p.status === "replacement").length,
        giftsInMotion: relevantEdges.filter(
          (e) => e.parcelStatus === "ordered" || e.parcelStatus === "shipped",
        ).length,
        giftsDelivered: relevantEdges.filter((e) => e.parcelStatus === "delivered").length,
      },
      incomingGift: incomingEdge
        ? {
            status: incomingEdge.parcelStatus,
            ...(incomingEdge.parcelUpdatedAt
              ? { updatedAt: incomingEdge.parcelUpdatedAt }
              : {}),
          }
        : null,
      audit,
    };
  }

  private buildMatchView(room: Room, callerId: string): MatchView {
    const base = {
      hasMatch: false,
      revealed: false,
      currency: room.currency,
      budgetCap: room.budgetCap,
      shippingDeadline: room.shippingDeadline,
      giftee: null,
      edge: null,
    } satisfies MatchView;

    const edge = room.edges.find((e) => e.santaId === callerId);
    if (!edge) return base;

    if (!edge.revealedAt) {
      return { ...base, hasMatch: true, revealed: false };
    }

    const giftee = room.participants.find(
      (p) => p.id === edge.gifteeId && p.status !== "dropped",
    );
    if (!giftee) return base;

    return {
      hasMatch: true,
      revealed: true,
      currency: room.currency,
      budgetCap: room.budgetCap,
      shippingDeadline: room.shippingDeadline,
      giftee: {
        id: giftee.id,
        name: giftee.name,
        city: giftee.city,
        avatar: giftee.avatar,
        status: giftee.status,
        wishlist: giftee.wishlist,
        dislikes: giftee.dislikes,
        allergies: giftee.allergies,
        sizes: giftee.sizes,
        interests: giftee.interests,
        shipping: giftee.shipping,
      },
      edge: {
        createdAt: edge.createdAt,
        ...(edge.revealedAt ? { revealedAt: edge.revealedAt } : {}),
        parcelStatus: edge.parcelStatus,
        ...(edge.parcelUpdatedAt ? { parcelUpdatedAt: edge.parcelUpdatedAt } : {}),
        threadId: edge.threadId,
      },
    };
  }

  private buildThreadView(
    room: Room,
    callerId: string,
    edge: AssignmentEdge,
    thread?: ChatThread,
  ): ChatThreadView {
    const callerIsSanta = edge.santaId === callerId;
    const messages = room.messages
      .filter((m) => m.threadId === edge.threadId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const last = messages[messages.length - 1];

    let counterpart: ChatThreadView["counterpart"];
    if (callerIsSanta) {
      const giftee = room.participants.find((p) => p.id === edge.gifteeId);
      counterpart = {
        label: giftee ? giftee.name : "Your giftee",
        avatar: giftee?.avatar ?? "🎁",
        ...(giftee ? { city: giftee.city } : {}),
      };
    } else {
      // The giftee must never learn who their Secret Santa is — not even a city.
      counterpart = { label: "Your Secret Santa", avatar: "🎅" };
    }

    return {
      id: edge.threadId,
      role: callerIsSanta ? "santa" : "giftee",
      counterpart,
      lastMessage: last
        ? {
            preview: last.body.length > 96 ? `${last.body.slice(0, 96)}…` : last.body,
            createdAt: last.createdAt,
            fromMe: last.senderId === callerId,
          }
        : null,
      unreadCount: messages.filter(
        (m) => m.senderId !== callerId && !m.readBy.includes(callerId),
      ).length,
      createdAt: thread?.createdAt ?? edge.createdAt,
    };
  }

  private messageViews(room: Room, callerId: string, edge: AssignmentEdge): ChatMessageView[] {
    const caller = room.participants.find((p) => p.id === callerId);
    const giftee = room.participants.find((p) => p.id === edge.gifteeId);
    const callerIsSanta = edge.santaId === callerId;

    return room.messages
      .filter((m) => m.threadId === edge.threadId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((message) => {
        const fromMe = message.senderId === callerId;
        const senderIsSanta = message.senderId === edge.santaId;
        let label: string;
        let avatar: string;
        if (fromMe) {
          label = senderIsSanta ? "You (Secret Santa)" : "You (Giftee)";
          avatar = caller?.avatar ?? "🎁";
        } else if (callerIsSanta) {
          label = giftee ? giftee.name : "Your giftee";
          avatar = giftee?.avatar ?? "🎁";
        } else {
          label = "Your Secret Santa";
          avatar = "🎅";
        }
        return {
          id: message.id,
          body: message.body,
          createdAt: message.createdAt,
          fromMe,
          label,
          avatar,
        };
      });
  }

  /* ------------------------------- room lifecycle -------------------------- */

  private async nextRoomCode(name: string): Promise<string> {
    const existing = new Set(await this.deps.store.listRoomCodes());
    const raw = name.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    const base = raw.length >= 4 ? raw : "GIFT";
    let code = base;
    let suffix = 2;
    while (existing.has(code)) {
      const tail = String(suffix);
      suffix += 1;
      code = `${base.slice(0, Math.max(2, 8 - tail.length))}${tail}`;
    }
    return code;
  }

  async createRoom(input: CreateRoomInput): Promise<{ room: Room; participant: Participant }> {
    return this.withLock("__create__", async () => {
      const now = nowIso();
      const code = await this.nextRoomCode(input.name);
      const roomId = makeId("room");
      const hostId = makeId("p");
      const host: Participant = {
        id: hostId,
        roomId,
        name: input.hostName,
        city: input.city,
        ...(input.email ? { email: input.email } : {}),
        avatar: input.avatar ?? "🎁",
        isHost: true,
        status: "active",
        joinedAt: now,
        wishlist: [],
        shipping: null,
        dislikes: "",
        allergies: "",
        sizes: "",
        interests: [],
      };
      const room: Room = {
        id: roomId,
        code,
        name: input.name,
        hostId,
        currency: input.currency,
        budgetCap: input.budgetCap,
        shippingDeadline: input.shippingDeadline,
        status: "lobby",
        createdAt: now,
        updatedAt: now,
        participants: [host],
        exclusions: [],
        edges: [],
        draw: null,
        chatThreads: [],
        messages: [],
        notifications: [],
        audit: [],
        version: 1,
      };
      addAudit(room, {
        type: "room.created",
        message: `${host.name} created the room with a ${formatMoney(room.budgetCap, room.currency)} budget.`,
        actorId: host.id,
        visibility: "room",
      });
      await this.deps.store.saveRoom(room);
      return { room, participant: host };
    });
  }

  async joinRoom(code: string, input: JoinRoomInput): Promise<{ room: Room; participant: Participant }> {
    return this.withLock(code, async () => {
      const room = await this.load(code);
      if (room.status !== "lobby") {
        throw new ServiceError(
          409,
          "room_closed",
          "The draw has already run. Ask the host to add you as a late replacement.",
        );
      }
      const active = room.participants.filter((p) => p.status !== "dropped");
      if (active.length >= MAX_PARTICIPANTS) {
        throw new ServiceError(409, "room_full", "This room is full.");
      }
      if (active.some((p) => p.name.toLowerCase() === input.name.toLowerCase())) {
        throw new ServiceError(409, "name_taken", "Someone in this room already uses that name.");
      }
      const now = nowIso();
      const participant: Participant = {
        id: makeId("p"),
        roomId: room.id,
        name: input.name,
        city: input.city,
        ...(input.email ? { email: input.email } : {}),
        avatar: input.avatar ?? "🎁",
        isHost: false,
        status: "active",
        joinedAt: now,
        wishlist: [],
        shipping: null,
        dislikes: "",
        allergies: "",
        sizes: "",
        interests: [],
      };
      room.participants.push(participant);
      addAudit(room, {
        type: "participant.joined",
        message: `${participant.name} joined from ${participant.city}.`,
        actorId: participant.id,
        visibility: "room",
      });
      room.updatedAt = now;
      room.version += 1;
      await this.deps.store.saveRoom(room);
      return { room, participant };
    });
  }

  async getRoomSummary(code: string, callerId: string): Promise<RoomSummary> {
    const room = await this.load(code);
    const caller = this.requireMember(room, callerId);
    return this.buildSummary(room, caller);
  }

  /* ------------------------------- wishlist + vault ------------------------ */

  async getMyWishlist(code: string, callerId: string): Promise<WishlistView> {
    const room = await this.load(code);
    const caller = this.requireMember(room, callerId);
    return {
      participantId: caller.id,
      items: caller.wishlist,
      dislikes: caller.dislikes,
      allergies: caller.allergies,
      sizes: caller.sizes,
      interests: caller.interests,
      budgetCap: room.budgetCap,
      currency: room.currency,
    };
  }

  async updateMyWishlist(
    code: string,
    callerId: string,
    input: WishlistUpdate,
  ): Promise<WishlistView> {
    return this.mutateRoom(code, (room) => {
      const caller = this.requireMember(room, callerId);

      for (const item of input.items) {
        if (item.price > room.budgetCap) {
          throw new ServiceError(
            422,
            "item_over_budget",
            `“${item.title}” costs ${formatMoney(item.price, room.currency)}, above the ${formatMoney(room.budgetCap, room.currency)} room cap.`,
            {
              itemTitle: item.title,
              price: item.price,
              budgetCap: room.budgetCap,
              currency: room.currency,
            },
          );
        }
      }

      const usedIds = new Set<string>();
      const items: WishlistItem[] = input.items.map((item, index) => {
        let id = item.id && !usedIds.has(item.id) ? item.id : makeId("w");
        while (usedIds.has(id)) id = makeId("w");
        usedIds.add(id);
        return {
          id,
          title: item.title,
          ...(item.url ? { url: item.url } : {}),
          price: item.price,
          ...(item.notes ? { notes: item.notes } : {}),
          rank: index,
          tags: item.tags ?? [],
        };
      });

      caller.wishlist = items;
      caller.dislikes = input.dislikes;
      caller.allergies = input.allergies;
      caller.sizes = input.sizes;
      caller.interests = input.interests;

      addAudit(room, {
        type: "wishlist.updated",
        message: `${caller.name} updated their private wishlist.`,
        actorId: caller.id,
        visibility: "room",
      });

      return {
        participantId: caller.id,
        items,
        dislikes: caller.dislikes,
        allergies: caller.allergies,
        sizes: caller.sizes,
        interests: caller.interests,
        budgetCap: room.budgetCap,
        currency: room.currency,
      };
    });
  }

  async getMyShipping(code: string, callerId: string): Promise<ShippingView> {
    const room = await this.load(code);
    const caller = this.requireMember(room, callerId);
    return { participantId: caller.id, shipping: caller.shipping };
  }

  async updateMyShipping(
    code: string,
    callerId: string,
    input: ShippingUpdate,
  ): Promise<ShippingView> {
    return this.mutateRoom(code, (room) => {
      const caller = this.requireMember(room, callerId);
      const shipping: ShippingAddress = { ...input };
      caller.shipping = shipping;
      addAudit(room, {
        type: "vault.sealed",
        message: `${caller.name} sealed a shipping address in the vault.`,
        actorId: caller.id,
        visibility: "room",
      });
      return { participantId: caller.id, shipping };
    });
  }

  /* ---------------------------------- draw --------------------------------- */

  private async performDraw(
    room: Room,
    callerId: string,
    input: DrawInput,
  ): Promise<DrawResultView> {
    const active = activeParticipants(room.participants);
    const draw = generateSecretSantaDraw(active, toSolverExclusions(room.exclusions), {
      avoidMutualPairs: input.avoidMutualPairs,
      candidateOrder: "declared",
      timeBudgetMs: 3_000,
    });

    if (!draw.ok) {
      throw new ServiceError(
        409,
        "draw_infeasible",
        "No valid single-cycle draw satisfies the current rules. Loosen an off-limits rule and try again.",
        this.localizeDiagnostics(room, draw.diagnostics),
      );
    }

    const now = nowIso();
    const edges = sortEdgesForCaller(draw.pairs, room);
    const check = verifyCycle(active, toSolverExclusions(room.exclusions), draw.pairs);
    if (!check.valid) {
      throw new ServiceError(500, "invalid_draw", "The solver produced an invalid cycle.");
    }

    room.edges = edges;
    room.status = "drawn";
    room.draw = {
      runAt: now,
      runBy: callerId,
      algorithm: "MRV backtracking Hamiltonian cycle",
      avoidMutualPairs: input.avoidMutualPairs,
      edgeCount: edges.length,
      mode: "fresh",
    };
    room.chatThreads = [];
    room.messages = [];

    for (const participant of active) {
      const email = drawReadyEmail(room.name, participant.name);
      await this.deps.notifier.queue(room, {
        participantId: participant.id,
        to: emailFor(participant),
        subject: email.subject,
        body: email.body,
        template: "draw.match-ready",
        dedupeKey: `draw-ready:${room.version}:${now}`,
        meta: { roomCode: room.code },
      });
    }

    addAudit(room, {
      type: "draw.completed",
      message: `Draw complete — ${edges.length} of ${active.length} participants matched into one gift-giving cycle. No assignments were revealed.`,
      actorId: callerId,
      visibility: "room",
    });

    room.updatedAt = now;
    room.version += 1;

    return {
      ok: true,
      edgeCount: edges.length,
      draw: this.drawSummary(room),
      diagnostics: draw.diagnostics,
    };
  }

  async runDraw(code: string, callerId: string, input: DrawInput): Promise<DrawResultView> {
    return this.withLock(code, async () => {
      const room = await this.load(code);
      this.requireHost(room, callerId);
      if (room.status === "archived") {
        throw new ServiceError(409, "room_archived", "This room is archived.");
      }
      const result = await this.performDraw(room, callerId, input);
      await this.deps.store.saveRoom(room);
      return result;
    });
  }

  /* -------------------------------- match ---------------------------------- */

  async getMyMatch(code: string, callerId: string): Promise<MatchView> {
    const room = await this.load(code);
    this.requireMember(room, callerId);
    return this.buildMatchView(room, callerId);
  }

  async revealMatch(code: string, callerId: string): Promise<RevealResponse> {
    return this.mutateRoom(code, (room) => {
      const caller = this.requireMember(room, callerId);
      const edge = room.edges.find((e) => e.santaId === callerId);
      if (!edge) {
        throw new ServiceError(404, "no_match", "You do not have a match to reveal yet.");
      }
      if (!edge.revealedAt) {
        edge.revealedAt = nowIso();
        addAudit(room, {
          type: "match.revealed",
          message: `${caller.name} unlocked their match.`,
          actorId: caller.id,
          visibility: "room",
        });
      }
      return { match: this.buildMatchView(room, callerId) };
    });
  }

  async updateParcel(
    code: string,
    callerId: string,
    input: ParcelUpdate,
  ): Promise<MatchView> {
    return this.mutateRoom(code, (room) => {
      const caller = this.requireMember(room, callerId);
      const edge = room.edges.find((e) => e.santaId === callerId);
      if (!edge) throw new ServiceError(404, "no_match", "You do not have a match yet.");
      if (!edge.revealedAt) {
        throw new ServiceError(409, "not_revealed", "Reveal your match before updating the parcel.");
      }
      edge.parcelStatus = input.status;
      edge.parcelUpdatedAt = nowIso();
      const verbs: Record<ParcelStatus, string> = {
        matched: "reset their parcel to matched",
        ordered: "marked their gift as ordered",
        shipped: "marked their gift as shipped",
        delivered: "marked their gift as delivered",
      };
      addAudit(room, {
        type: "parcel.updated",
        message: `${caller.name} ${verbs[input.status]}.`,
        actorId: caller.id,
        visibility: "room",
      });
      return this.buildMatchView(room, callerId);
    });
  }

  /* ------------------------------ exclusions ------------------------------- */

  private async checkFeasibility(room: Room, timeBudgetMs = 1_200): Promise<FeasibilityDiagnostics> {
    const active = activeParticipants(room.participants);
    const draw = generateSecretSantaDraw(active, toSolverExclusions(room.exclusions), {
      candidateOrder: "declared",
      timeBudgetMs,
    });
    return this.localizeDiagnostics(room, draw.diagnostics);
  }

  private exclusionView(room: Room, rule: ExclusionRule): ExclusionView {
    const nameById = new Map(room.participants.map((p) => [p.id, p.name]));
    return {
      id: rule.id,
      aId: rule.aId,
      bId: rule.bId,
      aName: nameById.get(rule.aId) ?? "Former member",
      bName: nameById.get(rule.bId) ?? "Former member",
      type: rule.type,
      createdAt: rule.createdAt,
    };
  }

  async addExclusion(
    code: string,
    callerId: string,
    input: ExclusionInput,
  ): Promise<ExclusionMutationResult> {
    return this.mutateRoom(code, async (room) => {
      const caller = this.requireHost(room, callerId);
      if (room.status !== "lobby") {
        throw new ServiceError(
          409,
          "exclusions_locked",
          "Off-limits rules are locked once the draw has run.",
        );
      }
      const a = room.participants.find((p) => p.id === input.aId && p.status !== "dropped");
      const b = room.participants.find((p) => p.id === input.bId && p.status !== "dropped");
      if (!a || !b) {
        throw new ServiceError(400, "unknown_participant", "Both people must be active in this room.");
      }
      if (a.id === b.id) {
        throw new ServiceError(400, "same_participant", "An exclusion needs two different people.");
      }
      const duplicate = room.exclusions.some((rule) => {
        if (input.type === "mutual") {
          return (
            rule.type === "mutual" &&
            ((rule.aId === a.id && rule.bId === b.id) || (rule.aId === b.id && rule.bId === a.id))
          );
        }
        return rule.type === "one-way" && rule.aId === a.id && rule.bId === b.id;
      });
      if (duplicate) {
        throw new ServiceError(409, "duplicate_exclusion", "That off-limits rule already exists.");
      }

      const rule: ExclusionRule = {
        id: makeId("ex"),
        aId: a.id,
        bId: b.id,
        type: input.type,
        createdAt: nowIso(),
        createdBy: caller.id,
      };
      room.exclusions.push(rule);
      addAudit(room, {
        type: "exclusion.added",
        message: `Host added an off-limits rule (${input.type === "mutual" ? "mutual" : "one-way"}).`,
        actorId: caller.id,
        visibility: "room",
      });
      const feasibility = await this.checkFeasibility(room);
      return {
        exclusion: this.exclusionView(room, rule),
        exclusionCount: room.exclusions.length,
        feasibility,
      };
    });
  }

  async removeExclusion(
    code: string,
    callerId: string,
    ruleId: string,
  ): Promise<ExclusionMutationResult> {
    return this.mutateRoom(code, async (room) => {
      const caller = this.requireHost(room, callerId);
      if (room.status !== "lobby") {
        throw new ServiceError(
          409,
          "exclusions_locked",
          "Off-limits rules are locked once the draw has run.",
        );
      }
      const index = room.exclusions.findIndex((rule) => rule.id === ruleId);
      if (index === -1) throw new ServiceError(404, "exclusion_not_found", "That rule no longer exists.");
      room.exclusions.splice(index, 1);
      addAudit(room, {
        type: "exclusion.removed",
        message: "Host removed an off-limits rule.",
        actorId: caller.id,
        visibility: "room",
      });
      const feasibility = await this.checkFeasibility(room);
      return {
        removedId: ruleId,
        exclusionCount: room.exclusions.length,
        feasibility,
      };
    });
  }

  async getFeasibility(code: string, callerId: string): Promise<FeasibilityDiagnostics> {
    const room = await this.load(code);
    this.requireHost(room, callerId);
    return this.checkFeasibility(room);
  }

  /* ------------------------------ dropouts -------------------------------- */

  private rebuildEdges(
    oldEdges: AssignmentEdge[],
    pairs: AssignmentPair[],
    now: string,
  ): AssignmentEdge[] {
    const oldBySanta = new Map(oldEdges.map((e) => [e.santaId, e]));
    return pairs.map((pair) => {
      const old = oldBySanta.get(pair.santaId);
      if (old && old.gifteeId === pair.gifteeId) return old;
      return {
        id: makeId("edge"),
        santaId: pair.santaId,
        gifteeId: pair.gifteeId,
        threadId: makeId("th"),
        createdAt: now,
        parcelStatus: "matched" as ParcelStatus,
        // If this Santa had already opted in to seeing their match, their
        // updated assignment is revealed right away (the reveal is a UX gate,
        // not a security boundary; only this Santa can read their own match).
        ...(old?.revealedAt ? { revealedAt: old.revealedAt } : {}),
      };
    });
  }

  private archiveStaleThreads(room: Room, now: string): void {
    const current = new Set(room.edges.map((e) => `${e.santaId}->${e.gifteeId}`));
    room.chatThreads = room.chatThreads.map((thread) =>
      current.has(`${thread.santaId}->${thread.gifteeId}`) || thread.archivedAt
        ? thread
        : { ...thread, archivedAt: now },
    );
  }

  private notifyReassignment(
    room: Room,
    participant: Participant,
    dedupeKey: string,
  ): Promise<{ skipped: boolean }> {
    const email = reassignmentEmail(room.name, participant.name);
    return this.deps.notifier.queue(room, {
      participantId: participant.id,
      to: emailFor(participant),
      subject: email.subject,
      body: email.body,
      template: "dropout.reassigned",
      dedupeKey,
      meta: { roomCode: room.code },
    });
  }

  async dropout(code: string, callerId: string, input: DropoutInput): Promise<DropoutResultView> {
    return this.withLock(code, async () => {
      const room = await this.load(code);
      this.requireMember(room, callerId);
      const targetId = input.participantId ?? callerId;
      if (targetId !== callerId && room.hostId !== callerId) {
        throw new ServiceError(403, "host_only", "Only the host can drop another participant.");
      }
      const active = activeParticipants(room.participants);
      const target = active.find((p) => p.id === targetId);
      if (!target) {
        throw new ServiceError(404, "participant_not_found", "That participant is not active.");
      }
      if (target.id === room.hostId) {
        throw new ServiceError(
          409,
          "host_cannot_drop",
          "The host can't drop out of their own room. Ask a co-host to manage the draw or add a replacement for someone else.",
        );
      }

      const result = handleParticipantDropout(
        active,
        toSolverExclusions(room.exclusions),
        room.edges,
        targetId,
        { candidateOrder: "declared", timeBudgetMs: 3_000 },
      );
      if (!result.ok) {
        throw new ServiceError(
          409,
          "dropout_infeasible",
          "That dropout would leave an unsolvable circle. Add a replacement instead, or adjust the rules.",
          this.localizeDiagnostics(room, result.diagnostics),
        );
      }

      const now = nowIso();
      const targetRecord = room.participants.find((p) => p.id === targetId);
      if (targetRecord) {
        targetRecord.status = "dropped";
        targetRecord.droppedAt = now;
        if (input.reason) targetRecord.dropReason = input.reason;
        // Remember the gap this person left so a late replacement can be
        // spliced back into the exact same spot (P → R → N).
        const incomingBefore = room.edges.find((e) => e.gifteeId === targetId);
        const outgoingBefore = room.edges.find((e) => e.santaId === targetId);
        if (incomingBefore) targetRecord.formerSantaId = incomingBefore.santaId;
        if (outgoingBefore) targetRecord.formerGifteeId = outgoingBefore.gifteeId;
      }

      room.edges = this.rebuildEdges(room.edges, result.pairs, now);
      this.archiveStaleThreads(room, now);

      const remainingCount = active.length - 1;
      if (remainingCount < 2) {
        room.status = "lobby";
        room.draw = null;
        room.edges = [];
      } else if (room.draw) {
        room.draw = {
          ...room.draw,
          edgeCount: room.edges.length,
          lastRepairAt: now,
          lastRepairMode: result.mode === "direct-splice" ? "splice" : "repair",
          lastRepairRetained: result.retainedPairs.length,
        };
      }

      addAudit(room, {
        type: "participant.dropped",
        message: `${target.name} stepped out of the exchange.`,
        actorId: callerId,
        visibility: "room",
      });

      if (result.mode === "direct-splice" || result.mode === "repaired") {
        addAudit(room, {
          type: "dropout.repaired",
          message:
            result.mode === "direct-splice"
              ? "The circle was spliced with zero unnecessary changes. Only the affected Santa was notified privately."
              : "The circle was minimally repaired. Only Santas whose match changed were notified privately.",
          actorId: callerId,
          visibility: "room",
        });

        for (const santaId of result.changedSantaIds) {
          const santa = room.participants.find(
            (p) => p.id === santaId && p.status !== "dropped",
          );
          if (!santa) continue;
          await this.notifyReassignment(room, santa, `dropout:${targetId}:${now}:${santaId}`);
          addAudit(room, {
            type: "reassignment.sent",
            message: "Your match was quietly updated after a dropout. Only you were notified.",
            actorId: callerId,
            visibility: "private",
            audience: [santaId],
          });
        }
      }

      room.updatedAt = now;
      room.version += 1;
      await this.deps.store.saveRoom(room);

      return {
        status: "ok",
        droppedParticipantId: targetId,
        mode:
          result.mode === "direct-splice"
            ? "splice"
            : result.mode === "repaired"
              ? "repair"
              : "none",
        activeCount: remainingCount,
        matchedCount: room.edges.length,
        yourMatchUpdated: result.changedSantaIds.includes(callerId),
      };
    });
  }

  async addReplacement(
    code: string,
    callerId: string,
    input: ReplacementInput,
  ): Promise<ReplacementResultView> {
    return this.withLock(code, async () => {
      const room = await this.load(code);
      const caller = this.requireHost(room, callerId);
      const dropped = room.participants.find(
        (p) => p.id === input.droppedParticipantId && p.status === "dropped",
      );
      if (!dropped) {
        throw new ServiceError(
          404,
          "dropped_participant_not_found",
          "That participant hasn't dropped out of this room.",
        );
      }
      if (dropped.replacedBy) {
        throw new ServiceError(409, "already_replaced", "That dropout already has a replacement.");
      }
      const activeNow = room.participants.filter((p) => p.status !== "dropped");
      if (activeNow.some((p) => p.name.toLowerCase() === input.name.toLowerCase())) {
        throw new ServiceError(409, "name_taken", "Someone in this room already uses that name.");
      }
      if (activeNow.length >= MAX_PARTICIPANTS) {
        throw new ServiceError(409, "room_full", "This room is full.");
      }

      const now = nowIso();
      const replacement: Participant = {
        id: makeId("p"),
        roomId: room.id,
        name: input.name,
        city: input.city,
        ...(input.email ? { email: input.email } : {}),
        avatar: input.avatar ?? "🌟",
        isHost: false,
        status: "replacement",
        joinedAt: now,
        wishlist: [],
        shipping: null,
        dislikes: "",
        allergies: "",
        sizes: "",
        interests: [],
      };

      const participantsWithReplacement = [...room.participants, replacement];
      const activeWithReplacement = activeParticipants(participantsWithReplacement);
      const spliceOptions: SpliceOptions = {
        candidateOrder: "declared",
        timeBudgetMs: 3_000,
        ...(dropped.formerSantaId && dropped.formerGifteeId
          ? {
              preferredGap: {
                santaId: dropped.formerSantaId,
                gifteeId: dropped.formerGifteeId,
              },
            }
          : {}),
      };
      const result = spliceReplacementParticipant(
        activeWithReplacement,
        toSolverExclusions(room.exclusions),
        room.edges,
        dropped.id,
        replacement.id,
        spliceOptions,
      );

      if (!result.ok) {
        throw new ServiceError(
          409,
          "replacement_infeasible",
          "This replacement cannot be spliced into the current rules. Adjust the exclusions or pick a different replacement.",
          this.localizeDiagnostics(room, result.diagnostics),
        );
      }

      dropped.replacedBy = replacement.id;
      room.participants.push(replacement);
      room.edges = this.rebuildEdges(room.edges, result.pairs, now);
      this.archiveStaleThreads(room, now);

      const remainingCount = activeWithReplacement.length;
      if (room.draw && room.status === "drawn" && result.mode !== "no-draw") {
        room.draw = {
          ...room.draw,
          edgeCount: room.edges.length,
          lastRepairAt: now,
          lastRepairMode: result.mode === "direct-splice" ? "splice" : "repair",
          lastRepairRetained: result.retainedPairs.length,
        };
      }

      addAudit(room, {
        type: "participant.replacement",
        message: `${replacement.name} from ${replacement.city} joined as a late replacement.`,
        actorId: caller.id,
        visibility: "room",
      });

      const email = replacementWelcomeEmail(room.name, replacement.name);
      await this.deps.notifier.queue(room, {
        participantId: replacement.id,
        to: emailFor(replacement),
        subject: email.subject,
        body: email.body,
        template: "replacement.welcome",
        dedupeKey: `replacement-welcome:${replacement.id}`,
        meta: { roomCode: room.code },
      });

      if (result.mode === "direct-splice" || result.mode === "repaired") {
        addAudit(room, {
          type: "replacement.spliced",
          message:
            result.mode === "direct-splice"
              ? "The replacement was spliced in with zero unnecessary changes to existing gifts."
              : "The replacement was woven in with a minimal repair; unaffected gifts stay on track.",
          actorId: caller.id,
          visibility: "room",
        });
        for (const santaId of result.changedSantaIds) {
          if (santaId === replacement.id) continue;
          const santa = room.participants.find(
            (p) => p.id === santaId && p.status !== "dropped",
          );
          if (!santa) continue;
          await this.notifyReassignment(room, santa, `replacement:${replacement.id}:${santaId}`);
          addAudit(room, {
            type: "reassignment.sent",
            message: "Your match was quietly updated after a replacement joined. Only you were notified.",
            actorId: caller.id,
            visibility: "private",
            audience: [santaId],
          });
        }
      }

      room.updatedAt = now;
      room.version += 1;
      await this.deps.store.saveRoom(room);

      return {
        replacement: toPublicParticipant(replacement),
        mode:
          result.mode === "direct-splice"
            ? "splice"
            : result.mode === "repaired"
              ? "repair"
              : "none",
        activeCount: remainingCount,
        matchedCount: room.edges.length,
      };
    });
  }

  /* --------------------------------- chat ---------------------------------- */

  async getChatThreads(code: string, callerId: string): Promise<ChatThreadView[]> {
    const room = await this.load(code);
    this.requireMember(room, callerId);
    const edges = room.edges.filter((e) => e.santaId === callerId || e.gifteeId === callerId);
    return edges
      .map((edge) => {
        const thread = room.chatThreads.find((t) => t.id === edge.threadId);
        return this.buildThreadView(room, callerId, edge, thread);
      })
      .sort((a, b) => {
        const aTime = a.lastMessage?.createdAt ?? a.createdAt;
        const bTime = b.lastMessage?.createdAt ?? b.createdAt;
        return bTime.localeCompare(aTime);
      });
  }

  async getThreadMessages(
    code: string,
    callerId: string,
    threadId: string,
  ): Promise<ChatThreadDetail> {
    return this.withLock(code, async () => {
      const room = await this.load(code);
      this.requireMember(room, callerId);
      const edge = this.requireThread(room, callerId, threadId);
      let changed = false;
      for (const message of room.messages) {
        if (
          message.threadId === threadId &&
          message.senderId !== callerId &&
          !message.readBy.includes(callerId)
        ) {
          message.readBy.push(callerId);
          changed = true;
        }
      }
      if (changed) {
        room.updatedAt = nowIso();
        room.version += 1;
        await this.deps.store.saveRoom(room);
      }
      const thread = room.chatThreads.find((t) => t.id === threadId);
      return {
        thread: this.buildThreadView(room, callerId, edge, thread),
        messages: this.messageViews(room, callerId, edge),
      };
    });
  }

  async sendThreadMessage(
    code: string,
    callerId: string,
    threadId: string,
    input: ElfMessageInput,
  ): Promise<ChatThreadDetail> {
    return this.mutateRoom(code, (room) => {
      this.requireMember(room, callerId);
      const edge = this.requireThread(room, callerId, threadId);
      const now = nowIso();
      if (!room.chatThreads.some((t) => t.id === threadId)) {
        room.chatThreads.push({
          id: threadId,
          santaId: edge.santaId,
          gifteeId: edge.gifteeId,
          createdAt: now,
        });
      }
      room.messages.push({
        id: makeId("msg"),
        threadId,
        senderId: callerId,
        body: input.body,
        createdAt: now,
        readBy: [callerId],
      });
      const thread = room.chatThreads.find((t) => t.id === threadId);
      return {
        thread: this.buildThreadView(room, callerId, edge, thread),
        messages: this.messageViews(room, callerId, edge),
      };
    });
  }

  /* --------------------------- notifications + AI -------------------------- */

  async getMyNotifications(code: string, callerId: string): Promise<NotificationRecord[]> {
    const room = await this.load(code);
    this.requireMember(room, callerId);
    return room.notifications
      .filter((notification) => notification.participantId === callerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async sendReminders(code: string, callerId: string): Promise<ReminderResultView> {
    return this.withLock(code, async () => {
      const room = await this.load(code);
      this.requireHost(room, callerId);
      if (room.status !== "drawn") {
        throw new ServiceError(409, "not_drawn", "Run the draw before sending shipping reminders.");
      }
      const result = await this.queueReminders(room);
      room.updatedAt = nowIso();
      room.version += 1;
      await this.deps.store.saveRoom(room);
      return result;
    });
  }

  private async queueReminders(room: Room): Promise<ReminderResultView> {
    let sent = 0;
    let skipped = 0;
    const day = todayKey();
    const label = deadlineLabel(room.shippingDeadline);
    for (const participant of activeParticipants(room.participants)) {
      const email = deadlineReminderEmail(room.name, participant.name, label);
      const result = await this.deps.notifier.queue(room, {
        participantId: participant.id,
        to: emailFor(participant),
        subject: email.subject,
        body: email.body,
        template: "reminder.shipping",
        dedupeKey: `reminder:${room.code}:${day}`,
        meta: { roomCode: room.code },
      });
      if (result.skipped) skipped += 1;
      else sent += 1;
    }
    if (sent > 0) {
      addAudit(room, {
        type: "reminder.sent",
        message: `Shipping deadline reminders were queued for ${sent} participant${sent === 1 ? "" : "s"}.`,
        visibility: "room",
      });
    }
    return { sent, skipped };
  }

  /** Invoked by the EventBridge daily cron (via Lambda). */
  async runScheduledReminders(): Promise<ReminderResultView> {
    const codes = await this.deps.store.listRoomCodes();
    let sent = 0;
    let skipped = 0;
    for (const code of codes) {
      const outcome = await this.withLock(code, async () => {
        const room = await this.deps.store.getRoom(code);
        if (!room || room.status !== "drawn") return { sent: 0, skipped: 0 };
        const result = await this.queueReminders(room);
        if (result.sent > 0) {
          room.updatedAt = nowIso();
          room.version += 1;
          await this.deps.store.saveRoom(room);
        }
        return { sent: result.sent, skipped: result.skipped };
      });
      sent += outcome.sent;
      skipped += outcome.skipped;
    }
    return { sent, skipped };
  }

  async suggestGifts(code: string, callerId: string, request: GiftIdeasInput = {}): Promise<GiftIdeasResult> {
    const room = await this.load(code);
    const caller = this.requireMember(room, callerId);
    const edge = room.edges.find((e) => e.santaId === callerId);
    if (!edge) throw new ServiceError(404, "no_match", "You do not have a match yet.");
    if (!edge.revealedAt) {
      throw new ServiceError(409, "not_revealed", "Reveal your match before asking the Gift Elf.");
    }
    const giftee = room.participants.find(
      (p) => p.id === edge.gifteeId && p.status !== "dropped",
    );
    if (!giftee) throw new ServiceError(404, "no_match", "Your giftee is no longer in the room.");

    const input: ConciergeInput = {
      gifteeId: giftee.id,
      gifteeName: giftee.name,
      city: giftee.city,
      wishlist: giftee.wishlist,
      dislikes: giftee.dislikes,
      allergies: giftee.allergies,
      sizes: giftee.sizes,
      interests: giftee.interests,
      budgetCap: room.budgetCap,
      currency: room.currency,
      excludeTitles: request.excludeTitles,
    };
    return this.deps.concierge.suggest(input);
  }

  /* ------------------------------- demo tools ------------------------------ */

  async getDemoPersonas(code: string): Promise<{ roomCode: string; participants: PublicParticipant[] }> {
    const room = await this.load(code);
    return {
      roomCode: room.code,
      participants: activeParticipants(room.participants).map(toPublicParticipant),
    };
  }

  async demoAuth(code: string, participantId: string): Promise<{ room: Room; participant: Participant }> {
    const room = await this.load(code);
    const participant = room.participants.find(
      (p) => p.id === participantId && p.status !== "dropped",
    );
    if (!participant) {
      throw new ServiceError(404, "participant_not_found", "That persona is not active in this room.");
    }
    return { room, participant };
  }

  /** Wipes WINTER26 back to a fresh lobby (ready for a live draw). */
  async resetDemo(): Promise<Room> {
    return this.withLock("WINTER26", async () => {
      const room = buildDemoRoom();
      await this.deps.store.saveRoom(room);
      return room;
    });
  }

  /** Fresh WINTER26 with the draw already run and the demo chat/progress seeded. */
  async launchDemo(): Promise<Room> {
    return this.withLock("WINTER26", async () => {
      const room = buildDemoRoom();
      await this.performDraw(room, "p_priya", { avoidMutualPairs: false });
      const withChat = seedDemoConversation(room);
      const withProgress = seedDemoProgress(withChat);
      withProgress.updatedAt = nowIso();
      await this.deps.store.saveRoom(withProgress);
      return withProgress;
    });
  }
}

import { z } from "zod";

/* -------------------------------------------------------------------------- */
/*  Primitive domain vocabulary                                                */
/* -------------------------------------------------------------------------- */

export const currencySchema = z.enum(["INR", "USD", "EUR", "GBP"]);
export type Currency = z.infer<typeof currencySchema>;

export const CURRENCY_SYMBOL: Record<Currency, string> = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
};

export const participantStatusSchema = z.enum(["active", "dropped", "replacement"]);
export type ParticipantStatus = z.infer<typeof participantStatusSchema>;

export const roomStatusSchema = z.enum(["lobby", "drawn", "archived"]);
export type RoomStatus = z.infer<typeof roomStatusSchema>;

export const parcelStatusSchema = z.enum(["matched", "ordered", "shipped", "delivered"]);
export type ParcelStatus = z.infer<typeof parcelStatusSchema>;

export const exclusionTypeSchema = z.enum(["mutual", "one-way"]);
export type ExclusionType = z.infer<typeof exclusionTypeSchema>;

export const PARCEL_STEPS: ParcelStatus[] = ["matched", "ordered", "shipped", "delivered"];

/* -------------------------------------------------------------------------- */
/*  Private participant data                                                   */
/* -------------------------------------------------------------------------- */

export const wishlistItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(120),
  url: z.string().trim().max(500).optional(),
  price: z.number().min(0).max(1_000_000),
  notes: z.string().trim().max(240).optional(),
  rank: z.number().int().min(0).default(0),
  tags: z.array(z.string().trim().max(30)).max(8).default([]),
});
export type WishlistItem = z.infer<typeof wishlistItemSchema>;

export const shippingAddressSchema = z.object({
  line1: z.string().trim().min(3).max(160),
  line2: z.string().trim().max(160).optional(),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().max(60).optional(),
  postalCode: z.string().trim().min(3).max(16),
  country: z.string().trim().min(2).max(60).default("India"),
  phone: z.string().trim().max(24).optional(),
});
export type ShippingAddress = z.infer<typeof shippingAddressSchema>;

export const participantSchema = z.object({
  id: z.string().min(1),
  roomId: z.string().min(1),
  name: z.string().trim().min(2).max(40),
  city: z.string().trim().min(2).max(60),
  email: z.string().trim().email().optional(),
  avatar: z.string().max(12).default("🎁"),
  isHost: z.boolean().default(false),
  status: participantStatusSchema.default("active"),
  joinedAt: z.string(),
  wishlist: z.array(wishlistItemSchema).max(24).default([]),
  shipping: shippingAddressSchema.nullable().default(null),
  dislikes: z.string().trim().max(280).default(""),
  allergies: z.string().trim().max(280).default(""),
  sizes: z.string().trim().max(160).default(""),
  interests: z.array(z.string().trim().max(30)).max(10).default([]),
  cognitoSub: z.string().optional(),
  droppedAt: z.string().optional(),
  dropReason: z.string().max(200).optional(),
  replacedBy: z.string().optional(),
  /** The dropped person's original neighbours, kept so a later replacement
   *  can be spliced back into the same gap: formerSanta → R → formerGiftee. */
  formerSantaId: z.string().optional(),
  formerGifteeId: z.string().optional(),
});
export type Participant = z.infer<typeof participantSchema>;

export const publicParticipantSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  avatar: z.string(),
  isHost: z.boolean(),
  status: participantStatusSchema,
  joinedAt: z.string(),
  hasWishlist: z.boolean(),
  wishlistItemCount: z.number().int().min(0),
  hasShippingAddress: z.boolean(),
  /** Set on replacements so the host can see which gap they filled. */
  replacedParticipantId: z.string().optional(),
  replacedParticipantName: z.string().optional(),
});
export type PublicParticipant = z.infer<typeof publicParticipantSchema>;

/**
 * The only projection of a participant that may ever leave the server for
 * another room member. Wishlists, addresses, sizes, dislikes and allergies are
 * deliberately absent.
 */
export function toPublicParticipant(p: Participant): PublicParticipant {
  return {
    id: p.id,
    name: p.name,
    city: p.city,
    avatar: p.avatar,
    isHost: p.isHost,
    status: p.status,
    joinedAt: p.joinedAt,
    hasWishlist: p.wishlist.length > 0,
    wishlistItemCount: p.wishlist.length,
    hasShippingAddress: Boolean(p.shipping),
  };
}

/* -------------------------------------------------------------------------- */
/*  Rules, assignments, chat, notifications, audit                             */
/* -------------------------------------------------------------------------- */

export const exclusionRuleSchema = z.object({
  id: z.string().min(1),
  aId: z.string().min(1),
  bId: z.string().min(1),
  type: exclusionTypeSchema,
  createdAt: z.string(),
  createdBy: z.string().min(1),
});
export type ExclusionRule = z.infer<typeof exclusionRuleSchema>;

export const assignmentEdgeSchema = z.object({
  id: z.string().min(1),
  santaId: z.string().min(1),
  gifteeId: z.string().min(1),
  threadId: z.string().min(1),
  createdAt: z.string(),
  revealedAt: z.string().optional(),
  parcelStatus: parcelStatusSchema.default("matched"),
  parcelUpdatedAt: z.string().optional(),
});
export type AssignmentEdge = z.infer<typeof assignmentEdgeSchema>;

export const chatThreadSchema = z.object({
  id: z.string().min(1),
  santaId: z.string().min(1),
  gifteeId: z.string().min(1),
  createdAt: z.string(),
  archivedAt: z.string().optional(),
});
export type ChatThread = z.infer<typeof chatThreadSchema>;

export const elfMessageSchema = z.object({
  id: z.string().min(1),
  threadId: z.string().min(1),
  senderId: z.string().min(1),
  body: z.string().min(1).max(1000),
  createdAt: z.string(),
  readBy: z.array(z.string()).default([]),
});
export type ElfMessage = z.infer<typeof elfMessageSchema>;

export const notificationStatusSchema = z.enum(["queued", "sent", "captured", "failed"]);
export type NotificationStatus = z.infer<typeof notificationStatusSchema>;

export const notificationRecordSchema = z.object({
  id: z.string().min(1),
  participantId: z.string().min(1),
  channel: z.enum(["email", "in-app"]).default("email"),
  to: z.string().min(1),
  subject: z.string().min(1),
  body: z.string().min(1),
  template: z.string().min(1),
  status: notificationStatusSchema.default("queued"),
  provider: z.enum(["ses", "outbox"]).default("outbox"),
  createdAt: z.string(),
  dedupeKey: z.string().optional(),
  meta: z.record(z.string(), z.string()).optional(),
});
export type NotificationRecord = z.infer<typeof notificationRecordSchema>;

export const auditVisibilitySchema = z.enum(["room", "host", "private"]);
export const auditEventSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  message: z.string().min(1),
  createdAt: z.string(),
  actorId: z.string().optional(),
  visibility: auditVisibilitySchema.default("room"),
  audience: z.array(z.string()).optional(),
});
export type AuditEvent = z.infer<typeof auditEventSchema>;

export const drawMetaSchema = z.object({
  runAt: z.string(),
  runBy: z.string(),
  algorithm: z.string(),
  avoidMutualPairs: z.boolean().default(false),
  edgeCount: z.number().int().min(0),
  retainedEdges: z.number().int().min(0).optional(),
  mode: z.enum(["fresh", "repair", "splice"]).default("fresh"),
  lastRepairAt: z.string().optional(),
  lastRepairMode: z.enum(["splice", "repair"]).optional(),
  lastRepairRetained: z.number().int().min(0).optional(),
});
export type DrawMeta = z.infer<typeof drawMetaSchema>;

export const roomSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(4).max(12),
  name: z.string().min(1),
  hostId: z.string().min(1),
  currency: currencySchema.default("INR"),
  budgetCap: z.number().positive(),
  shippingDeadline: z.string(),
  status: roomStatusSchema.default("lobby"),
  createdAt: z.string(),
  updatedAt: z.string(),
  participants: z.array(participantSchema).default([]),
  exclusions: z.array(exclusionRuleSchema).default([]),
  edges: z.array(assignmentEdgeSchema).default([]),
  draw: drawMetaSchema.nullable().default(null),
  chatThreads: z.array(chatThreadSchema).default([]),
  messages: z.array(elfMessageSchema).default([]),
  notifications: z.array(notificationRecordSchema).default([]),
  audit: z.array(auditEventSchema).default([]),
  version: z.number().int().min(1).default(1),
});
export type Room = z.infer<typeof roomSchema>;

/* -------------------------------------------------------------------------- */
/*  Request input schemas                                                      */
/* -------------------------------------------------------------------------- */

export const createRoomInputSchema = z.object({
  name: z.string().trim().min(3).max(60),
  hostName: z.string().trim().min(2).max(40),
  city: z.string().trim().min(2).max(60),
  email: z.string().trim().email().optional(),
  currency: currencySchema.default("INR"),
  budgetCap: z.number().positive().max(1_000_000),
  shippingDeadline: z.string().datetime({ offset: true }),
  avatar: z.string().trim().max(12).optional(),
});
export type CreateRoomInput = z.infer<typeof createRoomInputSchema>;

export const joinRoomInputSchema = z.object({
  name: z.string().trim().min(2).max(40),
  city: z.string().trim().min(2).max(60),
  email: z.string().trim().email().optional(),
  avatar: z.string().trim().max(12).optional(),
});
export type JoinRoomInput = z.infer<typeof joinRoomInputSchema>;

export const wishlistItemInputSchema = wishlistItemSchema
  .omit({ id: true, rank: true })
  .extend({
    id: z.string().min(1).optional(),
    rank: z.number().int().min(0).optional(),
  });
export type WishlistItemInput = z.infer<typeof wishlistItemInputSchema>;

export const wishlistUpdateSchema = z.object({
  items: z.array(wishlistItemInputSchema).max(24),
  dislikes: z.string().trim().max(280).default(""),
  allergies: z.string().trim().max(280).default(""),
  sizes: z.string().trim().max(160).default(""),
  interests: z.array(z.string().trim().max(30)).max(10).default([]),
});
export type WishlistUpdate = z.infer<typeof wishlistUpdateSchema>;

export const shippingUpdateSchema = shippingAddressSchema;
export type ShippingUpdate = z.infer<typeof shippingUpdateSchema>;

export const exclusionInputSchema = z
  .object({
    aId: z.string().min(1),
    bId: z.string().min(1),
    type: exclusionTypeSchema.default("mutual"),
  })
  .refine((v) => v.aId !== v.bId, { message: "An exclusion needs two different people." });
export type ExclusionInput = z.infer<typeof exclusionInputSchema>;

export const drawInputSchema = z.object({
  avoidMutualPairs: z.boolean().default(false),
});
export type DrawInput = z.infer<typeof drawInputSchema>;

export const dropoutInputSchema = z.object({
  participantId: z.string().min(1).optional(),
  reason: z.string().trim().max(200).optional(),
});
export type DropoutInput = z.infer<typeof dropoutInputSchema>;

export const replacementInputSchema = z.object({
  droppedParticipantId: z.string().min(1),
  name: z.string().trim().min(2).max(40),
  city: z.string().trim().min(2).max(60),
  email: z.string().trim().email().optional(),
  avatar: z.string().trim().max(12).optional(),
});
export type ReplacementInput = z.infer<typeof replacementInputSchema>;

export const parcelUpdateSchema = z.object({
  status: parcelStatusSchema,
});
export type ParcelUpdate = z.infer<typeof parcelUpdateSchema>;

export const elfMessageInputSchema = z.object({
  body: z.string().trim().min(1).max(1000),
});
export type ElfMessageInput = z.infer<typeof elfMessageInputSchema>;

export const giftIdeasInputSchema = z.object({
  excludeTitles: z.array(z.string().trim().min(1).max(120)).max(60).optional(),
});
export type GiftIdeasInput = z.infer<typeof giftIdeasInputSchema>;

export const giftIdeaSchema = z.object({
  title: z.string().min(1),
  rationale: z.string().min(1),
  estimatedPrice: z.number().min(0),
  tags: z.array(z.string()).default([]),
  source: z.enum(["bedrock", "gemini", "offline"]).default("offline"),
});
export type GiftIdea = z.infer<typeof giftIdeaSchema>;

export const giftIdeasResultSchema = z.object({
  ideas: z.array(giftIdeaSchema),
  source: z.enum(["bedrock", "gemini", "offline"]),
  budgetCap: z.number(),
  currency: currencySchema,
  note: z.string().optional(),
});
export type GiftIdeasResult = z.infer<typeof giftIdeasResultSchema>;

/* -------------------------------------------------------------------------- */
/*  Small helpers shared by API + app                                          */
/* -------------------------------------------------------------------------- */

export function nowIso(): string {
  return new Date().toISOString();
}

let idCounter = 0;
export function makeId(prefix: string): string {
  const cryptoApi = globalThis.crypto as Crypto | undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return `${prefix}_${cryptoApi.randomUUID().replace(/-/g, "").slice(0, 16)}`;
  }
  idCounter = (idCounter + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}${idCounter.toString(36)}${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
}

export function formatMoney(amount: number, currency: Currency): string {
  const symbol = CURRENCY_SYMBOL[currency];
  const rounded = Math.round(amount * 100) / 100;
  const text = Number.isInteger(rounded)
    ? rounded.toLocaleString("en-IN")
    : rounded.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${symbol}${text}`;
}

/** Deterministic, opaque pair key used only for internal bookkeeping. */
export function pairKey(aId: string, bId: string): string {
  return [aId, bId].sort().join("::");
}

export function isThreadParticipant(thread: ChatThread, participantId: string): boolean {
  return thread.santaId === participantId || thread.gifteeId === participantId;
}

export function findAssignment(edges: AssignmentEdge[], santaId: string): AssignmentEdge | undefined {
  return edges.find((edge) => edge.santaId === santaId);
}

export function findIncomingAssignment(
  edges: AssignmentEdge[],
  gifteeId: string,
): AssignmentEdge | undefined {
  return edges.find((edge) => edge.gifteeId === gifteeId);
}

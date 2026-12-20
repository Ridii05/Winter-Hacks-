import type { FeasibilityDiagnostics } from "./matching";
import type {
  Currency,
  ExclusionType,
  GiftIdeasResult,
  NotificationRecord,
  ParcelStatus,
  ParticipantStatus,
  PublicParticipant,
  ShippingAddress,
  WishlistItem,
} from "./types";

/* -------------------------------------------------------------------------- */
/*  DTOs shared between the API and the Expo app                               */
/* -------------------------------------------------------------------------- */

export interface ViewerInfo {
  participantId: string;
  name: string;
  city: string;
  avatar: string;
  isHost: boolean;
  status: ParticipantStatus;
  hasWishlist: boolean;
  hasShippingAddress: boolean;
}

export interface DrawSummary {
  status: "not-run" | "complete";
  runAt?: string;
  edgeCount: number;
  algorithm?: string;
  mode?: string;
  avoidMutualPairs?: boolean;
  lastRepairAt?: string;
  lastRepairMode?: "splice" | "repair";
  lastRepairRetained?: number;
}

export interface ExclusionView {
  id: string;
  aId: string;
  bId: string;
  aName: string;
  bName: string;
  type: ExclusionType;
  createdAt: string;
}

export interface AuditView {
  id: string;
  type: string;
  message: string;
  createdAt: string;
  actorName?: string;
  visibility: "room" | "host" | "private";
}

export interface RoomProgress {
  activeCount: number;
  matchedCount: number;
  revealedCount: number;
  droppedCount: number;
  replacementCount: number;
  giftsInMotion: number;
  giftsDelivered: number;
}

export interface IncomingGiftView {
  status: ParcelStatus;
  updatedAt?: string;
}

export interface RoomSummary {
  room: {
    code: string;
    name: string;
    currency: Currency;
    budgetCap: number;
    shippingDeadline: string;
    status: "lobby" | "drawn" | "archived";
    hostId: string;
    createdAt: string;
    updatedAt: string;
  };
  viewer: ViewerInfo;
  participants: PublicParticipant[];
  /** Full rules are only returned to the host. Other members get the count. */
  exclusions: ExclusionView[];
  exclusionCount: number;
  draw: DrawSummary;
  progress: RoomProgress;
  /** Anonymous status of the gift coming to the caller. */
  incomingGift: IncomingGiftView | null;
  audit: AuditView[];
}

export interface WishlistView {
  participantId: string;
  items: WishlistItem[];
  dislikes: string;
  allergies: string;
  sizes: string;
  interests: string[];
  budgetCap: number;
  currency: Currency;
}

export interface ShippingView {
  participantId: string;
  shipping: ShippingAddress | null;
}

export interface MatchGifteeView {
  id: string;
  name: string;
  city: string;
  avatar: string;
  status: ParticipantStatus;
  wishlist: WishlistItem[];
  dislikes: string;
  allergies: string;
  sizes: string;
  interests: string[];
  shipping: ShippingAddress | null;
}

export interface MatchEdgeView {
  createdAt: string;
  revealedAt?: string;
  parcelStatus: ParcelStatus;
  parcelUpdatedAt?: string;
  threadId: string;
}

export interface MatchView {
  hasMatch: boolean;
  revealed: boolean;
  currency: Currency;
  budgetCap: number;
  shippingDeadline: string;
  /** Null until the caller taps Reveal. Never populated for anyone but the Santa. */
  giftee: MatchGifteeView | null;
  edge: MatchEdgeView | null;
}

export interface RevealResponse {
  match: MatchView;
}

export interface ParcelUpdateResponse {
  match: MatchView;
}

export interface ChatCounterpartView {
  label: string;
  avatar: string;
  city?: string;
}

export interface ChatLastMessageView {
  preview: string;
  createdAt: string;
  fromMe: boolean;
}

export interface ChatThreadView {
  id: string;
  role: "santa" | "giftee";
  counterpart: ChatCounterpartView;
  lastMessage: ChatLastMessageView | null;
  unreadCount: number;
  createdAt: string;
}

export interface ChatMessageView {
  id: string;
  body: string;
  createdAt: string;
  fromMe: boolean;
  label: string;
  avatar: string;
}

export interface ChatThreadDetail {
  thread: ChatThreadView;
  messages: ChatMessageView[];
}

export interface DrawResultView {
  ok: true;
  edgeCount: number;
  draw: DrawSummary;
  diagnostics: FeasibilityDiagnostics;
}

export interface ExclusionMutationResult {
  exclusion?: ExclusionView;
  removedId?: string;
  exclusionCount: number;
  feasibility: FeasibilityDiagnostics;
}

export interface DropoutResultView {
  status: "ok";
  droppedParticipantId: string;
  mode: "splice" | "repair" | "none";
  activeCount: number;
  matchedCount: number;
  /** True only when the caller's own assignment changed. */
  yourMatchUpdated: boolean;
}

export interface ReplacementResultView {
  replacement: PublicParticipant;
  mode: "splice" | "repair" | "none";
  activeCount: number;
  matchedCount: number;
}

export interface ReminderResultView {
  sent: number;
  skipped: number;
}

export interface NotificationListView {
  notifications: NotificationRecord[];
}

export interface HealthView {
  ok: true;
  service: string;
  mode: "local" | "dynamo";
  storage: "local" | "dynamo";
  ai: "bedrock" | "gemini" | "offline";
  time: string;
}

export type { GiftIdeasResult };

import type {
  CreateRoomInput,
  DrawInput,
  DrawResultView,
  DropoutInput,
  DropoutResultView,
  ExclusionInput,
  ExclusionMutationResult,
  FeasibilityDiagnostics,
  GiftIdeasResult,
  HealthView,
  JoinRoomInput,
  MatchView,
  NotificationRecord,
  ParcelStatus,
  PublicParticipant,
  ReminderResultView,
  ReplacementInput,
  ReplacementResultView,
  RevealResponse,
  RoomSummary,
  ShippingAddress,
  ShippingUpdate,
  ShippingView,
  WishlistUpdate,
  WishlistView,
} from "@secret-santa/core";
import { apiRequest } from "./api";

export interface AuthPayload {
  token: string;
  roomCode: string;
  participant: PublicParticipant;
  summary: RoomSummary;
}

export interface DemoLaunchPayload extends AuthPayload {
  personas: PublicParticipant[];
}

export interface DemoPersonasPayload {
  roomCode: string;
  participants: PublicParticipant[];
  demoAuthEnabled: boolean;
}

const enc = encodeURIComponent;

export const api = {
  health: () => apiRequest<HealthView>("/api/health"),

  createRoom: (input: CreateRoomInput) =>
    apiRequest<AuthPayload>("/api/rooms", { method: "POST", body: input }),

  joinRoom: (code: string, input: JoinRoomInput) =>
    apiRequest<AuthPayload>(`/api/rooms/${enc(code)}/join`, { method: "POST", body: input }),

  demoPersonas: (roomCode: string) =>
    apiRequest<DemoPersonasPayload>(`/api/demo/personas?roomCode=${enc(roomCode)}`),

  demoAuth: (roomCode: string, participantId: string) =>
    apiRequest<AuthPayload>("/api/auth/demo", {
      method: "POST",
      body: { roomCode, participantId },
    }),

  launchDemo: () => apiRequest<DemoLaunchPayload>("/api/demo/launch", { method: "POST" }),

  resetDemo: () => apiRequest<DemoLaunchPayload>("/api/demo/reset", { method: "POST" }),

  /* ------------------------------- room data ------------------------------ */

  summary: (token: string, code: string) =>
    apiRequest<RoomSummary>(`/api/rooms/${enc(code)}`, { token }),

  wishlist: (token: string, code: string) =>
    apiRequest<WishlistView>(`/api/rooms/${enc(code)}/wishlist`, { token }),

  saveWishlist: (token: string, code: string, input: WishlistUpdate) =>
    apiRequest<WishlistView>(`/api/rooms/${enc(code)}/wishlist`, {
      method: "PUT",
      token,
      body: input,
    }),

  shipping: (token: string, code: string) =>
    apiRequest<ShippingView>(`/api/rooms/${enc(code)}/shipping`, { token }),

  saveShipping: (token: string, code: string, input: ShippingUpdate) =>
    apiRequest<ShippingView>(`/api/rooms/${enc(code)}/shipping`, {
      method: "PUT",
      token,
      body: input,
    }),

  /* --------------------------------- match -------------------------------- */

  match: (token: string, code: string) =>
    apiRequest<MatchView>(`/api/rooms/${enc(code)}/match`, { token }),

  reveal: (token: string, code: string) =>
    apiRequest<RevealResponse>(`/api/rooms/${enc(code)}/match/reveal`, {
      method: "POST",
      token,
    }),

  updateParcel: (token: string, code: string, status: ParcelStatus) =>
    apiRequest<MatchView>(`/api/rooms/${enc(code)}/match/parcel`, {
      method: "PATCH",
      token,
      body: { status },
    }),

  giftIdeas: (token: string, code: string, excludeTitles: string[] = []) =>
    apiRequest<GiftIdeasResult>(`/api/rooms/${enc(code)}/ai/gift-ideas`, {
      method: "POST",
      token,
      body: excludeTitles.length > 0 ? { excludeTitles } : {},
    }),

  /* ------------------------------ host controls --------------------------- */

  feasibility: (token: string, code: string) =>
    apiRequest<FeasibilityDiagnostics>(`/api/rooms/${enc(code)}/feasibility`, { token }),

  addExclusion: (token: string, code: string, input: ExclusionInput) =>
    apiRequest<ExclusionMutationResult>(`/api/rooms/${enc(code)}/exclusions`, {
      method: "POST",
      token,
      body: input,
    }),

  removeExclusion: (token: string, code: string, ruleId: string) =>
    apiRequest<ExclusionMutationResult>(`/api/rooms/${enc(code)}/exclusions/${enc(ruleId)}`, {
      method: "DELETE",
      token,
    }),

  runDraw: (token: string, code: string, input: DrawInput = { avoidMutualPairs: false }) =>
    apiRequest<DrawResultView>(`/api/rooms/${enc(code)}/draw`, {
      method: "POST",
      token,
      body: input,
    }),

  dropout: (token: string, code: string, input: DropoutInput) =>
    apiRequest<DropoutResultView>(`/api/rooms/${enc(code)}/dropout`, {
      method: "POST",
      token,
      body: input,
    }),

  replacement: (token: string, code: string, input: ReplacementInput) =>
    apiRequest<ReplacementResultView>(`/api/rooms/${enc(code)}/replacement`, {
      method: "POST",
      token,
      body: input,
    }),

  reminders: (token: string, code: string) =>
    apiRequest<ReminderResultView>(`/api/rooms/${enc(code)}/reminders`, {
      method: "POST",
      token,
    }),

  /* ---------------------------------- chat -------------------------------- */

  threads: (token: string, code: string) =>
    apiRequest<{ threads: import("@secret-santa/core").ChatThreadView[] }>(
      `/api/rooms/${enc(code)}/chat/threads`,
      { token },
    ),

  threadMessages: (token: string, code: string, threadId: string) =>
    apiRequest<import("@secret-santa/core").ChatThreadDetail>(
      `/api/rooms/${enc(code)}/chat/threads/${enc(threadId)}/messages`,
      { token },
    ),

  sendMessage: (token: string, code: string, threadId: string, body: string) =>
    apiRequest<import("@secret-santa/core").ChatThreadDetail>(
      `/api/rooms/${enc(code)}/chat/threads/${enc(threadId)}/messages`,
      { method: "POST", token, body: { body } },
    ),

  /* ----------------------------- notifications ---------------------------- */

  notifications: (token: string, code: string) =>
    apiRequest<{ notifications: NotificationRecord[] }>(
      `/api/rooms/${enc(code)}/notifications`,
      { token },
    ),
};

export type { ShippingAddress };

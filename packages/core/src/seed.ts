import type {
  AuditEvent,
  ChatThread,
  ElfMessage,
  ExclusionRule,
  Participant,
  Room,
  WishlistItem,
} from "./types";
import { makeId, nowIso } from "./types";

const DEMO_DOMAIN = "winter26.demo";

function item(
  id: string,
  title: string,
  price: number,
  rank: number,
  tags: string[],
  notes?: string,
): WishlistItem {
  return { id, title, price, rank, tags, ...(notes ? { notes } : {}) };
}

interface DemoPerson {
  id: string;
  name: string;
  city: string;
  avatar: string;
  isHost?: boolean;
  wishlist: WishlistItem[];
  line1: string;
  state: string;
  postalCode: string;
  dislikes: string;
  allergies?: string;
  sizes: string;
  interests: string[];
}

const PEOPLE: DemoPerson[] = [
  {
    id: "p_priya",
    name: "Priya",
    city: "Bengaluru",
    avatar: "🪴",
    isHost: true,
    wishlist: [
      item("w_priya_1", "Pour-over coffee dripper", 899, 0, ["coffee", "home"], "Glass or ceramic, 1–2 cup size"),
      item("w_priya_2", "Desk plant", 450, 1, ["plants", "desk"], "Low-light friendly, please"),
    ],
    line1: "14 Indiranagar 2nd Stage",
    state: "Karnataka",
    postalCode: "560038",
    dislikes: "No scented candles",
    sizes: "Women's M · Shoe 7",
    interests: ["coffee", "plants", "pottery"],
  },
  {
    id: "p_dev",
    name: "Dev",
    city: "Delhi",
    avatar: "🎧",
    wishlist: [
      item("w_dev_1", "Thermal travel mug", 799, 0, ["commute", "coffee"], "Leak-proof lid, 500ml"),
      item("w_dev_2", "Coding stickers", 299, 1, ["tech", "fun"], "For a very boring laptop lid"),
    ],
    line1: "Flat 3B, Hauz Khas Village",
    state: "Delhi",
    postalCode: "110016",
    dislikes: "No noisy gadgets",
    allergies: "Peanut allergy",
    sizes: "Unisex M",
    interests: ["coding", "coffee", "travel"],
  },
  {
    id: "p_neha",
    name: "Neha",
    city: "Mumbai",
    avatar: "📚",
    wishlist: [
      item("w_neha_1", "Knit beanie", 599, 0, ["winter", "style"], "Cream or moss green"),
      item("w_neha_2", "Mystery paperback", 349, 1, ["books", "mystery"], "Already owns Atomic Habits"),
    ],
    line1: "7 Bandra West, Turner Road",
    state: "Maharashtra",
    postalCode: "400050",
    dislikes: "Already owns Atomic Habits",
    sizes: "Women's S",
    interests: ["books", "mystery", "knitting"],
  },
  {
    id: "p_omar",
    name: "Omar",
    city: "Pune",
    avatar: "⌨️",
    wishlist: [
      item("w_omar_1", "Mechanical keycap set", 950, 0, ["tech", "keyboard"], "Cherry profile, muted colours"),
      item("w_omar_2", "Green tea sampler", 499, 1, ["tea", "cozy"], "Loose leaf, no added flavours"),
    ],
    line1: "22 Koregaon Park, Lane 6",
    state: "Maharashtra",
    postalCode: "411001",
    dislikes: "No dairy chocolates",
    allergies: "Lactose intolerant",
    sizes: "Men's L",
    interests: ["keyboards", "tea", "indie games"],
  },
  {
    id: "p_ananya",
    name: "Ananya",
    city: "Hyderabad",
    avatar: "🎨",
    wishlist: [
      item("w_ananya_1", "Sketchbook", 399, 0, ["art", "stationery"], "A5, thick unruled pages"),
      item("w_ananya_2", "Fine-liner pens", 549, 1, ["art", "pens"], "Archival ink, 0.3mm"),
    ],
    line1: "9 Jubilee Hills, Road No. 36",
    state: "Telangana",
    postalCode: "500033",
    dislikes: "Vegan only",
    sizes: "Unisex S",
    interests: ["art", "illustration", "stationery"],
  },
  {
    id: "p_rohan",
    name: "Rohan",
    city: "Jaipur",
    avatar: "🎲",
    wishlist: [
      item("w_rohan_1", "Wool socks", 499, 0, ["winter", "cozy"], "Unisex, thick knit"),
      item("w_rohan_2", "Indie board game", 999, 1, ["games", "fun"], "Small-box, 2–4 players"),
    ],
    line1: "5 C-Scheme, Ashok Marg",
    state: "Rajasthan",
    postalCode: "302001",
    dislikes: "No mugs",
    sizes: "Men's M · Shoe 9",
    interests: ["board games", "socks", "indie music"],
  },
];

function buildParticipant(person: DemoPerson, roomId: string, joinedAt: string): Participant {
  return {
    id: person.id,
    roomId,
    name: person.name,
    city: person.city,
    email: `${person.name.toLowerCase()}@${DEMO_DOMAIN}`,
    avatar: person.avatar,
    isHost: Boolean(person.isHost),
    status: "active",
    joinedAt,
    wishlist: person.wishlist,
    shipping: {
      line1: person.line1,
      city: person.city,
      state: person.state,
      postalCode: person.postalCode,
      country: "India",
      phone: "+91 90000 00000",
    },
    dislikes: person.dislikes,
    allergies: person.allergies ?? "",
    sizes: person.sizes,
    interests: person.interests,
  };
}

/**
 * WINTER26 — the six-friend cross-city scenario from the brief.
 * Seeded in the lobby so the draw can be demonstrated live.
 */
export function buildDemoRoom(now: Date = new Date()): Room {
  const createdAt = now.toISOString();
  const deadline = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString();
  const roomId = "room_winter26";

  const participants = PEOPLE.map((person, index) =>
    buildParticipant(person, roomId, new Date(now.getTime() + index * 60_000).toISOString()),
  );

  const exclusions: ExclusionRule[] = [
    {
      id: "ex_priya_omar",
      aId: "p_priya",
      bId: "p_omar",
      type: "mutual",
      createdAt,
      createdBy: "p_priya",
    },
    {
      id: "ex_neha_rohan",
      aId: "p_neha",
      bId: "p_rohan",
      type: "mutual",
      createdAt,
      createdBy: "p_priya",
    },
  ];

  const audit: AuditEvent[] = [
    {
      id: "aud_seed_room",
      type: "room.created",
      message: "Priya created the room with a ₹1,000 budget and a 3-day shipping window.",
      createdAt,
      actorId: "p_priya",
      visibility: "room",
    },
    ...participants.map<AuditEvent>((participant, index) => ({
      id: `aud_seed_join_${participant.id}`,
      type: "participant.joined",
      message: `${participant.name} joined from ${participant.city}.`,
      createdAt: new Date(now.getTime() + index * 60_000 + 30_000).toISOString(),
      actorId: participant.id,
      visibility: "room",
    })),
    {
      id: "aud_seed_ex_1",
      type: "exclusion.added",
      message: "An off-limits rule was added between two participants.",
      createdAt,
      actorId: "p_priya",
      visibility: "room",
    },
    {
      id: "aud_seed_ex_2",
      type: "exclusion.added",
      message: "An off-limits rule was added between two participants.",
      createdAt,
      actorId: "p_priya",
      visibility: "room",
    },
    {
      id: "aud_seed_vault",
      type: "vault.sealed",
      message: "All shipping addresses are sealed in the vault until a match is revealed.",
      createdAt,
      actorId: "p_priya",
      visibility: "room",
    },
  ];

  return {
    id: roomId,
    code: "WINTER26",
    name: "College Crew Winter '26",
    hostId: "p_priya",
    currency: "INR",
    budgetCap: 1000,
    shippingDeadline: deadline,
    status: "lobby",
    createdAt,
    updatedAt: createdAt,
    participants,
    exclusions,
    edges: [],
    draw: null,
    chatThreads: [],
    messages: [],
    notifications: [],
    audit,
    version: 1,
  };
}

/**
 * Adds the demo Elf Chat conversation between Dev (Santa) and Neha (giftee)
 * once the deterministic draw has produced that edge. Safe to call twice.
 */
export function seedDemoConversation(room: Room): Room {
  const edge = room.edges.find((e) => e.santaId === "p_dev" && e.gifteeId === "p_neha");
  if (!edge) return room;
  if (room.chatThreads.some((t) => t.id === edge.threadId)) return room;

  const seededAt = Date.now();
  const createdAt = nowIso();
  const minutesAgo = (minutes: number) => new Date(seededAt - minutes * 60_000).toISOString();
  const thread: ChatThread = {
    id: edge.threadId,
    santaId: "p_dev",
    gifteeId: "p_neha",
    createdAt: minutesAgo(12),
  };

  const messages: ElfMessage[] = [
    {
      id: makeId("msg"),
      threadId: thread.id,
      senderId: "p_dev",
      body:
        "Hi! Your Secret Santa here 🎅 I'm hunting for a mystery paperback under ₹1,000. Which Agatha Christie books have you already read?",
      createdAt: minutesAgo(10),
      readBy: ["p_dev", "p_neha"],
    },
    {
      id: makeId("msg"),
      threadId: thread.id,
      senderId: "p_neha",
      body:
        "Ah, hello mystery Santa! I've read Murder on the Orient Express and And Then There Were None. A locked-room puzzle would be lovely.",
      createdAt: minutesAgo(7),
      readBy: ["p_dev", "p_neha"],
    },
    {
      id: makeId("msg"),
      threadId: thread.id,
      senderId: "p_dev",
      body: "Perfect — locked-room it is. Stay cozy, Mumbai ❄️",
      createdAt: minutesAgo(4),
      readBy: ["p_dev"],
    },
  ];

  return {
    ...room,
    chatThreads: [...room.chatThreads, thread],
    messages: [...room.messages, ...messages],
    updatedAt: nowIso(),
    version: room.version + 1,
  };
}

/** A couple of gifts already in motion, so the demo has a lived-in feel. */
export function seedDemoProgress(room: Room): Room {
  const now = nowIso();
  const edges = room.edges.map((edge) => {
    if (edge.santaId === "p_ananya") {
      return { ...edge, parcelStatus: "ordered" as const, parcelUpdatedAt: now };
    }
    if (edge.santaId === "p_rohan") {
      return { ...edge, parcelStatus: "shipped" as const, parcelUpdatedAt: now };
    }
    return edge;
  });
  return { ...room, edges, updatedAt: now };
}

export const DEMO_PARTICIPANT_IDS = PEOPLE.map((p) => p.id);
export const DEMO_ROOM_CODE = "WINTER26";

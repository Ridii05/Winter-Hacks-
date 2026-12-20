import {
  formatMoney,
  giftIdeaSchema,
  type Currency,
  type GiftIdea,
  type GiftIdeasResult,
  type WishlistItem,
} from "@secret-santa/core";
import { signedAwsFetch, type AwsCredentials } from "../lib/sigv4";

export interface ConciergeInput {
  gifteeId: string;
  gifteeName: string;
  city: string;
  wishlist: WishlistItem[];
  dislikes: string;
  allergies: string;
  sizes: string;
  interests: string[];
  budgetCap: number;
  currency: Currency;
  excludeTitles?: string[];
}

export interface ConciergeConfig {
  bedrockEnabled: boolean;
  bedrockModelId: string;
  region: string;
  awsCredentials?: AwsCredentials;
  geminiApiKey?: string;
  geminiModel: string;
}

interface CatalogIdea {
  title: string;
  rationale: string;
  basePriceInr: number;
  keywords: string[];
  tags: string[];
}

const CURRENCY_FACTOR: Record<Currency, number> = {
  INR: 1,
  USD: 1 / 83,
  EUR: 1 / 90,
  GBP: 1 / 105,
};

const CATALOG: CatalogIdea[] = [
  {
    title: "Single-origin pour-over coffee kit",
    rationale: "A small-batch filter coffee sampler with a reusable dripper — a quiet daily ritual.",
    basePriceInr: 880,
    keywords: ["coffee", "home", "desk", "tea"],
    tags: ["coffee", "cozy", "vegan"],
  },
  {
    title: "Self-watering ceramic planter",
    rationale: "Keeps a desk plant happy through busy weeks and looks lovely on a work-from-home shelf.",
    basePriceInr: 799,
    keywords: ["plants", "desk", "home"],
    tags: ["plants", "desk", "vegan"],
  },
  {
    title: "Curated mystery paperback bundle",
    rationale: "Two locked-room mysteries from independent bookstores — perfect for a long winter evening.",
    basePriceInr: 849,
    keywords: ["books", "mystery", "reading", "paperback"],
    tags: ["books", "mystery", "vegan"],
  },
  {
    title: "Fine-liner and sketchbook artist set",
    rationale: "Archival fine-liners with a thick, unruled sketchbook for daily drawing practice.",
    basePriceInr: 899,
    keywords: ["art", "sketch", "drawing", "stationery", "pens", "illustration"],
    tags: ["art", "stationery", "vegan"],
  },
  {
    title: "Loose-leaf green tea flight",
    rationale: "Four single-estate green teas with a bamboo infuser — warming and caffeine-light.",
    basePriceInr: 699,
    keywords: ["tea", "cozy", "home"],
    tags: ["tea", "cozy", "vegan"],
  },
  {
    title: "Artisan keycap + felt desk mat bundle",
    rationale: "A playful artisan keycap and a soft felt desk mat — small upgrades for long coding sessions.",
    basePriceInr: 950,
    keywords: ["keyboard", "keyboards", "tech", "coding", "desk", "games"],
    tags: ["tech", "keyboard", "desk"],
  },
  {
    title: "Merino wool beanie and sock gift set",
    rationale: "Cosy, breathable winter essentials in a reusable tin — ideal for cold commutes.",
    basePriceInr: 950,
    keywords: ["winter", "cozy", "socks", "beanie", "style", "knitting"],
    tags: ["winter", "cozy", "style"],
  },
  {
    title: "Compact indie card game for two to four",
    rationale: "A tiny-box indie game with big replay value — easy to carry to hostel nights.",
    basePriceInr: 899,
    keywords: ["games", "board games", "indie games", "fun"],
    tags: ["games", "fun", "vegan"],
  },
  {
    title: "Refillable travel tumbler",
    rationale: "Double-walled and leak-proof for commutes; a practical upgrade for tea or coffee lovers.",
    basePriceInr: 799,
    keywords: ["commute", "travel", "coffee", "tea"],
    tags: ["commute", "travel", "vegan"],
  },
  {
    title: "Soft cotton throw blanket",
    rationale: "A winter staple for movie nights, reading marathons, and chilly hostel rooms.",
    basePriceInr: 899,
    keywords: ["cozy", "winter", "home", "reading"],
    tags: ["cozy", "winter", "home", "vegan"],
  },
  {
    title: "Hardcover journal and gel pen set",
    rationale: "A lay-flat journal with quick-dry gel pens for notes, sketches, and travel lists.",
    basePriceInr: 649,
    keywords: ["stationery", "journal", "art", "writing", "coding"],
    tags: ["stationery", "art", "vegan"],
  },
  {
    title: "Vegan dark chocolate tasting box",
    rationale: "Single-origin dairy-free bars from a small Indian maker — a cosy treat with a clear label.",
    basePriceInr: 749,
    keywords: ["chocolate", "food", "cozy", "snack"],
    tags: ["chocolate", "food", "vegan"],
  },
  {
    title: "Hand-poured unscented soy candle",
    rationale: "A warm, unscented glow with a wooden wick — cosy without any perfume.",
    basePriceInr: 549,
    keywords: ["home", "cozy", "winter"],
    tags: ["home", "cozy", "vegan"],
  },
  {
    title: "Reusable stainless-steel mug",
    rationale: "A sturdy insulated mug for desk coffee and long train rides.",
    basePriceInr: 699,
    keywords: ["coffee", "desk", "commute"],
    tags: ["coffee", "mug", "vegan"],
  },
  {
    title: "Scratch-off world map travel poster",
    rationale: "A gold-foil map to scratch off every trip — great for someone who loves travel planning.",
    basePriceInr: 599,
    keywords: ["travel", "home", "adventure", "commute"],
    tags: ["travel", "home", "vegan"],
  },
  {
    title: "Portable board-game travel tin",
    rationale: "A magnetic mini board game that fits in a backpack — ideal for game nights anywhere.",
    basePriceInr: 849,
    keywords: ["games", "board games", "fun", "travel"],
    tags: ["games", "fun", "vegan"],
  },
];

const BANNED_STOPWORDS = new Set([
  "no",
  "not",
  "and",
  "only",
  "with",
  "without",
  "already",
  "owns",
  "own",
  "allergic",
  "allergy",
  "allergies",
  "intolerant",
  "sensitive",
  "anything",
  "things",
  "gifted",
  "the",
  "a",
  "an",
  "to",
]);

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function scalePrice(basePriceInr: number, budgetCap: number, currency: Currency): number {
  const converted = Math.max(1, Math.round(basePriceInr * CURRENCY_FACTOR[currency]));
  const capped = Math.min(converted, Math.floor(budgetCap * 0.95));
  if (currency === "INR") return Math.max(1, Math.min(budgetCap, Math.round(capped / 10) * 10));
  return Math.max(1, Math.min(budgetCap, Number(capped.toFixed(2))));
}

function parseBannedTerms(dislikes: string, allergies: string): { terms: string[]; veganOnly: boolean } {
  const raw = `${dislikes} ${allergies}`.toLowerCase();
  const veganOnly = /\bvegan\b/.test(raw);
  const terms = new Set<string>();
  for (const word of raw.split(/[^a-z]+/)) {
    if (word.length < 3 || BANNED_STOPWORDS.has(word)) continue;
    terms.add(word);
    // Match singular and plural forms ("mugs" → "mug", "candles" → "candle").
    if (word.length > 3) terms.add(word.endsWith("s") ? word.slice(0, -1) : word);
  }
  if (/\b(dairy|lactose)\b/.test(raw)) {
    ["dairy", "milk", "chocolate", "chocolates", "cheese", "butter", "ghee"].forEach((t) => terms.add(t));
  }
  if (/\bpeanuts?\b/.test(raw)) ["peanut", "peanuts", "nut", "nuts", "praline"].forEach((t) => terms.add(t));
  return { terms: [...terms], veganOnly };
}

function violates(text: string, tags: string[], terms: string[], veganOnly: boolean): boolean {
  const haystack = `${text} ${tags.join(" ")}`.toLowerCase();
  if (veganOnly && !tags.some((tag) => tag === "vegan" || tag === "vegan-friendly")) return true;
  return terms.some((term) => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(haystack);
  });
}

function buildPrompt(input: ConciergeInput): string {
  const money = formatMoney(input.budgetCap, input.currency);
  const wishlist = input.wishlist.length
    ? input.wishlist
        .map(
          (item, index) =>
            `${index + 1}. ${item.title} (~${formatMoney(item.price, input.currency)})${item.notes ? ` — ${item.notes}` : ""}`,
        )
        .join("\n")
    : "(empty — suggest thoughtful surprise gifts)";

  return [
    "You are the AI Gift Elf inside a privacy-first Secret Santa app.",
    `Suggest exactly 4 thoughtful gifts for ${input.gifteeName} from ${input.city}.`,
    `HARD BUDGET: every estimatedPrice must be a number (no currency symbol) and must be <= ${input.budgetCap} ${input.currency}. The room cap is ${money}.`,
    `Wishlist (ranked by the giftee):\n${wishlist}`,
    `Dislikes / notes: ${input.dislikes || "none"}`,
    `Allergies / dietary needs: ${input.allergies || "none"}`,
    `Sizes: ${input.sizes || "not provided"}`,
    `Interests: ${input.interests.join(", ") || "not provided"}`,
    "Respect every dislike, allergy, and dietary rule absolutely. Prefer wishlist items that fit, then complementary ideas.",
    input.excludeTitles && input.excludeTitles.length > 0
      ? `Fresh picks only — do NOT repeat these previously suggested ideas: ${input.excludeTitles.join("; ")}.`
      : "",
    "Respond with ONLY valid JSON, no markdown, in this shape:",
    '{"ideas":[{"title":"...","rationale":"one sentence, max 140 chars","estimatedPrice":123,"tags":["..."]}]}',
  ].join("\n");
}

function extractJson(raw: string): unknown {
  const cleaned = raw.replace(/```(?:json)?/gi, "").trim();
  const firstBrace = cleaned.indexOf("{");
  const firstBracket = cleaned.indexOf("[");
  const start =
    firstBrace === -1 ? firstBracket : firstBracket === -1 ? firstBrace : Math.min(firstBrace, firstBracket);
  const end = Math.max(cleaned.lastIndexOf("}"), cleaned.lastIndexOf("]"));
  if (start === -1 || end <= start) throw new Error("No JSON found in AI response");
  return JSON.parse(cleaned.slice(start, end + 1));
}

function normalizeExternalIdeas(
  raw: string,
  source: "bedrock" | "gemini",
  input: ConciergeInput,
): GiftIdea[] {
  const parsed = extractJson(raw);
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { ideas?: unknown }).ideas)
      ? (parsed as { ideas: unknown[] }).ideas
      : [];
  const { terms, veganOnly } = parseBannedTerms(input.dislikes, input.allergies);
  const excluded = new Set((input.excludeTitles ?? []).map((title) => title.trim().toLowerCase()));
  const ideas: GiftIdea[] = [];

  for (const candidate of list.slice(0, 8)) {
    if (!candidate || typeof candidate !== "object") continue;
    const record = candidate as Record<string, unknown>;
    const priceRaw = record.estimatedPrice ?? record.price ?? record.estimated_price;
    const price = typeof priceRaw === "number" ? priceRaw : Number.parseFloat(String(priceRaw ?? ""));
    if (!Number.isFinite(price) || price <= 0 || price > input.budgetCap) continue;
    const zeroDecimal = input.currency === "INR";
    const estimatedPrice = zeroDecimal ? Math.round(price) : Number(price.toFixed(2));
    const tags = Array.isArray(record.tags)
      ? record.tags.filter((t): t is string => typeof t === "string").slice(0, 6)
      : [];
    const result = giftIdeaSchema.safeParse({
      title: String(record.title ?? "").trim().slice(0, 90),
      rationale: String(record.rationale ?? record.reason ?? "").trim().slice(0, 160),
      estimatedPrice,
      tags,
      source,
    });
    if (!result.success || !result.data.title || !result.data.rationale) continue;
    if (violates(`${result.data.title} ${result.data.rationale}`, tags, terms, veganOnly)) continue;
    const titleKey = result.data.title.toLowerCase();
    if (excluded.has(titleKey) || ideas.some((idea) => idea.title.toLowerCase() === titleKey)) continue;
    ideas.push(result.data);
  }
  return ideas;
}

function curateOfflineIdeas(input: ConciergeInput, excluded: Set<string>): GiftIdea[] {
  const { terms, veganOnly } = parseBannedTerms(input.dislikes, input.allergies);
  const ideas: GiftIdea[] = [];
  const seen = new Set<string>();

  const push = (idea: GiftIdea) => {
    const key = idea.title.toLowerCase();
    if (excluded.has(key) || seen.has(key) || ideas.length >= 4) return;
    if (idea.estimatedPrice <= 0 || idea.estimatedPrice > input.budgetCap) return;
    seen.add(key);
    ideas.push(idea);
  };

  // 1. Wanted wishlist items that fit the cap always come first.
  for (const item of [...input.wishlist].sort((a, b) => a.rank - b.rank || a.price - b.price)) {
    if (item.price <= 0 || item.price > input.budgetCap) continue;
    push({
      title: item.title,
      rationale: `On their wishlist in ${input.city} — a wanted pick that fits the ${formatMoney(input.budgetCap, input.currency)} cap.`,
      estimatedPrice: item.price,
      tags: [...item.tags.slice(0, 4), "wishlist"],
      source: "offline",
    });
  }

  // 2. Complementary catalog ideas, ranked by overlap with their wishlist tags + interests.
  const wantedKeywords = new Set(
    [
      ...input.wishlist.flatMap((item) => item.tags),
      ...input.wishlist.flatMap((item) => item.title.toLowerCase().split(/[^a-z]+/)),
      ...input.interests,
    ]
      .map((word) => word.toLowerCase().trim())
      .filter((word) => word.length >= 3),
  );

  const rotation = hashString(input.gifteeId + input.budgetCap) % CATALOG.length;
  const ranked = CATALOG.map((idea, index) => {
    const overlap = idea.keywords.reduce(
      (score, keyword) => score + (wantedKeywords.has(keyword.toLowerCase()) ? 1 : 0),
      0,
    );
    const blocked = violates(`${idea.title} ${idea.rationale}`, idea.tags, terms, veganOnly);
    const order = (index - rotation + CATALOG.length) % CATALOG.length;
    return { idea, overlap, blocked, order };
  })
    .filter((entry) => !entry.blocked)
    .sort((a, b) => b.overlap - a.overlap || a.order - b.order);

  for (const entry of ranked) {
    if (ideas.length >= 4) break;
    const price = scalePrice(entry.idea.basePriceInr, input.budgetCap, input.currency);
    push({
      title: entry.idea.title,
      rationale: entry.idea.rationale,
      estimatedPrice: price,
      tags: entry.idea.tags,
      source: "offline",
    });
  }

  // 3. Safety net for very small budgets.
  for (const fallback of [
    { title: "Handwritten letter kit and wax seal", price: 0.35, tags: ["stationery", "vegan"] },
    { title: "Mini succulent in a painted pot", price: 0.5, tags: ["plants", "vegan"] },
    { title: "Sticker pack from an independent artist", price: 0.25, tags: ["fun", "vegan"] },
  ]) {
    if (ideas.length >= 4) break;
    push({
      title: fallback.title,
      rationale: "A small, thoughtful pick sized to fit the room budget.",
      estimatedPrice: Math.max(1, Math.floor(input.budgetCap * fallback.price)),
      tags: fallback.tags,
      source: "offline",
    });
  }

  return ideas.slice(0, 4);
}

export function buildOfflineIdeas(input: ConciergeInput): GiftIdea[] {
  const excluded = new Set((input.excludeTitles ?? []).map((title) => title.trim().toLowerCase()).filter(Boolean));
  const fresh = curateOfflineIdeas(input, excluded);
  if (fresh.length >= 4 || excluded.size === 0) return fresh;

  // Not enough unseen ideas remain — top up with the best earlier picks so the
  // Elf never returns an empty list just because someone kept asking.
  const fallback = curateOfflineIdeas(input, new Set());
  for (const idea of fallback) {
    if (fresh.length >= 4) break;
    if (!fresh.some((existing) => existing.title.toLowerCase() === idea.title.toLowerCase())) {
      fresh.push(idea);
    }
  }
  return fresh.slice(0, 4);
}

export class GiftConcierge {
  constructor(private readonly config: ConciergeConfig) {}

  async suggest(input: ConciergeInput): Promise<GiftIdeasResult> {
    const offline = buildOfflineIdeas(input);
    const prompt = buildPrompt(input);
    let external: { ideas: GiftIdea[]; source: "bedrock" | "gemini" } | null = null;
    let providerError = false;

    if (this.config.bedrockEnabled && this.config.awsCredentials) {
      try {
        const raw = await this.callBedrock(prompt);
        const ideas = normalizeExternalIdeas(raw, "bedrock", input);
        if (ideas.length > 0) external = { ideas, source: "bedrock" };
        else providerError = true;
      } catch (error) {
        providerError = true;
        console.warn("[ai] Bedrock unavailable, falling back:", (error as Error).message);
      }
    }

    if (!external && this.config.geminiApiKey) {
      try {
        const raw = await this.callGemini(prompt);
        const ideas = normalizeExternalIdeas(raw, "gemini", input);
        if (ideas.length > 0) external = { ideas, source: "gemini" };
        else providerError = true;
      } catch (error) {
        providerError = true;
        console.warn("[ai] Gemini unavailable, falling back:", (error as Error).message);
      }
    }

    if (external) {
      const merged = [...external.ideas];
      for (const idea of offline) {
        if (merged.length >= 4) break;
        if (!merged.some((existing) => existing.title.toLowerCase() === idea.title.toLowerCase())) {
          merged.push(idea);
        }
      }
      return {
        ideas: merged.slice(0, 4).filter((idea) => idea.estimatedPrice <= input.budgetCap),
        source: external.source,
        budgetCap: input.budgetCap,
        currency: input.currency,
        note:
          external.ideas.length < 4
            ? `Gift Elf blended ${external.source === "bedrock" ? "Amazon Bedrock" : "Gemini"} ideas with offline picks.`
            : `Generated by ${external.source === "bedrock" ? "Amazon Bedrock" : "Gemini"} and budget-checked at ${formatMoney(input.budgetCap, input.currency)}.`,
      };
    }

    return {
      ideas: offline,
      source: "offline",
      budgetCap: input.budgetCap,
      currency: input.currency,
      note: providerError
        ? "The AI provider was unavailable, so the offline Gift Elf curated these budget-safe ideas."
        : "Offline Gift Elf: curated from the wishlist, interests, dislikes, and room budget — no API key needed.",
    };
  }

  private async callBedrock(prompt: string): Promise<string> {
    const modelId = this.config.bedrockModelId;
    const url = `https://bedrock-runtime.${this.config.region}.amazonaws.com/model/${encodeURIComponent(modelId)}/invoke`;
    const isNova = modelId.startsWith("amazon.nova");
    const body = isNova
      ? {
          messages: [{ role: "user", content: [{ text: prompt }] }],
          inferenceConfig: { maxNewTokens: 900, temperature: 0.6 },
        }
      : {
          anthropic_version: "bedrock-2023-05-31",
          max_tokens: 900,
          temperature: 0.6,
          messages: [{ role: "user", content: prompt }],
        };

    const response = await signedAwsFetch({
      url,
      service: "bedrock-runtime",
      region: this.config.region,
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
      credentials: this.config.awsCredentials!,
      timeoutMs: 9_000,
    });
    if (!response.ok) {
      throw new Error(`Bedrock HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
    }
    const data = (await response.json()) as {
      content?: Array<{ text?: string }>;
      output?: { message?: { content?: Array<{ text?: string }> } };
    };
    const text =
      data.content?.map((part) => part.text ?? "").join("") ??
      data.output?.message?.content?.map((part) => part.text ?? "").join("") ??
      "";
    if (!text) throw new Error("Bedrock returned no text");
    return text;
  }

  private async callGemini(prompt: string): Promise<string> {
    const model = this.config.geminiModel;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.config.geminiApiKey!)}`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.6, responseMimeType: "application/json" },
      }),
      signal: AbortSignal.timeout(9_000),
    });
    if (!response.ok) {
      throw new Error(`Gemini HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
    }
    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
    if (!text) throw new Error("Gemini returned no text");
    return text;
  }
}

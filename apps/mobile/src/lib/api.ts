import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { Platform } from "react-native";

/**
 * Where the local API lives.
 *
 * 1. EXPO_PUBLIC_API_URL always wins (e.g. http://192.168.1.7:4000).
 * 2. On the web, `?api=` overrides. Otherwise we reuse the page's hostname on
 *    port 4000, but ONLY for localhost / private-LAN hosts (dev). On a public
 *    host (e.g. an Amplify domain) guessing `<host>:4000` silently breaks, so
 *    we surface API_CONFIG_ERROR instead.
 * 3. In Expo Go we read the dev server's host from `hostUri`, which is the
 *    machine's LAN IP, so a physical phone talks to the laptop automatically.
 * 4. Fallbacks: Android emulator loopback, then localhost.
 */
/** Hostnames where "same host, port 4000" is a legitimate dev default. */
function isLocalOrPrivateHost(hostname: string): boolean {
  if (!hostname || hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]") return true;
  if (hostname.endsWith(".local")) return true;
  const match = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(hostname);
  if (!match) return false;
  const a = Number(match[1]);
  const b = Number(match[2]);
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** Set when a production web build has no usable API URL; the welcome screen shows a banner. */
export let API_CONFIG_ERROR: string | null = null;

/** Never resolves to a real host, so requests fail loudly instead of hitting a wrong server. */
const UNCONFIGURED_API_BASE = "https://api-url-not-configured.invalid";

function resolveApiBase(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/+$/, "");

  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && window.location) {
      try {
        const override = new URLSearchParams(window.location.search).get("api");
        if (override) return override.replace(/\/+$/, "");
      } catch {
        // ignore malformed query strings
      }
      const host = window.location.hostname || "localhost";
      if (!isLocalOrPrivateHost(host)) {
        API_CONFIG_ERROR =
          "API URL is not configured. Set EXPO_PUBLIC_API_URL (your deployed ApiUrl) in the Amplify environment variables and rebuild.";
        return UNCONFIGURED_API_BASE;
      }
      const protocol = window.location.protocol === "https:" ? "https:" : "http:";
      return `${protocol}//${host}:${process.env.EXPO_PUBLIC_API_PORT ?? "4000"}`;
    }
    return "http://localhost:4000";
  }

  const constants = Constants as unknown as {
    expoConfig?: { hostUri?: string } | null;
    expoGoConfig?: { debuggerHost?: string } | null;
    manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } } | null;
  };
  const hostUri =
    constants.expoConfig?.hostUri ??
    constants.expoGoConfig?.debuggerHost ??
    constants.manifest2?.extra?.expoGo?.debuggerHost ??
    "";
  const host = hostUri.split(":")[0];
  const port = process.env.EXPO_PUBLIC_API_PORT ?? "4000";
  if (host) return `http://${host}:${port}`;
  if (Platform.OS === "android") return `http://10.0.2.2:${port}`;
  return `http://localhost:${port}`;
}

export const API_BASE = resolveApiBase();

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: any;

  constructor(status: number, code: string, message: string, details?: any) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  token?: string | null;
  body?: unknown;
  signal?: AbortSignal;
}

const TIMEOUT_MS = 20_000;

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", token, body, signal } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", () => controller.abort(), { once: true });
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);
    const aborted = (error as { name?: string })?.name === "AbortError";
    throw new ApiError(
      0,
      "network_error",
      aborted
        ? `The API at ${API_BASE} took too long to answer. Is \`npm run dev\` running?`
        : `Can't reach the API at ${API_BASE}. Start it with \`npm run dev\` and make sure your phone is on the same Wi-Fi.`,
    );
  }
  clearTimeout(timer);

  const text = await response.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!response.ok) {
    const err = json?.error;
    throw new ApiError(
      response.status,
      err?.code ?? "request_failed",
      err?.message ?? `Request failed (${response.status}).`,
      err?.details,
    );
  }
  return json as T;
}

/** Extracts a list of human-readable diagnostic strings from an ApiError. */
export function errorLines(error: unknown): string[] {
  if (error instanceof ApiError) {
    const issues = error.details?.issues;
    if (Array.isArray(issues)) {
      return issues
        .map((issue: any) => (typeof issue === "string" ? issue : issue?.message))
        .filter(Boolean);
    }
    return [error.message];
  }
  if (error instanceof Error) return [error.message];
  return ["Something went wrong."];
}

/* ------------------------------ local session ----------------------------- */

const STORAGE_KEY = "secret-santa-sorted.session.v1";

export interface StoredSession {
  token: string;
  roomCode: string;
  participant: import("@secret-santa/core").PublicParticipant;
}

export async function loadStoredSession(): Promise<StoredSession | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed?.token || !parsed?.roomCode || !parsed?.participant) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function saveStoredSession(session: StoredSession): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage is a convenience; the in-memory session still works.
  }
}

export async function clearStoredSession(): Promise<void> {
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

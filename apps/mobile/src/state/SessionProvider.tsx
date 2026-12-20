import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  CreateRoomInput,
  JoinRoomInput,
  PublicParticipant,
  RoomSummary,
} from "@secret-santa/core";
import {
  ApiError,
  clearStoredSession,
  loadStoredSession,
  saveStoredSession,
  type StoredSession,
} from "@/lib/api";
import { api } from "@/lib/endpoints";

export type Session = StoredSession;

export interface InvalidState {
  code: string;
  message: string;
}

interface SessionContextValue {
  booting: boolean;
  session: Session | null;
  summary: RoomSummary | null;
  personas: PublicParticipant[];
  personasEnabled: boolean;
  invalid: InvalidState | null;
  refreshing: boolean;
  signInDemo: (participantId: string, roomCode?: string) => Promise<Session>;
  launchDemo: () => Promise<Session>;
  resetDemo: () => Promise<Session>;
  createRoom: (input: CreateRoomInput) => Promise<Session>;
  joinRoom: (code: string, input: JoinRoomInput) => Promise<Session>;
  switchPersona: (participantId: string) => Promise<Session>;
  refresh: () => Promise<RoomSummary | null>;
  refreshPersonas: () => Promise<void>;
  signOut: () => Promise<void>;
  clearInvalid: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

function isSessionGone(error: unknown): error is ApiError {
  if (!(error instanceof ApiError)) return false;
  if (error.status === 401) return true;
  if (error.status === 403) {
    return ["left_room", "not_a_member", "wrong_room", "unauthorized"].includes(error.code);
  }
  return false;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [summary, setSummary] = useState<RoomSummary | null>(null);
  const [personas, setPersonas] = useState<PublicParticipant[]>([]);
  const [personasEnabled, setPersonasEnabled] = useState(false);
  const [invalid, setInvalid] = useState<InvalidState | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const sessionRef = useRef<Session | null>(null);
  const seqRef = useRef(0);

  const applySession = useCallback(async (next: Session, persist = true) => {
    sessionRef.current = next;
    setSession(next);
    setInvalid(null);
    if (persist) await saveStoredSession(next);
    return next;
  }, []);

  const fetchPersonas = useCallback(async (roomCode: string) => {
    try {
      const result = await api.demoPersonas(roomCode);
      setPersonas(result.participants);
      setPersonasEnabled(Boolean(result.demoAuthEnabled));
    } catch (error) {
      // Demo auth is disabled in production — no persona switcher then.
      if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
        setPersonas([]);
        setPersonasEnabled(false);
      }
    }
  }, []);

  const refresh = useCallback(async (): Promise<RoomSummary | null> => {
    const current = sessionRef.current;
    if (!current) return null;
    const seq = ++seqRef.current;
    setRefreshing(true);
    try {
      const next = await api.summary(current.token, current.roomCode);
      if (seq === seqRef.current) {
        setSummary(next);
        setInvalid(null);
      }
      return next;
    } catch (error) {
      if (isSessionGone(error)) {
        if (seq === seqRef.current) setInvalid({ code: error.code, message: error.message });
        return null;
      }
      throw error;
    } finally {
      if (seq === seqRef.current) setRefreshing(false);
    }
  }, []);

  /* ------------------------------- bootstrap ------------------------------ */

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stored = await loadStoredSession();
      if (cancelled) return;
      if (!stored) {
        setBooting(false);
        return;
      }
      sessionRef.current = stored;
      setSession(stored);
      try {
        const next = await api.summary(stored.token, stored.roomCode);
        if (!cancelled) {
          setSummary(next);
          setInvalid(null);
        }
      } catch (error) {
        if (!cancelled && isSessionGone(error)) {
          setInvalid({ code: error.code, message: error.message });
        }
      }
      await fetchPersonas(stored.roomCode);
      if (!cancelled) setBooting(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchPersonas]);

  /* -------------------------------- actions ------------------------------- */

  const applyAuthPayload = useCallback(
    async (payload: { token: string; roomCode: string; participant: PublicParticipant; summary: RoomSummary }) => {
      const next: Session = {
        token: payload.token,
        roomCode: payload.roomCode,
        participant: payload.participant,
      };
      seqRef.current += 1;
      setSummary(payload.summary);
      setRefreshing(false);
      await applySession(next);
      return next;
    },
    [applySession],
  );

  const signInDemo = useCallback(
    async (participantId: string, roomCode?: string) => {
      const code = roomCode ?? sessionRef.current?.roomCode ?? "WINTER26";
      const payload = await api.demoAuth(code, participantId);
      const next = await applyAuthPayload(payload);
      await fetchPersonas(code);
      return next;
    },
    [applyAuthPayload, fetchPersonas],
  );

  const launchDemo = useCallback(async () => {
    const payload = await api.launchDemo();
    const next = await applyAuthPayload(payload);
    setPersonas(payload.personas);
    setPersonasEnabled(true);
    return next;
  }, [applyAuthPayload]);

  const resetDemo = useCallback(async () => {
    const payload = await api.resetDemo();
    const next = await applyAuthPayload(payload);
    setPersonas(payload.personas);
    setPersonasEnabled(true);
    return next;
  }, [applyAuthPayload]);

  const createRoom = useCallback(
    async (input: CreateRoomInput) => {
      const payload = await api.createRoom(input);
      const next = await applyAuthPayload(payload);
      await fetchPersonas(payload.roomCode);
      return next;
    },
    [applyAuthPayload, fetchPersonas],
  );

  const joinRoom = useCallback(
    async (code: string, input: JoinRoomInput) => {
      const payload = await api.joinRoom(code.trim().toUpperCase(), input);
      const next = await applyAuthPayload(payload);
      await fetchPersonas(payload.roomCode);
      return next;
    },
    [applyAuthPayload, fetchPersonas],
  );

  const switchPersona = useCallback(
    async (participantId: string) => {
      const current = sessionRef.current;
      if (!current) throw new ApiError(400, "no_session", "Join a room first.");
      return signInDemo(participantId, current.roomCode);
    },
    [signInDemo],
  );

  const refreshPersonas = useCallback(async () => {
    const current = sessionRef.current;
    if (current) await fetchPersonas(current.roomCode);
  }, [fetchPersonas]);

  const signOut = useCallback(async () => {
    seqRef.current += 1;
    sessionRef.current = null;
    setSession(null);
    setSummary(null);
    setPersonas([]);
    setPersonasEnabled(false);
    setInvalid(null);
    setRefreshing(false);
    await clearStoredSession();
  }, []);

  const clearInvalid = useCallback(() => setInvalid(null), []);

  const value = useMemo<SessionContextValue>(
    () => ({
      booting,
      session,
      summary,
      personas,
      personasEnabled,
      invalid,
      refreshing,
      signInDemo,
      launchDemo,
      resetDemo,
      createRoom,
      joinRoom,
      switchPersona,
      refresh,
      refreshPersonas,
      signOut,
      clearInvalid,
    }),
    [
      booting,
      session,
      summary,
      personas,
      personasEnabled,
      invalid,
      refreshing,
      signInDemo,
      launchDemo,
      resetDemo,
      createRoom,
      joinRoom,
      switchPersona,
      refresh,
      refreshPersonas,
      signOut,
      clearInvalid,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}

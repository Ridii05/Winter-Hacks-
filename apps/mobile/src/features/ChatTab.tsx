import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ChatMessageView, ChatThreadDetail, ChatThreadView } from "@secret-santa/core";
import { AppText, Avatar, Banner, EmptyState, Loader, Pill, type PillTone } from "@/components/ui";
import { errorLines } from "@/lib/api";
import { api } from "@/lib/endpoints";
import { clockTime, timeAgo } from "@/lib/format";
import { hapticSuccess, hapticTap } from "@/lib/haptics";
import { useSession } from "@/state/SessionProvider";
import { colors, fonts, radii, spacing } from "@/theme";
import type { ChatRole } from "./navigation";

interface Props {
  initialRole?: ChatRole | null;
}

export function ChatTab({ initialRole = null }: Props) {
  const { session } = useSession();
  const insets = useSafeAreaInsets();
  const token = session?.token ?? null;
  const code = session?.roomCode ?? "";

  const [threads, setThreads] = useState<ChatThreadView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string[]>([]);

  const [activeId, setActiveId] = useState<string | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const [detail, setDetail] = useState<ChatThreadDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string[]>([]);

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string[]>([]);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const fetchDetail = useCallback(
    async (threadId: string, silent = false) => {
      if (!token) return;
      if (!silent) {
        setDetailLoading(true);
        setDetailError([]);
      }
      try {
        const response = await api.threadMessages(token, code, threadId);
        if (aliveRef.current && activeIdRef.current === threadId) {
          setDetail(response);
          setDetailError([]);
        }
      } catch (err) {
        if (aliveRef.current && !silent && activeIdRef.current === threadId) {
          setDetailError(errorLines(err));
        }
      } finally {
        if (aliveRef.current && !silent) setDetailLoading(false);
      }
    },
    [token, code],
  );

  const openThread = useCallback(
    (threadId: string) => {
      void hapticTap();
      activeIdRef.current = threadId;
      setActiveId(threadId);
      setDetail(null);
      setDraft("");
      setSendError([]);
      setDetailError([]);
      void fetchDetail(threadId, false);
    },
    [fetchDetail],
  );

  const closeThread = useCallback(() => {
    activeIdRef.current = null;
    setActiveId(null);
    setDetail(null);
    setDraft("");
    setSendError([]);
    setDetailError([]);
  }, []);

  const loadThreads = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) setLoading(true);
      try {
        const response = await api.threads(token, code);
        if (!aliveRef.current) return;
        setThreads(response.threads);
        setError([]);
        const currentId = activeIdRef.current;
        if (!currentId && initialRole) {
          const preferred = response.threads.find((t) => t.role === initialRole);
          if (preferred) openThread(preferred.id);
        } else if (currentId && !response.threads.some((t) => t.id === currentId)) {
          // The conversation was archived (e.g. your match changed after a dropout).
          activeIdRef.current = null;
          setActiveId(null);
          setDetail(null);
        }
      } catch (err) {
        if (aliveRef.current && !silent) setError(errorLines(err));
      } finally {
        if (aliveRef.current && !silent) setLoading(false);
      }
    },
    [token, code, initialRole, openThread],
  );

  // Initial load + polling while in the inbox.
  useEffect(() => {
    void loadThreads();
    const timer = setInterval(() => {
      if (!activeIdRef.current) void loadThreads(true);
    }, 7000);
    return () => clearInterval(timer);
  }, [loadThreads]);

  // Poll the open conversation (new replies arrive without a manual refresh).
  useEffect(() => {
    if (!activeId) return;
    const threadId = activeId;
    const timer = setInterval(() => {
      void loadThreads(true);
      void fetchDetail(threadId, true);
    }, 4500);
    return () => clearInterval(timer);
  }, [activeId, loadThreads, fetchDetail]);

  const send = async () => {
    const body = draft.trim();
    const threadId = activeIdRef.current;
    if (!token || !threadId || !body || sending) return;
    setSending(true);
    setSendError([]);
    try {
      const response = await api.sendMessage(token, code, threadId, body);
      if (!aliveRef.current) return;
      setDetail(response);
      setDraft("");
      void hapticTap();
      void loadThreads(true);
    } catch (err) {
      setSendError(errorLines(err));
    } finally {
      if (aliveRef.current) setSending(false);
    }
  };

  const activeThread = threads.find((t) => t.id === activeId) ?? detail?.thread ?? null;

  /* ------------------------------- thread view ----------------------------- */

  if (activeId) {
    const counterpart = activeThread?.counterpart ?? detail?.thread.counterpart ?? { label: "Conversation", avatar: "💬" };
    const role = activeThread?.role ?? detail?.thread.role ?? "giftee";
    const isGiftee = role === "giftee";
    return (
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 0}
      >
        {/* Thread header */}
        <View style={styles.threadHeader}>
          <Pressable
            onPress={closeThread}
            accessibilityRole="button"
            accessibilityLabel="Back to chat inbox"
            hitSlop={10}
            style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1, paddingVertical: 6, paddingRight: 8 }]}
          >
            <AppText variant="bodyStrong" color={colors.gold}>
              ‹ Inbox
            </AppText>
          </Pressable>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Avatar emoji={counterpart.avatar} size={40} tone={isGiftee ? "ink" : "gold"} />
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong" numberOfLines={1}>
                {counterpart.label}
              </AppText>
              <AppText variant="tiny" numberOfLines={1}>
                {isGiftee
                  ? "Anonymous Santa · identity sealed"
                  : `Your giftee${counterpart.city ? ` · ${counterpart.city}` : ""}`}
              </AppText>
            </View>
            <Pill label={isGiftee ? "Giftee inbox" : "Santa inbox"} tone={isGiftee ? "cranberry" : "gold"} />
          </View>
        </View>

        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={styles.messagesContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
        >
          <Banner
            tone={isGiftee ? "gold" : "info"}
            icon={isGiftee ? "🎭" : "🕶️"}
            lines={[
              isGiftee
                ? "Your Secret Santa is anonymous. The server strips their name, city and ID before anything reaches this screen — even after the exchange."
                : `${counterpart.label} only ever sees “Your Secret Santa”. Don't drop hints about who you are.`,
            ]}
          />

          {detailLoading && !detail ? (
            <Loader label="Opening the conversation…" />
          ) : detailError.length > 0 && !detail ? (
            <View style={{ gap: 10 }}>
              <Banner tone="error" title="Couldn't load messages" lines={detailError} />
              <Pressable onPress={() => void fetchDetail(activeId)}>
                <AppText variant="bodyStrong" color={colors.gold} center>
                  Tap to retry
                </AppText>
              </Pressable>
            </View>
          ) : detail && detail.messages.length === 0 ? (
            <View style={styles.emptyThread}>
              <AppText style={{ fontSize: 32 }}>👋</AppText>
              <AppText variant="bodyStrong">No messages yet</AppText>
              <AppText variant="small" center>
                {isGiftee
                  ? "Your Santa might be shy. Say hello — they'll see it as a message from their giftee."
                  : `Break the ice with ${counterpart.label}: ask about their wishlist, sizes or favourite colour.`}
              </AppText>
            </View>
          ) : (
            detail?.messages.map((message) => <Bubble key={message.id} message={message} isGifteeThread={isGiftee} />)
          )}
        </ScrollView>

        {sendError.length > 0 ? (
          <View style={{ paddingHorizontal: spacing.lg, paddingBottom: 6 }}>
            <Banner tone="error" title="Message not sent" lines={sendError} />
          </View>
        ) : null}

        <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom * 0, 10) }]}>
          <TextInput
            value={draft}
            onChangeText={(text) => {
              setDraft(text);
              if (sendError.length > 0) setSendError([]);
            }}
            placeholder={isGiftee ? "Reply to your Secret Santa…" : `Message ${counterpart.label}…`}
            placeholderTextColor={colors.textDim}
            selectionColor={colors.gold}
            style={[styles.composerInput, Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]}
            multiline
            maxLength={1000}
            editable={!sending}
            onSubmitEditing={() => void send()}
            blurOnSubmit={false}
          />
          <Pressable
            onPress={() => void send()}
            disabled={!draft.trim() || sending}
            accessibilityRole="button"
            accessibilityLabel="Send message"
            accessibilityState={{ disabled: !draft.trim() || sending, busy: sending }}
            style={({ pressed }) => [
              styles.sendButton,
              (!draft.trim() || sending) && { opacity: 0.4 },
              pressed ? { transform: [{ scale: 0.94 }] } : null,
            ]}
          >
            <AppText style={{ fontSize: 17, color: colors.ink, fontWeight: "900" }}>{sending ? "…" : "➤"}</AppText>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    );
  }

  /* -------------------------------- inbox view ----------------------------- */

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={styles.inboxContent}
      showsVerticalScrollIndicator={false}
    >
      <AppText variant="label">Elf Chat</AppText>
      <AppText variant="title" style={{ marginTop: 4 }}>
        Secret conversations
      </AppText>
      <AppText variant="subtitle" style={{ marginTop: 6 }}>
        At most two threads: one as a Secret Santa, one as a giftee. Your giftee only ever sees
        “Your Secret Santa” — never your name, city or avatar.
      </AppText>

      {error.length > 0 ? (
        <Banner tone="error" title="Couldn't load your chats" lines={error} style={{ marginTop: 14 }} />
      ) : null}

      <View style={{ marginTop: 18, gap: 10 }}>
        {loading && threads.length === 0 ? (
          <Loader label="Checking the elves' mailroom…" />
        ) : threads.length === 0 ? (
          <EmptyState
            emoji="💌"
            title="No conversations yet"
            body="Elf Chat opens as soon as the draw is complete. As a Santa you can ask your giftee anonymous questions; as a giftee you can drop hints without ever learning who's asking."
          />
        ) : (
          threads.map((thread) => {
            const santaRole = thread.role === "santa";
            const tone: PillTone = santaRole ? "gold" : "cranberry";
            const last = thread.lastMessage;
            return (
              <Pressable
                key={thread.id}
                onPress={() => openThread(thread.id)}
                accessibilityRole="button"
                accessibilityLabel={`Open chat with ${thread.counterpart.label}`}
                style={({ pressed }) => [styles.threadCard, pressed ? { opacity: 0.82, transform: [{ scale: 0.995 }] } : null]}
              >
                <Avatar emoji={thread.counterpart.avatar} size={48} tone={santaRole ? "gold" : "ink"} />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <AppText variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
                      {thread.counterpart.label}
                    </AppText>
                    <Pill label={santaRole ? "You're Santa" : "You're giftee"} tone={tone} />
                  </View>
                  <AppText variant="tiny">
                    {santaRole
                      ? `Your giftee${thread.counterpart.city ? ` · ${thread.counterpart.city}` : ""} · they see you as “Your Secret Santa”`
                      : "Your anonymous Secret Santa · identity sealed"}
                  </AppText>
                  <AppText
                    variant="small"
                    color={last ? colors.text : colors.textDim}
                    numberOfLines={1}
                    style={{ marginTop: 4 }}
                  >
                    {last ? `${last.fromMe ? "You: " : ""}${last.preview}` : "No messages yet — say hi 👋"}
                  </AppText>
                </View>
                <View style={{ alignItems: "flex-end", gap: 6 }}>
                  {last ? (
                    <AppText variant="tiny">{timeAgo(last.createdAt)}</AppText>
                  ) : (
                    <AppText variant="tiny">new</AppText>
                  )}
                  {thread.unreadCount > 0 ? (
                    <View style={styles.unread}>
                      <AppText variant="tiny" color={colors.ink} style={{ fontWeight: "900", lineHeight: 15 }}>
                        {thread.unreadCount}
                      </AppText>
                    </View>
                  ) : (
                    <AppText variant="bodyStrong" color={colors.gold}>
                      ›
                    </AppText>
                  )}
                </View>
              </Pressable>
            );
          })
        )}
      </View>

      <View style={{ marginTop: 18 }}>
        <Banner
          tone="info"
          icon="🎭"
          title="How anonymity works"
          lines={[
            "Giftee threads are masked on the server: no Santa name, city, avatar or ID ever leaves the API.",
            "Santa threads show the giftee's name and city so Santas can ask better questions — so choose your words like a real Secret Santa.",
          ]}
        />
      </View>
    </ScrollView>
  );
}

function Bubble({ message, isGifteeThread }: { message: ChatMessageView; isGifteeThread: boolean }) {
  const mine = message.fromMe;
  return (
    <View style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "86%" }}>
      {!mine ? (
        <AppText variant="tiny" style={{ marginBottom: 3, marginLeft: 4 }}>
          {isGifteeThread ? "🎅 Your Secret Santa" : message.label}
        </AppText>
      ) : null}
      <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
        <AppText style={{ color: colors.cream, fontSize: 15, lineHeight: 21 }}>{message.body}</AppText>
      </View>
      <AppText
        variant="tiny"
        style={{ marginTop: 3, marginHorizontal: 4, alignSelf: mine ? "flex-end" : "flex-start" }}
      >
        {mine ? `You · ${clockTime(message.createdAt)}` : clockTime(message.createdAt)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  inboxContent: {
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 100,
  },
  threadCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  unread: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.gold,
  },
  threadHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: spacing.lg,
    paddingTop: 6,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  messagesContent: {
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 10,
    flexGrow: 1,
  },
  emptyThread: {
    alignItems: "center",
    gap: 6,
    paddingVertical: 28,
    paddingHorizontal: 20,
  },
  bubble: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
  },
  bubbleMine: {
    backgroundColor: colors.cranberryDeep,
    borderWidth: 1,
    borderColor: "rgba(255,140,153,0.4)",
    borderBottomRightRadius: 5,
  },
  bubbleTheirs: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 5,
  },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: spacing.md,
    paddingTop: 9,
    paddingBottom: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: "#07271F",
  },
  composerInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    paddingHorizontal: 14,
    paddingTop: 11,
    paddingBottom: 11,
    borderRadius: 20,
    backgroundColor: colors.input,
    borderWidth: 1.5,
    borderColor: "rgba(244,201,93,0.22)",
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: 15,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.gold,
    borderWidth: 1,
    borderColor: colors.goldSoft,
  },
});

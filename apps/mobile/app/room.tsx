import { Redirect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Avatar, Banner, Button, Card, Pill } from "@/components/ui";
import { NotificationsSheet } from "@/components/NotificationsSheet";
import { PersonaSheet } from "@/components/PersonaSheet";
import { ChatTab } from "@/features/ChatTab";
import { HostTab } from "@/features/HostTab";
import { MatchTab } from "@/features/MatchTab";
import type { ChatRole, RoomTab } from "@/features/navigation";
import { OverviewTab } from "@/features/OverviewTab";
import { WishlistTab } from "@/features/WishlistTab";
import { API_BASE, errorLines } from "@/lib/api";
import { hapticTap } from "@/lib/haptics";
import { useSession } from "@/state/SessionProvider";
import { colors, radii, spacing } from "@/theme";

const TABS: { id: RoomTab; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "🏠" },
  { id: "wishlist", label: "Wishlist", icon: "🎁" },
  { id: "match", label: "My Match", icon: "🎴" },
  { id: "chat", label: "Elf Chat", icon: "💬" },
  { id: "host", label: "Host", icon: "🛡️" },
];

export default function RoomScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    booting,
    session,
    summary,
    invalid,
    personas,
    personasEnabled,
    refreshing,
    refresh,
    signOut,
    refreshPersonas,
  } = useSession();

  const [tab, setTab] = useState<RoomTab>("overview");
  const [chatRole, setChatRole] = useState<ChatRole | null>(null);
  const [personaOpen, setPersonaOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [refreshError, setRefreshError] = useState<string[]>([]);
  const [retrying, setRetrying] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const token = session?.token ?? null;

  // A new persona gets a clean slate: back to Overview, chat inbox reset.
  useEffect(() => {
    setTab("overview");
    setChatRole(null);
    setRefreshError([]);
    setPersonaOpen(false);
    setNotificationsOpen(false);
  }, [token]);

  const onRefresh = useCallback(async () => {
    setRefreshError([]);
    try {
      await refresh();
    } catch (error) {
      setRefreshError(errorLines(error));
    }
  }, [refresh]);

  const retryLoad = async () => {
    setRetrying(true);
    setRefreshError([]);
    try {
      await refresh();
      void refreshPersonas();
    } catch (error) {
      setRefreshError(errorLines(error));
    } finally {
      setRetrying(false);
    }
  };

  const leave = async () => {
    setSigningOut(true);
    try {
      await signOut();
      router.replace("/");
    } finally {
      setSigningOut(false);
    }
  };

  const goTo = (next: RoomTab, role: ChatRole | null = null) => {
    void hapticTap();
    if (next === "chat") setChatRole(role);
    setTab(next);
  };

  const onTabPress = (next: RoomTab) => {
    if (next === "chat") {
      void hapticTap();
      setChatRole(null);
      setTab("chat");
      return;
    }
    goTo(next);
  };

  if (booting) {
    return (
      <View style={styles.splash}>
        <AppText style={{ fontSize: 42 }}>🎁</AppText>
        <AppText variant="heading">Opening your room…</AppText>
        <ActivityIndicator color={colors.gold} />
      </View>
    );
  }

  if (!session) return <Redirect href="/" />;

  /* --------------------------- session invalidated ------------------------- */

  if (invalid) {
    return (
      <View style={styles.root}>
        <ScrollView
          contentContainerStyle={[styles.gateContent, { paddingTop: insets.top + 36 }]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.gateIcon}>
            <AppText style={{ fontSize: 44 }}>🚪</AppText>
          </View>
          <AppText variant="label" center>
            Session ended
          </AppText>
          <AppText variant="display" center style={{ marginTop: 6 }}>
            You've left the room
          </AppText>
          <AppText variant="subtitle" center style={{ marginTop: 8 }}>
            {invalid.message}
          </AppText>

          <Card style={{ marginTop: 18, gap: 6 }}>
            <AppText variant="bodyStrong">What happened?</AppText>
            <AppText variant="small">
              {invalid.code === "left_room"
                ? "The host marked this persona as dropped, so this login was retired. Your old match and chats are gone for good — that's the zero-leakage rule at work."
                : "This session is no longer valid for the room. Sign in again to continue."}
            </AppText>
          </Card>

          {refreshError.length > 0 ? (
            <Banner tone="error" title="Couldn't refresh" lines={refreshError} style={{ marginTop: 12 }} />
          ) : null}

          {personasEnabled && personas.length > 0 ? (
            <Button
              title="Switch to another persona"
              icon="🎭"
              variant="gold"
              size="lg"
              full
              style={{ marginTop: 16 }}
              onPress={() => setPersonaOpen(true)}
            />
          ) : (
            <Button
              title="Sign in again"
              icon="↻"
              variant="gold"
              size="lg"
              full
              style={{ marginTop: 16 }}
              onPress={() => void leave()}
              loading={signingOut}
            />
          )}
          <Button
            title="Back to welcome"
            variant="outline"
            full
            style={{ marginTop: 8 }}
            loading={signingOut}
            onPress={() => void leave()}
          />
          <AppText variant="tiny" center style={{ marginTop: 16 }}>
            Room {session.roomCode} · API {API_BASE}
          </AppText>
        </ScrollView>
        <PersonaSheet visible={personaOpen} onClose={() => setPersonaOpen(false)} />
      </View>
    );
  }

  /* ------------------------- summary not loaded yet ------------------------ */

  if (!summary) {
    return (
      <View style={styles.root}>
        <ScrollView
          contentContainerStyle={[styles.gateContent, { paddingTop: insets.top + 36 }]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.gateIcon}>
            <AppText style={{ fontSize: 40 }}>📡</AppText>
          </View>
          <AppText variant="title" center>
            Can't reach room {session.roomCode} yet
          </AppText>
          <AppText variant="subtitle" center style={{ marginTop: 8 }}>
            {refreshError.length > 0
              ? refreshError[0]
              : `Make sure the local API is running, then try again.`}
          </AppText>
          {refreshError.slice(1).map((line, index) => (
            <AppText key={index} variant="small" center style={{ marginTop: 6 }}>
              {line}
            </AppText>
          ))}
          <Card style={{ marginTop: 18, gap: 4 }}>
            <AppText variant="label" color={colors.textMuted}>
              API base
            </AppText>
            <AppText variant="mono">{API_BASE}</AppText>
          </Card>
          <Button
            title={retrying ? "Trying…" : "Try again"}
            icon="↻"
            variant="gold"
            size="lg"
            full
            loading={retrying}
            style={{ marginTop: 16 }}
            onPress={() => void retryLoad()}
          />
          <Button
            title="Account & demo personas"
            icon="🎭"
            variant="outline"
            full
            style={{ marginTop: 8 }}
            onPress={() => setPersonaOpen(true)}
          />
          <Button
            title="Sign out"
            variant="ghost"
            full
            style={{ marginTop: 4 }}
            loading={signingOut}
            onPress={() => void leave()}
          />
        </ScrollView>
        <PersonaSheet visible={personaOpen} onClose={() => setPersonaOpen(false)} />
      </View>
    );
  }

  /* ---------------------------------- room --------------------------------- */

  const showFloatingPersona = personasEnabled && personas.length > 0 && tab !== "chat";

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <View style={styles.headerInner}>
          <Pressable
            onPress={() => setPersonaOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Your profile and persona switcher"
            hitSlop={6}
            style={({ pressed }) => [{ opacity: pressed ? 0.75 : 1 }]}
          >
            <Avatar emoji={summary.viewer.avatar} size={40} tone="gold" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <AppText variant="heading" numberOfLines={1} style={{ fontSize: 17, lineHeight: 22 }}>
              {summary.room.name}
            </AppText>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <AppText variant="tiny" color={colors.gold} style={{ fontWeight: "800", letterSpacing: 1 }}>
                {summary.room.code}
              </AppText>
              <AppText variant="tiny">·</AppText>
              <AppText variant="tiny" numberOfLines={1} style={{ flexShrink: 1 }}>
                {summary.viewer.name}
                {summary.viewer.isHost ? " · Host" : ""}
              </AppText>
            </View>
          </View>
          {personasEnabled && personas.length > 0 ? <Pill label="Demo mode" tone="mint" icon="🎭" /> : null}
          <Pressable
            onPress={() => setNotificationsOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Open your notification outbox"
            hitSlop={8}
            style={({ pressed }) => [styles.bell, pressed ? { opacity: 0.7 } : null]}
          >
            <AppText style={{ fontSize: 18 }}>🔔</AppText>
          </Pressable>
        </View>
      </View>

      {/* Active tab */}
      <View style={{ flex: 1 }}>
        {refreshError.length > 0 ? (
          <View style={{ paddingHorizontal: spacing.lg, paddingTop: 8 }}>
            <Banner tone="error" title="Couldn't refresh the room" lines={refreshError} />
          </View>
        ) : null}

        {tab === "overview" ? (
          <OverviewTab summary={summary} refreshing={refreshing} onRefresh={() => void onRefresh()} goTo={goTo} />
        ) : null}
        {tab === "wishlist" ? (
          <WishlistTab
            onSaved={() => {
              void refresh().catch(() => null);
            }}
          />
        ) : null}
        {tab === "match" ? (
          <MatchTab
            goToChat={(role) => goTo("chat", role)}
            onChanged={() => {
              void refresh().catch(() => null);
            }}
          />
        ) : null}
        {tab === "chat" ? (
          <ChatTab key={`${session.token}:${chatRole ?? "inbox"}`} initialRole={chatRole} />
        ) : null}
        {tab === "host" ? <HostTab /> : null}
      </View>

      {/* Floating demo persona switcher */}
      {showFloatingPersona ? (
        <Pressable
          onPress={() => {
            void hapticTap();
            setPersonaOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Switch demo persona"
          style={({ pressed }) => [
            styles.floating,
            { bottom: insets.bottom + 70 },
            pressed ? { opacity: 0.88, transform: [{ scale: 0.97 }] } : null,
          ]}
        >
          <AppText style={{ fontSize: 15 }}>🎭</AppText>
          <AppText variant="bodyStrong" color={colors.ink} style={{ fontSize: 12.5 }}>
            Switch persona
          </AppText>
        </Pressable>
      ) : null}

      {/* Tab bar */}
      <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        <View style={styles.tabBarInner}>
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => onTabPress(item.id)}
                accessibilityRole="tab"
                accessibilityLabel={item.label}
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [styles.tabItem, { opacity: pressed ? 0.72 : 1 }]}
              >
                <View style={[styles.tabIconWrap, active ? styles.tabIconWrapActive : null]}>
                  <AppText style={{ fontSize: 17, opacity: active ? 1 : 0.62 }}>{item.icon}</AppText>
                </View>
                <AppText
                  style={[
                    styles.tabLabel,
                    { color: active ? colors.gold : colors.textDim },
                  ]}
                  numberOfLines={1}
                >
                  {item.label}
                </AppText>
                <View style={[styles.tabDot, { backgroundColor: active ? colors.gold : "transparent" }]} />
              </Pressable>
            );
          })}
        </View>
      </View>

      <PersonaSheet visible={personaOpen} onClose={() => setPersonaOpen(false)} />
      <NotificationsSheet visible={notificationsOpen} onClose={() => setNotificationsOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  splash: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  gateContent: {
    width: "100%",
    maxWidth: 540,
    alignSelf: "center",
    paddingHorizontal: spacing.xl,
    paddingBottom: 48,
  },
  gateIcon: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    marginBottom: 16,
  },
  header: {
    backgroundColor: colors.bgSoft,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerInner: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: spacing.lg,
    paddingBottom: 10,
  },
  bell: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  floating: {
    position: "absolute",
    right: 14,
    zIndex: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 13,
    borderRadius: radii.pill,
    backgroundColor: colors.gold,
    borderWidth: 1,
    borderColor: colors.goldSoft,
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  tabBar: {
    backgroundColor: "#061D17",
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  tabBarInner: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    flexDirection: "row",
    paddingTop: 7,
    paddingHorizontal: 6,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    gap: 2,
    paddingVertical: 2,
  },
  tabIconWrap: {
    width: 46,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  tabIconWrapActive: {
    backgroundColor: "rgba(244,201,93,0.14)",
  },
  tabLabel: {
    fontSize: 10.5,
    lineHeight: 14,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  tabDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 1,
  },
});

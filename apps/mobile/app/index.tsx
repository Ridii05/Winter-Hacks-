import { Redirect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { HealthView } from "@secret-santa/core";
import { AppText, Avatar, Banner, Button, Card, Pill } from "@/components/ui";
import { API_BASE, API_CONFIG_ERROR, errorLines } from "@/lib/api";
import { api } from "@/lib/endpoints";
import { hapticTap } from "@/lib/haptics";
import { useSession } from "@/state/SessionProvider";
import { colors, fonts, radii, spacing } from "@/theme";

const FEATURES = [
  {
    icon: "🕶️",
    title: "Blind host",
    text: "Priya runs the draw, handles dropouts and still can't see a single match or address.",
  },
  {
    icon: "🔐",
    title: "Vault-only addresses",
    text: "Shipping details unlock only for the Santa assigned to that giftee — after they reveal.",
  },
  {
    icon: "✂️",
    title: "Zero-leakage dropout",
    text: "If someone steps out, the circle splices quietly. Only the affected Santa is notified.",
  },
  {
    icon: "🎭",
    title: "Anonymous Elf Chat",
    text: "Giftees only ever see “Your Secret Santa” — no name, no city, no clues.",
  },
  {
    icon: "✨",
    title: "Gift Elf concierge",
    text: "Bedrock → Gemini → offline picks, every idea kept inside the budget cap.",
  },
  {
    icon: "📱",
    title: "Phone + browser",
    text: "Expo Go over your Wi-Fi with automatic LAN detection, or one click on the web.",
  },
];

const CREW = [
  { emoji: "🪴", name: "Priya" },
  { emoji: "🎧", name: "Dev" },
  { emoji: "📚", name: "Neha" },
  { emoji: "⌨️", name: "Omar" },
  { emoji: "🎨", name: "Ananya" },
  { emoji: "🎲", name: "Rohan" },
];

export default function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { booting, session, launchDemo } = useSession();

  const [health, setHealth] = useState<HealthView | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [launching, setLaunching] = useState(false);
  const [actionError, setActionError] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const checkHealth = useCallback(async () => {
    setChecking(true);
    try {
      const result = await api.health();
      setHealth(result);
      setHealthError(null);
    } catch (error) {
      setHealth(null);
      setHealthError(errorLines(error)[0] ?? "API unreachable");
    } finally {
      setChecking(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  const handleLaunch = async () => {
    void hapticTap();
    setLaunching(true);
    setActionError([]);
    try {
      await launchDemo();
      router.replace("/room");
    } catch (error) {
      setActionError(errorLines(error));
    } finally {
      setLaunching(false);
    }
  };

  if (booting) {
    return (
      <View style={styles.splash}>
        <View style={styles.splashMark}>
          <AppText style={{ fontSize: 44, lineHeight: 56 }}>🎁</AppText>
        </View>
        <AppText variant="title" center>
          Secret Santa, Sorted
        </AppText>
        <ActivityIndicator color={colors.gold} style={{ marginTop: 10 }} />
        <AppText variant="small">Untangling the fairy lights…</AppText>
      </View>
    );
  }

  if (session) return <Redirect href="/room" />;

  const online = Boolean(health?.ok);
  const aiLabel = health ? `${health.ai} AI` : "AI offline";
  const storageLabel = health ? `${health.storage} vault` : "vault unknown";

  return (
    <View style={styles.root}>
      <View pointerEvents="none" style={styles.glowTop} />
      <View pointerEvents="none" style={styles.glowBottom} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 36 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void checkHealth();
            }}
            tintColor={colors.gold}
            colors={[colors.gold]}
          />
        }
      >
        {/* Brand row */}
        <View style={styles.brandRow}>
          <View style={styles.brandLeft}>
            <View style={styles.brandMark}>
              <AppText style={{ fontSize: 20 }}>🎁</AppText>
            </View>
            <View>
              <AppText variant="label" style={{ letterSpacing: 1.8 }}>
                Secret Santa, Sorted
              </AppText>
              <AppText variant="tiny">Winter Hacks 2026 · cross-city edition</AppText>
            </View>
          </View>
          <Pill label="Local demo" tone="mint" icon="●" />
        </View>

        {API_CONFIG_ERROR ? (
          <Banner
            tone="error"
            title="API URL is not configured"
            lines={[API_CONFIG_ERROR]}
            style={{ marginTop: 18 }}
          />
        ) : null}

        {/* Hero */}
        <View style={{ marginTop: 30, gap: 14 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Pill label="❄️ Six friends" tone="gold" />
            <Pill label="🏙️ Six cities" tone="gold" />
            <Pill label="🤫 Zero spoilers" tone="gold" />
          </View>
          <AppText style={styles.heroTitle}>
            Secret Santa,{"\n"}
            <AppText style={[styles.heroTitle, { color: colors.gold }]}>sorted.</AppText>
          </AppText>
          <AppText variant="subtitle" style={{ maxWidth: 500 }}>
            A privacy-first draw for friends who live far apart. One valid circle, a blind host,
            sealed addresses and a little elf magic when plans change.
          </AppText>
        </View>

        {/* Crew card */}
        <Card tone="gold" style={{ marginTop: 22, gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ flexDirection: "row" }}>
              {CREW.map((person, index) => (
                <View key={person.name} style={{ marginLeft: index === 0 ? 0 : -11 }}>
                  <Avatar emoji={person.emoji} size={38} tone="ink" ring />
                </View>
              ))}
            </View>
            <Pill label="WINTER26" tone="cranberry" style={{ marginLeft: "auto" }} />
          </View>
          <View>
            <AppText variant="heading">Priya's crew is already in the lobby</AppText>
            <AppText variant="small" style={{ marginTop: 3 }}>
              Priya, Dev, Neha, Omar, Ananya and Rohan are spread across six Indian cities — and one
              secret circle. Launch the seeded demo to walk through the whole night.
            </AppText>
          </View>
        </Card>

        {/* CTAs */}
        <View style={{ marginTop: 18, gap: 10 }}>
          <Button
            title={launching ? "Dealing the secrets…" : "Launch the WINTER26 demo"}
            icon="🎅"
            variant="gold"
            size="lg"
            full
            loading={launching}
            onPress={handleLaunch}
          />
          <AppText variant="tiny" center>
            Draw already run · seeded Elf Chat & gifts in motion · switch personas freely
          </AppText>

          <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
            <Button
              title="Create a room"
              icon="✨"
              variant="outline"
              style={{ flex: 1 }}
              onPress={() => {
                void hapticTap();
                router.push("/create");
              }}
            />
            <Button
              title="Join with a code"
              icon="🎟️"
              variant="outline"
              style={{ flex: 1 }}
              onPress={() => {
                void hapticTap();
                router.push("/join");
              }}
            />
          </View>
        </View>

        {actionError.length > 0 ? (
          <Banner
            tone="error"
            title="Couldn't launch the demo"
            lines={actionError}
            style={{ marginTop: 14 }}
          />
        ) : null}

        {/* API status */}
        <Card style={{ marginTop: 18, gap: 10 }} padded>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: checking ? colors.warn : online ? colors.mint : colors.danger,
              }}
            />
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong">
                {checking ? "Checking the local API…" : online ? "Local API connected" : "Local API offline"}
              </AppText>
              <AppText variant="tiny">
                {online
                  ? `${storageLabel} · ${aiLabel} · zero AWS credentials needed`
                  : healthError ?? "Start the API with npm run dev"}
              </AppText>
            </View>
            {!checking && !online ? (
              <Button title="Retry" size="sm" variant="soft" onPress={() => void checkHealth()} />
            ) : null}
          </View>
          <View style={styles.apiBaseRow}>
            <AppText variant="tiny" style={{ letterSpacing: 0.8, textTransform: "uppercase" }}>
              API base
            </AppText>
            <AppText variant="mono" style={{ flex: 1, textAlign: "right" }} numberOfLines={1}>
              {process.env.EXPO_PUBLIC_API_URL || API_BASE}
            </AppText>
          </View>
        </Card>

        {/* Feature grid */}
        <View style={{ marginTop: 28, marginBottom: 12, gap: 4 }}>
          <AppText variant="label">Why it's sorted</AppText>
          <AppText variant="title" style={{ fontSize: 26 }}>
            Secrets stay secret. Plans still work.
          </AppText>
        </View>
        <View style={styles.featureGrid}>
          {FEATURES.map((feature) => (
            <View key={feature.title} style={styles.featureCard}>
              <AppText style={{ fontSize: 22, lineHeight: 28 }}>{feature.icon}</AppText>
              <AppText variant="bodyStrong" style={{ marginTop: 8 }}>
                {feature.title}
              </AppText>
              <AppText variant="small" style={{ marginTop: 4, lineHeight: 18 }}>
                {feature.text}
              </AppText>
            </View>
          ))}
        </View>

        <View style={{ marginTop: 26, alignItems: "center", gap: 6 }}>
          <AppText variant="small" center>
            🎄 Runs 100% locally · no cloud account, no AWS keys
          </AppText>
          <AppText variant="tiny" center>
            Invite code for the demo room: WINTER26
          </AppText>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    paddingHorizontal: spacing.xl,
  },
  glowTop: {
    position: "absolute",
    top: -120,
    right: -100,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: "rgba(46,139,110,0.22)",
  },
  glowBottom: {
    position: "absolute",
    bottom: -140,
    left: -120,
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: "rgba(215,38,61,0.16)",
  },
  splash: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 24,
  },
  splashMark: {
    width: 92,
    height: 92,
    borderRadius: 46,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    marginBottom: 8,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  brandLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  brandMark: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  heroTitle: {
    fontFamily: fonts.display,
    fontSize: 46,
    lineHeight: 50,
    fontWeight: "700",
    color: colors.cream,
    letterSpacing: -1.2,
  },
  featureGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  featureCard: {
    flexGrow: 1,
    flexBasis: "47%",
    minWidth: 150,
    padding: 14,
    borderRadius: radii.lg,
    backgroundColor: "rgba(11,48,39,0.72)",
    borderWidth: 1,
    borderColor: colors.border,
  },
  apiBaseRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});

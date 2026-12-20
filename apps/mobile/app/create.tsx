import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Currency } from "@secret-santa/core";
import { CURRENCY_SYMBOL } from "@secret-santa/core";
import { AppText, Banner, Button, Card, ChipGroup, Field, Pill } from "@/components/ui";
import { errorLines } from "@/lib/api";
import { daysFromNowIso, deadlineLabel } from "@/lib/format";
import { hapticSuccess, hapticTap } from "@/lib/haptics";
import { useSession } from "@/state/SessionProvider";
import { colors, spacing } from "@/theme";

const CURRENCIES: { value: Currency; label: string }[] = [
  { value: "INR", label: "₹ INR" },
  { value: "USD", label: "$ USD" },
  { value: "EUR", label: "€ EUR" },
  { value: "GBP", label: "£ GBP" },
];

const DEADLINE_DAYS = ["3", "7", "14", "21"];

export default function CreateRoomScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { createRoom } = useSession();

  const [roomName, setRoomName] = useState("");
  const [hostName, setHostName] = useState("");
  const [city, setCity] = useState("");
  const [currency, setCurrency] = useState<Currency>("INR");
  const [budget, setBudget] = useState("1000");
  const [deadlineDays, setDeadlineDays] = useState("7");
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string[]>([]);

  const deadlineOptions = useMemo(
    () =>
      DEADLINE_DAYS.map((days) => ({
        value: days,
        label: days === "3" ? "In 3 days" : days === "7" ? "In 1 week" : days === "14" ? "In 2 weeks" : "In 3 weeks",
        sub: deadlineLabel(daysFromNowIso(Number(days))),
      })),
    [],
  );

  const submit = async () => {
    void hapticTap();
    const nextErrors: Record<string, string> = {};
    const budgetValue = Number(budget.replace(/,/g, ""));
    if (roomName.trim().length < 3) nextErrors.roomName = "Give the room a name of at least 3 characters.";
    if (hostName.trim().length < 2) nextErrors.hostName = "Tell your friends who's hosting.";
    if (city.trim().length < 2) nextErrors.city = "Which city are you in?";
    if (!Number.isFinite(budgetValue) || budgetValue <= 0) {
      nextErrors.budget = "Set a budget cap above zero.";
    } else if (budgetValue > 1_000_000) {
      nextErrors.budget = "That's a very generous cap — keep it under 1,000,000.";
    }
    setErrors(nextErrors);
    setServerError([]);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await createRoom({
        name: roomName.trim(),
        hostName: hostName.trim(),
        city: city.trim(),
        currency,
        budgetCap: budgetValue,
        shippingDeadline: daysFromNowIso(Number(deadlineDays)),
      });
      await hapticSuccess();
      router.replace("/room");
    } catch (error) {
      setServerError(errorLines(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 40 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.back}
        >
          <AppText variant="bodyStrong" color={colors.gold}>
            ‹ Back
          </AppText>
        </Pressable>

        <AppText variant="label">New room</AppText>
        <AppText variant="display" style={{ marginTop: 6 }}>
          Start a fresh circle
        </AppText>
        <AppText variant="subtitle" style={{ marginTop: 8 }}>
          You'll be the host — which means you run the draw, manage rules and can never peek at
          anyone's match, wishlist or address.
        </AppText>

        <Card style={{ marginTop: 22, gap: 16 }}>
          <Field
            label="Room name"
            placeholder="e.g. Design Team Xmas"
            value={roomName}
            onChangeText={setRoomName}
            error={errors.roomName}
            autoCapitalize="words"
            maxLength={60}
            returnKeyType="next"
          />
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Field
              label="Your name"
              placeholder="Asha"
              value={hostName}
              onChangeText={setHostName}
              error={errors.hostName}
              autoCapitalize="words"
              maxLength={40}
              containerStyle={{ flex: 1 }}
            />
            <Field
              label="Your city"
              placeholder="Chennai"
              value={city}
              onChangeText={setCity}
              error={errors.city}
              autoCapitalize="words"
              maxLength={60}
              containerStyle={{ flex: 1 }}
            />
          </View>

          <View style={{ gap: 8 }}>
            <AppText variant="label" color={colors.textMuted}>
              Currency
            </AppText>
            <ChipGroup options={CURRENCIES} value={currency} onChange={setCurrency} compact />
          </View>

          <Field
            label="Budget cap per gift"
            placeholder="1000"
            value={budget}
            onChangeText={setBudget}
            error={errors.budget}
            prefix={CURRENCY_SYMBOL[currency]}
            keyboardType="decimal-pad"
            hint="Every wishlist item and Gift Elf idea must stay within this cap."
          />

          <View style={{ gap: 6 }}>
            <AppText variant="label" color={colors.textMuted}>
              Shipping deadline
            </AppText>
            <ChipGroup
              options={deadlineOptions}
              value={deadlineDays}
              onChange={setDeadlineDays}
              compact
            />
            <AppText variant="tiny">
              Reminders go out for this deadline. You can pick the exact window here as a shortcut.
            </AppText>
          </View>
        </Card>

        {serverError.length > 0 ? (
          <Banner tone="error" title="Couldn't create the room" lines={serverError} style={{ marginTop: 14 }} />
        ) : null}

        <Button
          title={submitting ? "Setting up your room…" : "Create my room"}
          icon="✨"
          variant="gold"
          size="lg"
          full
          loading={submitting}
          onPress={() => void submit()}
          style={{ marginTop: 18 }}
        />

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14, justifyContent: "center" }}>
          <Pill label="Blind host" tone="mint" icon="🕶️" />
          <AppText variant="tiny" style={{ flexShrink: 1 }}>
            Even you won't see who got whom.
          </AppText>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: {
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
    paddingHorizontal: spacing.xl,
  },
  back: {
    alignSelf: "flex-start",
    paddingVertical: 8,
    paddingRight: 12,
    marginBottom: 8,
  },
});

import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Banner, Button, Card, Field } from "@/components/ui";
import { errorLines } from "@/lib/api";
import { hapticSuccess, hapticTap } from "@/lib/haptics";
import { useSession } from "@/state/SessionProvider";
import { colors, fonts, spacing } from "@/theme";

export default function JoinRoomScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { joinRoom } = useSession();

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string[]>([]);

  const submit = async () => {
    void hapticTap();
    const nextErrors: Record<string, string> = {};
    const normalized = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (normalized.length < 4) nextErrors.code = "Room codes are at least 4 characters (try WINTER26).";
    if (name.trim().length < 2) nextErrors.name = "What should your Santa call you?";
    if (city.trim().length < 2) nextErrors.city = "Which city should we send your gift to?";
    setErrors(nextErrors);
    setServerError([]);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await joinRoom(normalized, { name: name.trim(), city: city.trim() });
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

        <AppText variant="label">Join a room</AppText>
        <AppText variant="display" style={{ marginTop: 6 }}>
          You've got an invite
        </AppText>
        <AppText variant="subtitle" style={{ marginTop: 8 }}>
          Drop in the code your host shared. Your wishlist and address stay private — your Santa
          only sees them after they reveal your name.
        </AppText>

        <Card style={{ marginTop: 22, gap: 16 }}>
          <Field
            label="Room code"
            placeholder="WINTER26"
            value={code}
            onChangeText={(value) => setCode(value.toUpperCase())}
            error={errors.code}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={12}
            style={styles.codeInput}
            hint="Try WINTER26 to join the demo lobby — it's already seeded."
          />
          <Field
            label="Your name"
            placeholder="Riya"
            value={name}
            onChangeText={setName}
            error={errors.name}
            autoCapitalize="words"
            maxLength={40}
          />
          <Field
            label="Your city"
            placeholder="Kolkata"
            value={city}
            onChangeText={setCity}
            error={errors.city}
            autoCapitalize="words"
            maxLength={60}
            hint="Only your city is visible to the group before the reveal."
          />
        </Card>

        {serverError.length > 0 ? (
          <Banner tone="error" title="Couldn't join that room" lines={serverError} style={{ marginTop: 14 }} />
        ) : null}

        <Button
          title={submitting ? "Finding your seat…" : "Join the room"}
          icon="🎟️"
          variant="gold"
          size="lg"
          full
          loading={submitting}
          onPress={() => void submit()}
          style={{ marginTop: 18 }}
        />

        <View style={{ marginTop: 16 }}>
          <Banner
            tone="gold"
            icon="🔐"
            title="What leaves your screen?"
            lines={[
              "Before the reveal, the group only sees your name, avatar, city and whether you've added a wishlist or address.",
            ]}
          />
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
  codeInput: {
    fontFamily: fonts.mono,
    fontSize: 20,
    letterSpacing: 3,
    fontWeight: "700",
  },
});

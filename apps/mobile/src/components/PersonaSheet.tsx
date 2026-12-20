import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { API_BASE, errorLines } from "@/lib/api";
import { AppText, Avatar, Banner, Button, Divider, Pill, Sheet } from "@/components/ui";
import { hapticSuccess, hapticTap } from "@/lib/haptics";
import { useSession } from "@/state/SessionProvider";
import { useToast } from "@/state/ToastProvider";
import { colors, radii } from "@/theme";

type PendingAction = "reset" | "launch" | null;

export function PersonaSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const {
    session,
    personas,
    personasEnabled,
    switchPersona,
    launchDemo,
    resetDemo,
    signOut,
    refresh,
  } = useSession();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"reset" | "launch" | "signout" | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [error, setError] = useState<string[]>([]);

  if (!session) return null;
  const isWinterDemo = session.roomCode === "WINTER26";
  const activeId = session.participant.id;
  const current = personas.find((p) => p.id === activeId);

  const handleSwitch = async (personaId: string, name: string) => {
    if (personaId === activeId) {
      onClose();
      return;
    }
    void hapticTap();
    setBusyId(personaId);
    setError([]);
    try {
      await switchPersona(personaId);
      onClose();
      toast.show(`Now viewing as ${name}`, "success");
    } catch (err) {
      void refresh();
      setError(errorLines(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDemoAction = async (action: "reset" | "launch") => {
    setBusyAction(action);
    setError([]);
    try {
      if (action === "reset") {
        await resetDemo();
        toast.show("WINTER26 reset to a fresh lobby as Priya", "success");
      } else {
        await launchDemo();
        toast.show("Demo relaunched — draw done, chat and gifts seeded", "success");
      }
      await hapticSuccess();
      setPendingAction(null);
      onClose();
    } catch (err) {
      setError(errorLines(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSignOut = async () => {
    setBusyAction("signout");
    try {
      await signOut();
      onClose();
      router.replace("/");
    } finally {
      setBusyAction(null);
    }
  };

  const pendingTarget = pendingAction === "reset" ? "Reset to a fresh lobby?" : "Relaunch the demo?";

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={personasEnabled ? "Switch persona" : "Account"}
      subtitle={
        personasEnabled
          ? "Jump between screens to see exactly what each person sees. Demo-only shortcut."
          : `Signed in as ${session.participant.name} in room ${session.roomCode}.`
      }
    >
      {personasEnabled && personas.length > 0 ? (
        <View style={{ gap: 8 }}>
          {personas.map((person) => {
            const isCurrent = person.id === activeId;
            const busy = busyId === person.id;
            return (
              <Pressable
                key={person.id}
                onPress={() => void handleSwitch(person.id, person.name)}
                disabled={busyId !== null || busyAction !== null}
                accessibilityRole="button"
                accessibilityState={{ selected: isCurrent, disabled: busy }}
                style={({ pressed }) => [
                  styles.personaRow,
                  isCurrent ? styles.personaRowActive : null,
                  pressed ? { opacity: 0.8 } : null,
                ]}
              >
                <Avatar emoji={person.avatar} size={44} tone={isCurrent ? "gold" : "surface"} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <AppText variant="bodyStrong">{person.name}</AppText>
                    {person.isHost ? <Pill label="Host" tone="cranberry" /> : null}
                    {isCurrent ? <Pill label="You" tone="ink" /> : null}
                    {person.status === "replacement" ? (
                      <Pill
                        label={
                          person.replacedParticipantName
                            ? `For ${person.replacedParticipantName}`
                            : "Replacement"
                        }
                        tone="mint"
                      />
                    ) : null}
                  </View>
                  <AppText variant="small">{person.city}</AppText>
                </View>
                <AppText variant="bodyStrong" color={isCurrent ? colors.gold : colors.textMuted}>
                  {busy ? "…" : isCurrent ? "Viewing" : "›"}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Banner
          tone="info"
          icon="🔒"
          title="Demo personas are off"
          lines={["This server is running with ALLOW_DEMO_AUTH=false, so switch-persona shortcuts are disabled."]}
        />
      )}

      {isWinterDemo && personasEnabled ? (
        <View style={{ marginTop: 16, gap: 10 }}>
          <Divider />
          <AppText variant="label">Demo controls · WINTER26</AppText>
          {pendingAction ? (
            <View style={styles.confirmBox}>
              <AppText variant="bodyStrong">{pendingTarget}</AppText>
              <AppText variant="small">
                {pendingAction === "reset"
                  ? "This wipes the draw, chat and any dropouts, and signs you back in as Priya in the lobby."
                  : "This rebuilds WINTER26 with the deterministic draw, seeded Elf Chat and two gifts in motion."}
              </AppText>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Button
                  title="Cancel"
                  variant="soft"
                  size="sm"
                  style={{ flex: 1 }}
                  disabled={busyAction !== null}
                  onPress={() => setPendingAction(null)}
                />
                <Button
                  title={pendingAction === "reset" ? "Yes, reset" : "Yes, relaunch"}
                  variant={pendingAction === "reset" ? "danger" : "gold"}
                  size="sm"
                  loading={busyAction !== null}
                  style={{ flex: 1.3 }}
                  onPress={() => void handleDemoAction(pendingAction)}
                />
              </View>
            </View>
          ) : (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button
                title="Reset lobby"
                icon="♻️"
                variant="soft"
                size="sm"
                style={{ flex: 1 }}
                onPress={() => setPendingAction("reset")}
                disabled={busyId !== null || busyAction !== null}
              />
              <Button
                title="Relaunch demo"
                icon="🚀"
                variant="soft"
                size="sm"
                style={{ flex: 1 }}
                onPress={() => setPendingAction("launch")}
                disabled={busyId !== null || busyAction !== null}
              />
            </View>
          )}
        </View>
      ) : null}

      {error.length > 0 ? (
        <Banner tone="error" title="That didn't work" lines={error} style={{ marginTop: 12 }} />
      ) : null}

      <View style={{ marginTop: 16, gap: 10 }}>
        <Divider />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Avatar emoji={current?.avatar ?? session.participant.avatar} size={34} tone="ink" />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong" style={{ fontSize: 13.5 }}>
              {session.participant.name} · {session.roomCode}
            </AppText>
            <AppText variant="tiny" numberOfLines={1}>
              API {API_BASE}
            </AppText>
          </View>
        </View>
        <Button
          title="Sign out & leave this room"
          icon="🚪"
          variant="danger"
          size="sm"
          full
          loading={busyAction === "signout"}
          onPress={() => void handleSignOut()}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  personaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: radii.lg,
    backgroundColor: "rgba(255,255,255,0.035)",
    borderWidth: 1.5,
    borderColor: "transparent",
  },
  personaRowActive: {
    backgroundColor: "rgba(244,201,93,0.10)",
    borderColor: "rgba(244,201,93,0.55)",
  },
  confirmBox: {
    gap: 8,
    padding: 12,
    borderRadius: radii.lg,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
});

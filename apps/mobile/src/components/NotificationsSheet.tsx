import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { NotificationRecord } from "@secret-santa/core";
import { API_BASE, errorLines } from "@/lib/api";
import { api } from "@/lib/endpoints";
import { timeAgo } from "@/lib/format";
import { AppText, Banner, Button, Divider, Loader, Pill, Sheet, type PillTone } from "@/components/ui";
import { useSession } from "@/state/SessionProvider";
import { colors, radii } from "@/theme";

const TEMPLATE_META: Record<string, { icon: string; label: string }> = {
  "draw.match-ready": { icon: "🎲", label: "Draw ready" },
  "dropout.reassigned": { icon: "🔁", label: "Match updated" },
  "replacement.welcome": { icon: "👋", label: "Welcome aboard" },
  "reminder.shipping": { icon: "⏰", label: "Shipping reminder" },
};

const STATUS_META: Record<NotificationRecord["status"], { label: string; tone: PillTone }> = {
  captured: { label: "Captured · outbox", tone: "gold" },
  sent: { label: "Sent via SES", tone: "mint" },
  queued: { label: "Queued", tone: "neutral" },
  failed: { label: "Failed", tone: "danger" },
};

export function NotificationsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { session } = useSession();
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError([]);
    try {
      const result = await api.notifications(session.token, session.roomCode);
      const sorted = [...result.notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setItems(sorted);
    } catch (err) {
      setError(errorLines(err));
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    if (visible) void load();
  }, [visible, load]);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Your outbox"
      subtitle="Only notifications addressed to you appear here — never anyone else's."
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <AppText variant="small">
          {items.length > 0 ? `${items.length} notification${items.length === 1 ? "" : "s"}` : "Nothing yet"}
        </AppText>
        <Button title="Refresh" icon="↻" size="sm" variant="ghost" onPress={() => void load()} loading={loading && items.length > 0} />
      </View>

      {error.length > 0 ? (
        <Banner tone="error" title="Couldn't load your outbox" lines={error} style={{ marginBottom: 10 }} />
      ) : null}

      {loading && items.length === 0 ? (
        <Loader label="Checking the mailroom…" />
      ) : items.length === 0 ? (
        <View style={styles.empty}>
          <AppText style={{ fontSize: 34, lineHeight: 42 }}>📭</AppText>
          <AppText variant="bodyStrong">No notifications yet</AppText>
          <AppText variant="small" center>
            Once the host runs the draw — or your match changes after a dropout — your private
            emails land here.
          </AppText>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {items.map((notification) => {
            const meta = TEMPLATE_META[notification.template] ?? { icon: "✉️", label: notification.template };
            const status = STATUS_META[notification.status] ?? STATUS_META.queued;
            return (
              <View key={notification.id} style={styles.card}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View style={styles.iconWrap}>
                    <AppText style={{ fontSize: 18 }}>{meta.icon}</AppText>
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText variant="bodyStrong" style={{ fontSize: 14 }}>
                      {notification.subject}
                    </AppText>
                    <AppText variant="tiny">
                      {meta.label} · {timeAgo(notification.createdAt)} · to {notification.to}
                    </AppText>
                  </View>
                </View>
                <AppText variant="small" style={{ marginTop: 8 }}>
                  {notification.body}
                </AppText>
                <View style={styles.footer}>
                  <Pill label={status.label} tone={status.tone} />
                  <AppText variant="mono" style={{ fontSize: 10.5, flex: 1, textAlign: "right" }} numberOfLines={1}>
                    {notification.template}
                  </AppText>
                </View>
              </View>
            );
          })}
        </View>
      )}

      <View style={{ marginTop: 14 }}>
        <Banner
          tone="gold"
          icon="📮"
          title="Local outbox mode"
          lines={[
            `With SES off, every email is captured on this machine at ${API_BASE} — nothing is ever actually sent. Privacy is enforced before anything is queued.`,
          ]}
        />
        <Divider style={{ marginTop: 14 }} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 12,
    borderRadius: radii.lg,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1,
    borderColor: colors.border,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
  },
  empty: {
    alignItems: "center",
    gap: 6,
    paddingVertical: 26,
    paddingHorizontal: 16,
  },
});

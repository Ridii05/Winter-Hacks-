import React from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import type { PublicParticipant, RoomSummary } from "@secret-santa/core";
import { AppText, Avatar, Button, Card, Divider, Pill, ProgressBar, SectionTitle, StatTile } from "@/components/ui";
import { deadlineLabel, money, timeAgo, timeLeft } from "@/lib/format";
import { colors, radii, spacing } from "@/theme";
import type { ChatRole, RoomTab } from "./navigation";

const AUDIT_ICONS: Record<string, string> = {
  "room.created": "🏠",
  "participant.joined": "👋",
  "exclusion.added": "🚫",
  "exclusion.removed": "🧹",
  "vault.sealed": "🔐",
  "wishlist.updated": "📝",
  "draw.completed": "🎲",
  "match.revealed": "👀",
  "parcel.updated": "📦",
  "participant.dropped": "🚪",
  "dropout.repaired": "✂️",
  "reassignment.sent": "🔁",
  "replacement.added": "➕",
  "reminder.sent": "⏰",
};

const GIFT_STEPS = ["matched", "ordered", "shipped", "delivered"] as const;
const GIFT_LABELS: Record<string, string> = {
  matched: "Matched",
  ordered: "Ordered",
  shipped: "Shipped",
  delivered: "Delivered",
};
const GIFT_HEADLINES: Record<string, string> = {
  matched: "Your Santa knows who you are. Gift prep is underway.",
  ordered: "A gift for you has been ordered. 🎁",
  shipped: "Your gift is on its way! 🚚",
  delivered: "Your gift has arrived. 🎉",
};

interface Props {
  summary: RoomSummary;
  refreshing: boolean;
  onRefresh: () => void;
  goTo: (tab: RoomTab, chatRole?: ChatRole | null) => void;
}

export function OverviewTab({ summary, refreshing, onRefresh, goTo }: Props) {
  const { room, viewer, progress, participants } = summary;
  const drawn = summary.draw.status === "complete";
  const host = participants.find((p) => p.isHost);
  const active = participants.filter((p) => p.status !== "dropped");
  const ordered = [...active, ...participants.filter((p) => p.status === "dropped")];
  const deadline = timeLeft(room.shippingDeadline);
  const wishlistReady = active.filter((p) => p.hasWishlist).length;
  const addressReady = active.filter((p) => p.hasShippingAddress).length;

  const subtitle = drawn
    ? viewer.isHost
      ? "The circle is sealed. You keep the mechanics moving — and you still can't peek at a single match."
      : "The draw is done. Only your screen can open your match, and your Santa stays anonymous."
    : viewer.isHost
      ? "You're hosting. Set the rules, gather wishlists, then run the draw when everyone's in."
      : `${host?.name ?? "The host"} will run the draw soon. Add your wishlist so your Santa has clues.`;

  const incoming = summary.incomingGift;
  const incomingIndex = incoming ? GIFT_STEPS.indexOf(incoming.status) : -1;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={colors.gold}
          colors={[colors.gold]}
          progressBackgroundColor={colors.surface}
        />
      }
    >
      {/* Greeting */}
      <View style={{ gap: 6 }}>
        <AppText variant="label">
          Room {room.code} · {drawn ? "Drawn" : "Lobby"}
        </AppText>
        <AppText variant="display">
          Hey {viewer.name} <AppText style={{ fontSize: 30 }}>{viewer.avatar}</AppText>
        </AppText>
        <AppText variant="subtitle">{subtitle}</AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 }}>
          <Pill
            label={deadline.label || deadlineLabel(room.shippingDeadline)}
            tone={deadline.past ? "danger" : deadline.days < 1 ? "warn" : "gold"}
            icon="⏳"
          />
          {viewer.isHost ? <Pill label="You're host" tone="cranberry" icon="🛡️" /> : null}
          {viewer.status === "replacement" ? <Pill label="Replacement" tone="mint" icon="➕" /> : null}
          <Pill label={`${progress.activeCount} in the circle`} tone="neutral" icon="🎄" />
        </View>
      </View>

      {/* Draw pending */}
      {!drawn ? (
        <Card tone="gold" style={{ marginTop: 18, gap: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={styles.bigIcon}>
              <AppText style={{ fontSize: 28 }}>🎲</AppText>
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="heading">The draw hasn't run yet</AppText>
              <AppText variant="small" style={{ marginTop: 2 }}>
                A valid circle needs at least 3 people and a way around every off-limits rule.
              </AppText>
            </View>
          </View>

          <View style={{ gap: 8 }}>
            <RowStat label="Wishlists added" value={`${wishlistReady} of ${active.length}`} />
            <ProgressBar value={wishlistReady} max={active.length} tone="gold" />
            <RowStat label="Addresses sealed" value={`${addressReady} of ${active.length}`} />
            <ProgressBar value={addressReady} max={active.length} tone="mint" />
          </View>

          {viewer.isHost ? (
            <Button
              title="Open host control room"
              icon="🛡️"
              variant="gold"
              size="lg"
              full
              onPress={() => goTo("host")}
            />
          ) : (
            <Button
              title="Polish my wishlist"
              icon="🎁"
              variant="gold"
              full
              onPress={() => goTo("wishlist")}
            />
          )}
        </Card>
      ) : (
        <>
          {/* Stats */}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 18 }}>
            <StatTile
              label="Matched Santas"
              value={`${progress.matchedCount}/${progress.activeCount}`}
              icon="🎯"
              tone="gold"
            />
            <StatTile label="Matches revealed" value={progress.revealedCount} icon="👀" />
            <StatTile label="Gifts in motion" value={progress.giftsInMotion} icon="🚚" tone="cranberry" />
            <StatTile label="Delivered" value={progress.giftsDelivered} icon="🎉" />
          </View>

          <Card style={{ marginTop: 12, gap: 8 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <AppText variant="bodyStrong">Reveal progress</AppText>
              <AppText variant="small">
                {progress.revealedCount} of {progress.activeCount} opened their match
              </AppText>
            </View>
            <ProgressBar value={progress.revealedCount} max={progress.activeCount} tone="gold" height={10} />
            <AppText variant="tiny">
              Nobody — not even the host — can see who has revealed or who they got.
            </AppText>
          </Card>

          {/* Incoming gift */}
          <Card style={{ marginTop: 12, gap: 10 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={styles.bigIcon}>
                <AppText style={{ fontSize: 24 }}>🎁</AppText>
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="label">Coming your way</AppText>
                <AppText variant="bodyStrong" style={{ marginTop: 2 }}>
                  {incoming ? GIFT_HEADLINES[incoming.status] : "No gift is headed your way right now."}
                </AppText>
              </View>
            </View>
            {incoming ? (
              <>
                <ProgressBar value={Math.max(0, incomingIndex) + 1} max={4} tone="mint" />
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  {GIFT_STEPS.map((step, index) => {
                    const reached = index <= incomingIndex;
                    const isCurrent = index === incomingIndex;
                    return (
                      <View key={step} style={{ alignItems: "center", flex: 1, gap: 4 }}>
                        <View
                          style={{
                            width: 12,
                            height: 12,
                            borderRadius: 6,
                            backgroundColor: reached ? colors.mint : "rgba(255,255,255,0.12)",
                            borderWidth: isCurrent ? 2 : 0,
                            borderColor: colors.gold,
                          }}
                        />
                        <AppText
                          variant="tiny"
                          color={isCurrent ? colors.cream : reached ? colors.mint : colors.textDim}
                          style={{ fontWeight: isCurrent ? "800" : "600" }}
                        >
                          {GIFT_LABELS[step]}
                        </AppText>
                      </View>
                    );
                  })}
                </View>
                <AppText variant="tiny">
                  Tracked anonymously — your Santa's name, city and clues stay sealed.
                </AppText>
              </>
            ) : null}
          </Card>

          <Button
            title="Open my match"
            icon="🎴"
            variant="gold"
            size="lg"
            full
            style={{ marginTop: 12 }}
            onPress={() => goTo("match")}
          />
        </>
      )}

      {/* Circle */}
      <SectionTitle
        title="Who's in the circle"
        kicker="The crew"
        style={{ marginTop: 26 }}
        right={<Pill label={`${active.length} active`} tone="mint" />}
      />
      <Card padded={false} style={{ overflow: "hidden" }}>
        {ordered.map((person, index) => (
          <View key={person.id}>
            {index > 0 ? <Divider style={{ marginHorizontal: 14 }} /> : null}
            <ParticipantRow person={person} viewerId={viewer.participantId} />
          </View>
        ))}
      </Card>

      {/* Shipping deadline */}
      <Card style={{ marginTop: 12, gap: 4 }}>
        <AppText variant="label">Shipping deadline</AppText>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <AppText variant="bodyStrong">{deadlineLabel(room.shippingDeadline)}</AppText>
          <Pill label={deadline.past ? "Passed" : deadline.label} tone={deadline.past ? "danger" : "gold"} />
        </View>
        <AppText variant="tiny">
          Keep gifts within {money(room.budgetCap, room.currency)} each — every wishlist item is
          checked against the cap.
        </AppText>
      </Card>

      {/* Audit */}
      <SectionTitle
        title="Room activity"
        kicker="Spoiler-free log"
        style={{ marginTop: 26 }}
        right={<Pill label={`${summary.audit.length} events`} tone="neutral" />}
      />
      <Card style={{ gap: 12 }}>
        {summary.audit.slice(0, 8).map((event) => (
          <View key={event.id} style={{ flexDirection: "row", gap: 10 }}>
            <View style={styles.auditIcon}>
              <AppText style={{ fontSize: 13 }}>{AUDIT_ICONS[event.type] ?? "•"}</AppText>
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="small" color={colors.text} style={{ lineHeight: 19 }}>
                {event.message}
              </AppText>
              <AppText variant="tiny" style={{ marginTop: 1 }}>
                {timeAgo(event.createdAt)}
                {event.actorName ? ` · ${event.actorName}` : ""}
                {event.visibility === "private" ? " · only visible to you" : ""}
              </AppText>
            </View>
          </View>
        ))}
        {summary.audit.length === 0 ? (
          <AppText variant="small">Nothing has happened yet. Add a wishlist to get things rolling.</AppText>
        ) : (
          <AppText variant="tiny">
            Matches, names and addresses never appear in this log — even for the host.
          </AppText>
        )}
      </Card>
    </ScrollView>
  );
}

function RowStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      <AppText variant="small">{label}</AppText>
      <AppText variant="bodyStrong" style={{ fontSize: 13.5 }}>
        {value}
      </AppText>
    </View>
  );
}

function ParticipantRow({ person, viewerId }: { person: PublicParticipant; viewerId: string }) {
  const dropped = person.status === "dropped";
  return (
    <View style={[styles.personRow, dropped ? { opacity: 0.55 } : null]}>
      <Avatar emoji={person.avatar} size={42} tone={person.isHost ? "gold" : "surface"} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <AppText variant="bodyStrong">{person.name}</AppText>
          {person.id === viewerId ? <Pill label="You" tone="ink" /> : null}
          {person.isHost ? <Pill label="Host" tone="cranberry" /> : null}
          {dropped ? <Pill label="Dropped out" tone="danger" /> : null}
          {person.status === "replacement" ? (
            <Pill
              label={person.replacedParticipantName ? `For ${person.replacedParticipantName}` : "Replacement"}
              tone="mint"
            />
          ) : null}
        </View>
        <AppText variant="small">{person.city}</AppText>
      </View>
      {dropped ? (
        <AppText variant="tiny">left the circle</AppText>
      ) : (
        <View style={{ alignItems: "flex-end", gap: 2 }}>
          <AppText variant="tiny" color={person.hasWishlist ? colors.mint : colors.textDim}>
            {person.hasWishlist ? `🎁 ${person.wishlistItemCount} idea${person.wishlistItemCount === 1 ? "" : "s"}` : "🎁 no wishlist"}
          </AppText>
          <AppText variant="tiny" color={person.hasShippingAddress ? colors.mint : colors.textDim}>
            {person.hasShippingAddress ? "🔐 address sealed" : "🔐 no address"}
          </AppText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 150,
  },
  bigIcon: {
    width: 48,
    height: 48,
    borderRadius: radii.lg,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  personRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  auditIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 1,
  },
});

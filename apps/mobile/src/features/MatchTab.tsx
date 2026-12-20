import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import {
  PARCEL_STEPS,
  type MatchView,
  type ParcelStatus,
} from "@secret-santa/core";
import {
  AppText,
  Avatar,
  Banner,
  Button,
  Card,
  Divider,
  EmptyState,
  Loader,
  Pill,
  SectionTitle,
} from "@/components/ui";
import { errorLines } from "@/lib/api";
import { api } from "@/lib/endpoints";
import { deadlineLabel, money, timeAgo } from "@/lib/format";
import { hapticReveal, hapticSuccess, hapticTap } from "@/lib/haptics";
import { useSession } from "@/state/SessionProvider";
import { useToast } from "@/state/ToastProvider";
import { colors, radii, spacing } from "@/theme";
import { GiftElfSheet } from "./GiftElfSheet";
import type { ChatRole } from "./navigation";

const STEP_META: Record<ParcelStatus, { label: string; icon: string; blurb: string; next?: ParcelStatus }> = {
  matched: {
    label: "Matched",
    icon: "🎯",
    blurb: "You've revealed your giftee. Time to pick the perfect thing.",
    next: "ordered",
  },
  ordered: {
    label: "Ordered",
    icon: "🛒",
    blurb: "Order placed. Your giftee can see a gift is being prepared — never who sent it.",
    next: "shipped",
  },
  shipped: {
    label: "Shipped",
    icon: "🚚",
    blurb: "On its way across cities. Your giftee sees “on its way”, nothing more.",
    next: "delivered",
  },
  delivered: {
    label: "Delivered",
    icon: "🎉",
    blurb: "Delivered! Another Secret Santa successfully sorted.",
  },
};

interface Props {
  goToChat: (role: ChatRole) => void;
  onChanged: () => void;
}

export function MatchTab({ goToChat, onChanged }: Props) {
  const { session, summary } = useSession();
  const toast = useToast();

  const [match, setMatch] = useState<MatchView | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string[]>([]);
  const [revealing, setRevealing] = useState(false);
  const [revealError, setRevealError] = useState<string[]>([]);
  const [elfOpen, setElfOpen] = useState(false);
  const [parcelBusy, setParcelBusy] = useState<ParcelStatus | null>(null);
  const [parcelError, setParcelError] = useState<string[]>([]);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setLoadError([]);
    try {
      const view = await api.match(session.token, session.roomCode);
      if (mounted.current) setMatch(view);
    } catch (error) {
      if (mounted.current) setLoadError(errorLines(error));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  const reveal = async () => {
    if (!session) return;
    void hapticTap();
    setRevealing(true);
    setRevealError([]);
    try {
      const response = await api.reveal(session.token, session.roomCode);
      if (!mounted.current) return;
      setMatch(response.match);
      await hapticReveal();
      toast.show("Match revealed — for your eyes only 🤫", "success");
      onChanged();
    } catch (error) {
      setRevealError(errorLines(error));
    } finally {
      if (mounted.current) setRevealing(false);
    }
  };

  const setParcel = async (status: ParcelStatus) => {
    if (!session || !match?.edge) return;
    if (status === match.edge.parcelStatus || parcelBusy) return;
    void hapticTap();
    setParcelBusy(status);
    setParcelError([]);
    try {
      const updated = await api.updateParcel(session.token, session.roomCode, status);
      if (!mounted.current) return;
      setMatch(updated);
      if (status === "delivered") {
        await hapticSuccess();
        toast.show("Marked as delivered 🎉", "success");
      } else {
        toast.show(
          status === "ordered"
            ? "Marked as ordered — your giftee's progress tracker updated."
            : status === "shipped"
              ? "Marked as shipped 🚚"
              : "Parcel reset to matched.",
          "success",
        );
      }
      onChanged();
    } catch (error) {
      setParcelError(errorLines(error));
    } finally {
      if (mounted.current) setParcelBusy(null);
    }
  };

  if (loading) {
    return (
      <View style={{ paddingTop: 50 }}>
        <Loader label="Checking the vault…" />
      </View>
    );
  }

  if (loadError.length > 0) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Banner tone="error" title="Couldn't open your match" lines={loadError} />
        <Button title="Try again" icon="↻" variant="soft" full style={{ marginTop: 12 }} onPress={() => void load()} />
      </ScrollView>
    );
  }

  if (!match || !match.hasMatch) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <AppText variant="label">My match</AppText>
        <AppText variant="title" style={{ marginTop: 4, marginBottom: 16 }}>
          Nothing sealed for you yet
        </AppText>
        <EmptyState
          emoji="🎲"
          title="No match to reveal"
          body="Once the host runs the draw, your giftee appears here — sealed until you tap reveal. If you joined after the draw, ask the host to add you as a replacement."
        />
      </ScrollView>
    );
  }

  /* ------------------------------ sealed state ----------------------------- */

  if (!match.revealed) {
    return (
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <AppText variant="label">My match</AppText>
        <AppText variant="title" style={{ marginTop: 4 }}>
          A name is waiting for you
        </AppText>

        <Card tone="gold" style={styles.sealedCard}>
          <View style={styles.sealRing}>
            <View style={styles.sealRingInner}>
              <AppText style={{ fontSize: 54, lineHeight: 66 }}>🎁</AppText>
            </View>
          </View>
          <Pill label="Sealed · for your eyes only" tone="ink" icon="🔒" style={{ alignSelf: "center", marginTop: 16 }} />
          <AppText variant="heading" center style={{ marginTop: 12 }}>
            Your match is still wrapped
          </AppText>
          <AppText variant="small" center style={{ marginTop: 6, maxWidth: 340 }}>
            Tap reveal when you're ready. The name, wishlist and shipping address stay hidden from
            everyone else — including the host — and only appear on your screen.
          </AppText>

          {match.edge ? (
            <AppText variant="tiny" center style={{ marginTop: 12 }}>
              Assignment sealed {timeAgo(match.edge.createdAt)} · budget {money(match.budgetCap, match.currency)}
            </AppText>
          ) : null}

          {revealError.length > 0 ? (
            <Banner tone="error" title="Couldn't reveal" lines={revealError} style={{ marginTop: 14 }} />
          ) : null}

          <Button
            title={revealing ? "Opening…" : "Reveal my match"}
            icon="✨"
            variant="gold"
            size="lg"
            full
            loading={revealing}
            onPress={() => void reveal()}
            style={{ marginTop: 16 }}
          />
          <AppText variant="tiny" center style={{ marginTop: 10 }}>
            The group only learns that you unlocked your match — never who it is.
          </AppText>
        </Card>

        <Banner
          tone="info"
          icon="🤫"
          title="Why the wait?"
          lines={[
            "A draw only feels fair when no one can peek before they're ready. The host can see your reveal progress as a number, nothing more.",
          ]}
          style={{ marginTop: 14 }}
        />
      </ScrollView>
    );
  }

  /* ------------------------------ revealed state --------------------------- */

  const giftee = match.giftee;
  const edge = match.edge;
  if (!giftee || !edge) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <EmptyState emoji="🎁" title="Your match moved" body="The circle changed and your new giftee isn't available yet. Pull to refresh from the Overview tab." />
      </ScrollView>
    );
  }

  const stepIndex = Math.max(0, PARCEL_STEPS.indexOf(edge.parcelStatus));
  const stepMeta = STEP_META[edge.parcelStatus];
  const wishlistTotal = giftee.wishlist.reduce((sum, item) => sum + item.price, 0);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <AppText variant="label">Your giftee · revealed</AppText>
        <AppText variant="title" style={{ marginTop: 4 }}>
          It's {giftee.name}! <AppText style={{ fontSize: 24 }}>{giftee.avatar}</AppText>
        </AppText>
        <AppText variant="subtitle" style={{ marginTop: 6 }}>
          {edge.revealedAt ? `Unlocked ${timeAgo(edge.revealedAt)}. ` : ""}
          Only your screen shows this. Keep their wishlist and address to yourself.
        </AppText>

        {/* Hero card */}
        <Card tone="raised" style={{ marginTop: 16, gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Avatar emoji={giftee.avatar} size={64} tone="gold" />
            <View style={{ flex: 1 }}>
              <AppText variant="title" style={{ fontSize: 26 }}>
                {giftee.name}
              </AppText>
              <AppText variant="small">
                {giftee.city} · ships by {deadlineLabel(match.shippingDeadline)}
              </AppText>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                <Pill label={`Budget ${money(match.budgetCap, match.currency)}`} tone="gold" icon="💰" />
                {giftee.status === "replacement" ? <Pill label="Replacement" tone="mint" icon="➕" /> : null}
              </View>
            </View>
          </View>
        </Card>

        {giftee.allergies.trim() ? (
          <Banner
            tone="error"
            icon="🚨"
            title="Allergy & dietary alert"
            lines={[giftee.allergies]}
            style={{ marginTop: 12 }}
          />
        ) : null}

        {/* Good to know */}
        <SectionTitle title="Good to know" kicker="Don't guess" style={{ marginTop: 22 }} />
        <Card style={{ gap: 12 }}>
          <InfoRow icon="🚫" label="Please avoid" value={giftee.dislikes.trim() || "Nothing mentioned"} />
          <Divider />
          <InfoRow icon="📏" label="Sizes" value={giftee.sizes.trim() || "Not shared"} />
          <Divider />
          <View style={{ gap: 6 }}>
            <AppText variant="label" color={colors.textMuted}>
              ✨ Interests
            </AppText>
            {giftee.interests.length > 0 ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {giftee.interests.map((interest) => (
                  <View key={interest} style={styles.tag}>
                    <AppText variant="small" color={colors.cream} style={{ fontSize: 12 }}>
                      {interest}
                    </AppText>
                  </View>
                ))}
              </View>
            ) : (
              <AppText variant="small">Not shared yet — ask in Elf Chat.</AppText>
            )}
          </View>
        </Card>

        {/* Wishlist */}
        <SectionTitle
          title="Their wishlist"
          kicker="Saved privately for you"
          style={{ marginTop: 22 }}
          right={<Pill label={`${giftee.wishlist.length} idea${giftee.wishlist.length === 1 ? "" : "s"}`} tone="neutral" />}
        />
        <Card style={{ gap: 12 }}>
          {giftee.wishlist.length === 0 ? (
            <View style={{ alignItems: "center", gap: 4, paddingVertical: 8 }}>
              <AppText style={{ fontSize: 26 }}>📝</AppText>
              <AppText variant="bodyStrong">{giftee.name} hasn't added wishes yet</AppText>
              <AppText variant="small" center>
                Ask them in Elf Chat, or let the Gift Elf brainstorm from their clues.
              </AppText>
            </View>
          ) : (
            giftee.wishlist.map((item, index) => (
              <View key={item.id} style={{ flexDirection: "row", gap: 10 }}>
                <View style={styles.rank}>
                  <AppText variant="bodyStrong" color={colors.gold} style={{ fontSize: 12 }}>
                    {index + 1}
                  </AppText>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                    <AppText variant="bodyStrong" style={{ flex: 1 }}>
                      {item.title}
                    </AppText>
                    <AppText variant="bodyStrong" color={colors.gold}>
                      {money(item.price, match.currency)}
                    </AppText>
                  </View>
                  {item.notes ? (
                    <AppText variant="small" style={{ marginTop: 2 }}>
                      {item.notes}
                    </AppText>
                  ) : null}
                  {item.tags.length > 0 ? (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                      {item.tags.map((tag) => (
                        <View key={tag} style={styles.tag}>
                          <AppText variant="tiny">{tag}</AppText>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              </View>
            ))
          )}
          {giftee.wishlist.length > 1 ? (
            <>
              <Divider />
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <AppText variant="small">If you bought everything</AppText>
                <AppText variant="small" color={colors.textMuted}>
                  {money(wishlistTotal, match.currency)}
                </AppText>
              </View>
            </>
          ) : null}
          <AppText variant="tiny">
            Pick one idea or a small bundle — the budget cap of {money(match.budgetCap, match.currency)} applies per gift.
          </AppText>
        </Card>

        <Button
          title="Ask the Gift Elf for ideas"
          icon="✨"
          variant="gold"
          size="lg"
          full
          style={{ marginTop: 14 }}
          onPress={() => {
            if (!session) return;
            setElfOpen(true);
          }}
        />
        <Button
          title={`Message ${giftee.name} anonymously`}
          icon="💬"
          variant="outline"
          full
          style={{ marginTop: 8 }}
          onPress={() => goToChat("santa")}
        />

        {/* Shipping */}
        <SectionTitle title="Shipping vault" kicker="Only you can see this" style={{ marginTop: 24 }} />
        {giftee.shipping ? (
          <Card style={{ gap: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <AppText variant="bodyStrong">Ships to {giftee.name}</AppText>
              <Pill label="Released to you" tone="mint" icon="🔓" />
            </View>
            <AppText variant="body" style={{ marginTop: 4 }}>
              {giftee.shipping.line1}
            </AppText>
            {giftee.shipping.line2 ? <AppText variant="body">{giftee.shipping.line2}</AppText> : null}
            <AppText variant="body">
              {[giftee.shipping.city, giftee.shipping.state, giftee.shipping.postalCode]
                .filter(Boolean)
                .join(", ")}
            </AppText>
            <AppText variant="body">{giftee.shipping.country}</AppText>
            {giftee.shipping.phone ? (
              <AppText variant="small" style={{ marginTop: 2 }}>
                Courier phone: {giftee.shipping.phone}
              </AppText>
            ) : null}
            <AppText variant="tiny" style={{ marginTop: 6 }}>
              Treat this like a sealed envelope: don't forward it, screenshot it or share it.
            </AppText>
          </Card>
        ) : (
          <Card tone="dashed" style={{ gap: 6, alignItems: "center", paddingVertical: 18 }}>
            <AppText style={{ fontSize: 24 }}>📭</AppText>
            <AppText variant="bodyStrong">No address sealed yet</AppText>
            <AppText variant="small" center>
              {giftee.name} hasn't added a shipping address. Nudge them in Elf Chat — the moment they
              seal one, it appears right here for you only.
            </AppText>
          </Card>
        )}

        {/* Parcel progress */}
        <SectionTitle title="Gift progress" kicker="Keep your giftee in the loop" style={{ marginTop: 24 }} />
        <Card style={{ gap: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={styles.stepIconWrap}>
              <AppText style={{ fontSize: 24 }}>{stepMeta.icon}</AppText>
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="label">{stepMeta.label}</AppText>
              <AppText variant="small" style={{ marginTop: 2 }}>
                {stepMeta.blurb}
              </AppText>
            </View>
          </View>

          <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
            {PARCEL_STEPS.map((step, index) => {
              const reached = index <= stepIndex;
              const isCurrent = index === stepIndex;
              const meta = STEP_META[step];
              return (
                <Pressable
                  key={step}
                  onPress={() => void setParcel(step)}
                  disabled={parcelBusy !== null}
                  accessibilityRole="button"
                  accessibilityLabel={`Mark gift as ${meta.label}`}
                  accessibilityState={{ selected: isCurrent, disabled: parcelBusy !== null }}
                  style={({ pressed }) => [{ flex: 1, alignItems: "center", gap: 6, opacity: pressed ? 0.7 : 1 }]}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", width: "100%" }}>
                    <View style={[styles.stepLine, { backgroundColor: index === 0 ? "transparent" : reached ? colors.gold : "rgba(255,255,255,0.12)" }]} />
                    <View
                      style={[
                        styles.stepDot,
                        reached ? { backgroundColor: colors.gold, borderColor: colors.goldSoft } : null,
                        isCurrent ? { borderColor: colors.cream, borderWidth: 2.5 } : null,
                      ]}
                    >
                      {parcelBusy === step ? (
                        <AppText variant="tiny" color={colors.ink} style={{ fontWeight: "900", lineHeight: 14 }}>
                          …
                        </AppText>
                      ) : reached ? (
                        <AppText variant="tiny" color={colors.ink} style={{ fontWeight: "900", lineHeight: 14 }}>
                          ✓
                        </AppText>
                      ) : null}
                    </View>
                    <View style={[styles.stepLine, { backgroundColor: index === PARCEL_STEPS.length - 1 ? "transparent" : index < stepIndex ? colors.gold : "rgba(255,255,255,0.12)" }]} />
                  </View>
                  <AppText
                    variant="tiny"
                    color={isCurrent ? colors.cream : reached ? colors.goldSoft : colors.textDim}
                    style={{ fontWeight: isCurrent ? "800" : "600" }}
                  >
                    {meta.label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          {parcelError.length > 0 ? (
            <Banner tone="error" title="Couldn't update progress" lines={parcelError} />
          ) : null}

          {stepMeta.next ? (
            <Button
              title={`Mark as ${STEP_META[stepMeta.next].label.toLowerCase()}`}
              icon={STEP_META[stepMeta.next].icon}
              variant="primary"
              full
              loading={parcelBusy === stepMeta.next}
              disabled={parcelBusy !== null}
              onPress={() => void setParcel(stepMeta.next!)}
            />
          ) : null}

          <AppText variant="tiny">
            Tap any step to correct it. Your giftee only sees an anonymous “gift progress” badge on
            their Overview — never your name.
          </AppText>
        </Card>
        <View style={{ height: 24 }} />
      </ScrollView>

      <GiftElfSheet
        visible={elfOpen}
        onClose={() => setElfOpen(false)}
        token={session?.token ?? null}
        code={session?.roomCode ?? ""}
        gifteeName={giftee.name}
        budgetCap={match.budgetCap}
        currency={match.currency}
      />
    </View>
  );
}

function InfoRow({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
      <AppText style={{ fontSize: 15 }}>{icon}</AppText>
      <View style={{ flex: 1 }}>
        <AppText variant="label" color={colors.textMuted}>
          {label}
        </AppText>
        <AppText variant="body" style={{ marginTop: 2 }}>
          {value}
        </AppText>
      </View>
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
  sealedCard: {
    marginTop: 16,
    paddingVertical: 28,
    paddingHorizontal: 22,
    alignItems: "stretch",
  },
  sealRing: {
    width: 132,
    height: 132,
    borderRadius: 66,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    backgroundColor: "rgba(244,201,93,0.06)",
  },
  sealRingInner: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1.5,
    borderColor: colors.gold,
  },
  tag: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  rank: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 1,
  },
  stepIconWrap: {
    width: 48,
    height: 48,
    borderRadius: radii.lg,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  stepLine: {
    flex: 1,
    height: 2.5,
    borderRadius: 2,
  },
  stepDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.16)",
  },
});

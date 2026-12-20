import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import type { Currency, WishlistItem } from "@secret-santa/core";
import {
  AppText,
  Banner,
  Button,
  Card,
  Divider,
  Field,
  Loader,
  Pill,
  SectionTitle,
} from "@/components/ui";
import { errorLines } from "@/lib/api";
import { api } from "@/lib/endpoints";
import { money, splitTags } from "@/lib/format";
import { hapticSuccess, hapticTap } from "@/lib/haptics";
import { useSession } from "@/state/SessionProvider";
import { useToast } from "@/state/ToastProvider";
import { colors, radii, spacing } from "@/theme";

interface ItemDraft {
  key: string;
  id?: string;
  title: string;
  price: string;
  tags: string;
  notes: string;
}

interface ItemErrors {
  title?: string;
  price?: string;
}

interface ShippingDraft {
  line1: string;
  line2: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  phone: string;
}

const EMPTY_SHIPPING: ShippingDraft = {
  line1: "",
  line2: "",
  city: "",
  state: "",
  postalCode: "",
  country: "India",
  phone: "",
};

function parsePrice(raw: string): number {
  const cleaned = raw.replace(/[,\s₹$€£]/g, "");
  if (!cleaned) return Number.NaN;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : Number.NaN;
}

function draftFromItem(item: WishlistItem): ItemDraft {
  return {
    key: item.id,
    id: item.id,
    title: item.title,
    price: String(item.price),
    tags: item.tags.join(", "),
    notes: item.notes ?? "",
  };
}

export function WishlistTab({ onSaved }: { onSaved: () => void }) {
  const { session, summary } = useSession();
  const toast = useToast();
  const currency: Currency = summary?.room.currency ?? "INR";

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string[]>([]);
  const [budgetCap, setBudgetCap] = useState<number>(summary?.room.budgetCap ?? 0);

  const [items, setItems] = useState<ItemDraft[]>([]);
  const [itemErrors, setItemErrors] = useState<Record<string, ItemErrors>>({});
  const [dislikes, setDislikes] = useState("");
  const [allergies, setAllergies] = useState("");
  const [sizes, setSizes] = useState("");
  const [interests, setInterests] = useState("");
  const [saveError, setSaveError] = useState<string[]>([]);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [shipping, setShipping] = useState<ShippingDraft>(EMPTY_SHIPPING);
  const [shippingErrors, setShippingErrors] = useState<Record<string, string>>({});
  const [shippingSealed, setShippingSealed] = useState(false);
  const [shippingError, setShippingError] = useState<string[]>([]);
  const [savingShipping, setSavingShipping] = useState(false);

  const newKey = useRef(0);

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setLoadError([]);
    try {
      const [wishlist, ship] = await Promise.all([
        api.wishlist(session.token, session.roomCode),
        api.shipping(session.token, session.roomCode),
      ]);
      setBudgetCap(wishlist.budgetCap);
      setItems(wishlist.items.map(draftFromItem));
      setDislikes(wishlist.dislikes);
      setAllergies(wishlist.allergies);
      setSizes(wishlist.sizes);
      setInterests(wishlist.interests.join(", "));
      setItemErrors({});
      if (ship.shipping) {
        setShipping({
          line1: ship.shipping.line1,
          line2: ship.shipping.line2 ?? "",
          city: ship.shipping.city,
          state: ship.shipping.state ?? "",
          postalCode: ship.shipping.postalCode,
          country: ship.shipping.country ?? "India",
          phone: ship.shipping.phone ?? "",
        });
        setShippingSealed(true);
      } else {
        setShipping({ ...EMPTY_SHIPPING, city: summary?.viewer.city ?? "" });
        setShippingSealed(false);
      }
      setShippingErrors({});
    } catch (error) {
      setLoadError(errorLines(error));
    } finally {
      setLoading(false);
    }
    // Only run on mount / explicit retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.token, session?.roomCode]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateItem = (key: string, patch: Partial<ItemDraft>) => {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
    setItemErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
    setSaveNotice(null);
  };

  const addItem = () => {
    void hapticTap();
    if (items.length >= 24) {
      toast.show("24 ideas is the limit — leave some mystery!", "warn");
      return;
    }
    newKey.current += 1;
    setItems((current) => [
      ...current,
      { key: `new_${Date.now()}_${newKey.current}`, title: "", price: "", tags: "", notes: "" },
    ]);
  };

  const removeItem = (key: string) => {
    void hapticTap();
    setItems((current) => current.filter((item) => item.key !== key));
    setSaveNotice(null);
  };

  const saveWishlist = async () => {
    if (!session) return;
    void hapticTap();
    setSaveError([]);
    setSaveNotice(null);

    if (items.length === 0) {
      setSaveError(["Add at least one gift idea before saving — your Santa needs a clue!"]);
      return;
    }

    const nextErrors: Record<string, ItemErrors> = {};
    for (const item of items) {
      const errs: ItemErrors = {};
      if (item.title.trim().length === 0) errs.title = "Give this idea a short title.";
      const price = parsePrice(item.price);
      if (Number.isNaN(price)) errs.price = "Add a price.";
      else if (price < 0) errs.price = "Price can't be negative.";
      else if (price > budgetCap) errs.price = `Over the ${money(budgetCap, currency)} cap.`;
      if (Object.keys(errs).length > 0) nextErrors[item.key] = errs;
    }
    if (Object.keys(nextErrors).length > 0) {
      setItemErrors(nextErrors);
      setSaveError([
        `Some ideas need attention — every item must have a title and cost at most ${money(budgetCap, currency)}.`,
      ]);
      return;
    }

    setSaving(true);
    try {
      const result = await api.saveWishlist(session.token, session.roomCode, {
        items: items.map((item) => ({
          ...(item.id ? { id: item.id } : {}),
          title: item.title.trim(),
          price: parsePrice(item.price),
          tags: splitTags(item.tags),
          ...(item.notes.trim() ? { notes: item.notes.trim() } : {}),
        })),
        dislikes: dislikes.trim(),
        allergies: allergies.trim(),
        sizes: sizes.trim(),
        interests: splitTags(interests, 10),
      });
      setItems(result.items.map(draftFromItem));
      setItemErrors({});
      setSaveNotice("Saved. Only your Secret Santa will ever see this — after they reveal you.");
      toast.show("Wishlist saved privately 🎁", "success");
      await hapticSuccess();
      onSaved();
    } catch (error) {
      setSaveError(errorLines(error));
    } finally {
      setSaving(false);
    }
  };

  const saveShipping = async () => {
    if (!session) return;
    void hapticTap();
    setShippingError([]);
    const errs: Record<string, string> = {};
    if (shipping.line1.trim().length < 3) errs.line1 = "Street address is too short.";
    if (shipping.city.trim().length < 2) errs.city = "Add your city.";
    if (shipping.postalCode.trim().length < 3) errs.postalCode = "Add a valid postal code.";
    setShippingErrors(errs);
    if (Object.keys(errs).length > 0) {
      setShippingError(["Complete the highlighted address fields so your Santa can ship."]);
      return;
    }

    setSavingShipping(true);
    try {
      const result = await api.saveShipping(session.token, session.roomCode, {
        line1: shipping.line1.trim(),
        ...(shipping.line2.trim() ? { line2: shipping.line2.trim() } : {}),
        city: shipping.city.trim(),
        ...(shipping.state.trim() ? { state: shipping.state.trim() } : {}),
        postalCode: shipping.postalCode.trim(),
        country: shipping.country.trim() || "India",
        ...(shipping.phone.trim() ? { phone: shipping.phone.trim() } : {}),
      });
      setShippingSealed(Boolean(result.shipping));
      setShippingErrors({});
      toast.show("Address sealed in the vault 🔒", "success");
      await hapticSuccess();
      onSaved();
    } catch (error) {
      setShippingError(errorLines(error));
    } finally {
      setSavingShipping(false);
    }
  };

  if (loading) {
    return (
      <View style={{ paddingTop: 40 }}>
        <Loader label="Opening your private wishlist…" />
      </View>
    );
  }

  if (loadError.length > 0) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Banner tone="error" title="Couldn't load your wishlist" lines={loadError} />
        <Button title="Try again" icon="↻" variant="soft" full style={{ marginTop: 12 }} onPress={() => void load()} />
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <AppText variant="label">Private to you & your Santa</AppText>
      <AppText variant="title" style={{ marginTop: 4 }}>
        Your wishlist
      </AppText>
      <AppText variant="subtitle" style={{ marginTop: 6 }}>
        The host never sees this. Your Secret Santa only reads it after they unlock your name.
      </AppText>

      <Card tone="gold" style={{ marginTop: 16, gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <AppText variant="bodyStrong">Budget cap</AppText>
          <Pill label={money(budgetCap, currency)} tone="gold" icon="💰" />
        </View>
        <AppText variant="small">
          Every idea below must cost at most {money(budgetCap, currency)}. The server rejects
          anything over the cap, and the Gift Elf stays within it too.
        </AppText>
      </Card>

      {saveNotice ? (
        <Banner tone="success" title="Wishlist saved" lines={[saveNotice]} style={{ marginTop: 12 }} />
      ) : null}
      {saveError.length > 0 ? (
        <Banner tone="error" title="Couldn't save yet" lines={saveError} style={{ marginTop: 12 }} />
      ) : null}

      <SectionTitle
        title="Gift ideas"
        kicker="What you'd love"
        style={{ marginTop: 22 }}
        right={<Pill label={`${items.length}/24`} tone="neutral" />}
      />

      <View style={{ gap: 10 }}>
        {items.length === 0 ? (
          <Card tone="dashed" style={{ alignItems: "center", paddingVertical: 22, gap: 4 }}>
            <AppText style={{ fontSize: 28 }}>🎁</AppText>
            <AppText variant="bodyStrong">No ideas yet</AppText>
            <AppText variant="small" center>
              Add a couple of gifts with prices so your Santa knows where to start.
            </AppText>
          </Card>
        ) : null}

        {items.map((item, index) => {
          const errs = itemErrors[item.key] ?? {};
          const parsedPrice = parsePrice(item.price);
          const overCap = !Number.isNaN(parsedPrice) && parsedPrice > budgetCap;
          return (
            <Card key={item.key} style={{ gap: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View style={styles.rank}>
                    <AppText variant="bodyStrong" color={colors.gold} style={{ fontSize: 12.5 }}>
                      {String(index + 1).padStart(2, "0")}
                    </AppText>
                  </View>
                  <AppText variant="label" color={colors.textMuted}>
                    Gift idea
                  </AppText>
                </View>
                <Pressable
                  onPress={() => removeItem(item.key)}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${item.title || "gift idea"}`}
                  hitSlop={10}
                  style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, paddingVertical: 2, paddingHorizontal: 4 })}
                >
                  <AppText variant="small" color={colors.cranberrySoft} style={{ fontWeight: "700" }}>
                    Remove
                  </AppText>
                </Pressable>
              </View>

              <Field
                label="Title"
                placeholder="e.g. Pour-over coffee dripper"
                value={item.title}
                onChangeText={(text) => updateItem(item.key, { title: text })}
                error={errs.title}
                maxLength={120}
              />

              <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
                <Field
                  label="Price"
                  placeholder="0"
                  value={item.price}
                  onChangeText={(text) => updateItem(item.key, { price: text })}
                  error={errs.price ?? (overCap ? `Over the ${money(budgetCap, currency)} cap.` : null)}
                  prefix={currency === "INR" ? "₹" : currency === "USD" ? "$" : currency === "EUR" ? "€" : "£"}
                  keyboardType="decimal-pad"
                  containerStyle={{ flex: 0.95 }}
                />
                <Field
                  label="Tags (comma separated)"
                  placeholder="coffee, home"
                  value={item.tags}
                  onChangeText={(text) => updateItem(item.key, { tags: text })}
                  hint="Up to 8 tiny tags"
                  containerStyle={{ flex: 1.35 }}
                />
              </View>

              <Field
                label="Notes (colour, size, why)"
                placeholder="Glass or ceramic, 1–2 cup size"
                value={item.notes}
                onChangeText={(text) => updateItem(item.key, { notes: text })}
                maxLength={240}
              />
            </Card>
          );
        })}
      </View>

      <Button
        title="Add another idea"
        icon="＋"
        variant="outline"
        full
        style={{ marginTop: 10 }}
        onPress={addItem}
      />

      <SectionTitle title="Clues for your Santa" kicker="Help them nail it" style={{ marginTop: 24 }} />
      <Card style={{ gap: 14 }}>
        <Field
          label="Please avoid (dislikes)"
          placeholder="No scented candles"
          value={dislikes}
          onChangeText={setDislikes}
          maxLength={280}
          multiline
        />
        <Field
          label="Allergies & dietary needs"
          placeholder="Peanut allergy, vegan only…"
          value={allergies}
          onChangeText={setAllergies}
          maxLength={280}
          hint="Shown as a prominent alert on your Santa's match card."
          multiline
        />
        <Field
          label="Sizes"
          placeholder="Unisex M · Shoe 9"
          value={sizes}
          onChangeText={setSizes}
          maxLength={160}
        />
        <Field
          label="Interests (comma separated)"
          placeholder="coffee, plants, pottery"
          value={interests}
          onChangeText={setInterests}
          hint="Up to 10 interests."
        />
      </Card>

      <Button
        title={saving ? "Saving privately…" : "Save wishlist"}
        icon="🔒"
        variant="gold"
        size="lg"
        full
        loading={saving}
        onPress={() => void saveWishlist()}
        style={{ marginTop: 14 }}
      />
      <AppText variant="tiny" center style={{ marginTop: 8 }}>
        Only your Secret Santa sees this, and only after revealing your name.
      </AppText>

      {/* Shipping vault */}
      <Divider style={{ marginTop: 26, marginBottom: 22 }} />
      <AppText variant="label">Shipping vault</AppText>
      <AppText variant="title" style={{ marginTop: 4 }}>
        Where should it arrive?
      </AppText>
      <AppText variant="subtitle" style={{ marginTop: 6 }}>
        Sealed until your Secret Santa reveals you. The host, the draw and the audit log never see
        this address.
      </AppText>

      {shippingSealed ? (
        <Banner
          tone="success"
          icon="🔐"
          title="Address sealed in the vault"
          lines={["Only your Secret Santa receives it — the moment they reveal your name. Update it any time before they ship."]}
          style={{ marginTop: 12 }}
        />
      ) : null}
      {shippingError.length > 0 ? (
        <Banner tone="error" title="Couldn't seal that address" lines={shippingError} style={{ marginTop: 12 }} />
      ) : null}

      <Card style={{ marginTop: 12, gap: 14 }}>
        <Field
          label="Address line 1"
          placeholder="Flat 3B, Hauz Khas Village"
          value={shipping.line1}
          onChangeText={(text) => setShipping((s) => ({ ...s, line1: text }))}
          error={shippingErrors.line1}
          maxLength={160}
          autoCapitalize="words"
        />
        <Field
          label="Address line 2 (optional)"
          placeholder="Landmark, apartment, floor"
          value={shipping.line2}
          onChangeText={(text) => setShipping((s) => ({ ...s, line2: text }))}
          maxLength={160}
        />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Field
            label="City"
            placeholder="Delhi"
            value={shipping.city}
            onChangeText={(text) => setShipping((s) => ({ ...s, city: text }))}
            error={shippingErrors.city}
            maxLength={60}
            autoCapitalize="words"
            containerStyle={{ flex: 1 }}
          />
          <Field
            label="State (optional)"
            placeholder="Delhi"
            value={shipping.state}
            onChangeText={(text) => setShipping((s) => ({ ...s, state: text }))}
            maxLength={60}
            autoCapitalize="words"
            containerStyle={{ flex: 1 }}
          />
        </View>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Field
            label="Postal code"
            placeholder="110016"
            value={shipping.postalCode}
            onChangeText={(text) => setShipping((s) => ({ ...s, postalCode: text }))}
            error={shippingErrors.postalCode}
            maxLength={16}
            autoCapitalize="characters"
            containerStyle={{ flex: 1 }}
          />
          <Field
            label="Country"
            placeholder="India"
            value={shipping.country}
            onChangeText={(text) => setShipping((s) => ({ ...s, country: text }))}
            maxLength={60}
            autoCapitalize="words"
            containerStyle={{ flex: 1 }}
          />
        </View>
        <Field
          label="Phone for the courier (optional)"
          placeholder="+91 90000 00000"
          value={shipping.phone}
          onChangeText={(text) => setShipping((s) => ({ ...s, phone: text }))}
          keyboardType="phone-pad"
          maxLength={24}
        />
      </Card>

      <Button
        title={savingShipping ? "Sealing…" : shippingSealed ? "Update sealed address" : "Seal my address in the vault"}
        icon="🔐"
        variant="primary"
        size="lg"
        full
        loading={savingShipping}
        onPress={() => void saveShipping()}
        style={{ marginTop: 14 }}
      />
      <AppText variant="tiny" center style={{ marginTop: 8, marginBottom: 24 }}>
        Visible to you and — after they reveal you — only the one Santa assigned to you.
      </AppText>
    </ScrollView>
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
  rank: {
    width: 28,
    height: 28,
    borderRadius: radii.sm,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
});

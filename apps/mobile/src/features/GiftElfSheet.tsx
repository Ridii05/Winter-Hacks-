import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { Currency, GiftIdeasResult } from "@secret-santa/core";
import { AppText, Banner, Button, Card, Loader, Pill, Sheet } from "@/components/ui";
import { errorLines } from "@/lib/api";
import { api } from "@/lib/endpoints";
import { money } from "@/lib/format";
import { colors, radii } from "@/theme";

const SOURCE_LABELS: Record<string, string> = {
  bedrock: "Amazon Bedrock",
  gemini: "Google Gemini",
  offline: "Offline Gift Elf",
};

const SOURCE_ICONS: Record<string, string> = {
  bedrock: "🪄",
  gemini: "🔮",
  offline: "🧝",
};

interface Props {
  visible: boolean;
  onClose: () => void;
  token: string | null;
  code: string;
  gifteeName: string;
  budgetCap: number;
  currency: Currency;
}

export function GiftElfSheet({ visible, onClose, token, code, gifteeName, budgetCap, currency }: Props) {
  const [result, setResult] = useState<GiftIdeasResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string[]>([]);

  const ask = useCallback(
    async (excludeTitles: string[] = []) => {
      if (!token) return;
      setLoading(true);
      setError([]);
      try {
        const ideas = await api.giftIdeas(token, code, excludeTitles);
        setResult(ideas);
      } catch (err) {
        setError(errorLines(err));
      } finally {
        setLoading(false);
      }
    },
    [token, code],
  );

  useEffect(() => {
    if (visible) {
      setResult(null);
      void ask();
    }
  }, [visible, ask]);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="✨ Gift Elf"
      subtitle={`Budget-aware ideas for ${gifteeName}. Nothing above ${money(budgetCap, currency)} makes the list.`}
    >
      {loading && !result ? (
        <Loader label="Consulting the gift oracle…" />
      ) : error.length > 0 && !result ? (
        <View style={{ gap: 12 }}>
          <Banner tone="error" title="The Gift Elf is stumped" lines={error} />
          <Button title="Try again" icon="↻" variant="soft" onPress={() => void ask()} />
        </View>
      ) : result ? (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Pill
              label={SOURCE_LABELS[result.source] ?? result.source}
              tone={result.source === "offline" ? "mint" : "gold"}
              icon={SOURCE_ICONS[result.source] ?? "✨"}
            />
            <Pill label={`Cap ${money(result.budgetCap, result.currency)}`} tone="neutral" icon="💰" />
            <View style={{ flex: 1 }} />
            <Button
              title="More ideas"
              icon="↻"
              size="sm"
              variant="ghost"
              loading={loading}
              onPress={() => void ask(result.ideas.map((idea) => idea.title))}
            />
          </View>

          {result.note ? <Banner tone="gold" icon="🧝" lines={[result.note]} /> : null}
          {error.length > 0 ? <Banner tone="error" title="Couldn't refresh ideas" lines={error} /> : null}

          {result.ideas.map((idea, index) => (
            <Card key={`${idea.title}-${index}`} style={{ gap: 6, padding: 13 }}>
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                <View style={styles.num}>
                  <AppText variant="bodyStrong" color={colors.gold} style={{ fontSize: 12.5 }}>
                    {index + 1}
                  </AppText>
                </View>
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyStrong">{idea.title}</AppText>
                  <AppText variant="small" style={{ marginTop: 3 }}>
                    {idea.rationale}
                  </AppText>
                </View>
                <Pill
                  label={money(idea.estimatedPrice, result.currency)}
                  tone={idea.estimatedPrice <= result.budgetCap ? "gold" : "danger"}
                />
              </View>
              {idea.tags.length > 0 ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginLeft: 34 }}>
                  {idea.tags.map((tag) => (
                    <View key={tag} style={styles.tag}>
                      <AppText variant="tiny">{tag}</AppText>
                    </View>
                  ))}
                </View>
              ) : null}
            </Card>
          ))}

          {result.ideas.length === 0 ? (
            <Banner tone="warn" title="No ideas under the cap" lines={["Try loosening the budget or adding wishes."] } />
          ) : null}

          <AppText variant="tiny" style={{ marginTop: 4 }}>
            Order: Amazon Bedrock → Google Gemini → offline Gift Elf. Price estimates are a guide —
            taxes and shipping aren't included. Every idea is clamped to the room's cap before you
            see it.
          </AppText>
          <Button title="Done" variant="soft" full onPress={onClose} style={{ marginTop: 4, marginBottom: 6 }} />
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  num: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 1,
  },
  tag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
});

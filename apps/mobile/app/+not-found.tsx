import { Link } from "expo-router";
import React from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui";
import { colors } from "@/theme";

export default function NotFoundScreen() {
  return (
    <View style={styles.root}>
      <AppText style={{ fontSize: 46 }}>🎁</AppText>
      <AppText variant="title" center>
        This gift tag is blank
      </AppText>
      <AppText variant="small" center>
        That page doesn't exist.
      </AppText>
      <Link href="/" style={{ marginTop: 14 }}>
        <AppText variant="bodyStrong" color={colors.gold}>
          ‹ Back to the welcome page
        </AppText>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 24,
  },
});

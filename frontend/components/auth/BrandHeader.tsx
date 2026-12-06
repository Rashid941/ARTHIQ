import React from "react";
import { Image, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { AuthText } from "./AuthText";
import { useAuthTheme } from "./AuthTheme";

const BRAND_SIZE = {
  markAspectRatio: 535 / 386,
  markHeight: 64,
  compactMarkHeight: 56,
  headingGap: 24,
};

export function BrandHeader() {
  const { width } = useWindowDimensions();
  const { colors } = useAuthTheme();
  const markHeight = width < 360 ? BRAND_SIZE.compactMarkHeight : BRAND_SIZE.markHeight;

  return (
    <View style={styles.container}>
      <Image
        source={require("../../assets/images/brand-a-mark.png")}
        resizeMode="contain"
        accessibilityLabel="ARTHIQ A-mark"
        style={{ width: markHeight * BRAND_SIZE.markAspectRatio, height: markHeight }}
      />
      <View style={styles.wordmarkBlock}>
        <AuthText variant="headline" color={colors.text} style={styles.wordmark}>
          ARTHI<Text style={{ color: colors.primary }}>Q</Text>
        </AuthText>
        <AuthText variant="label" color={colors.textSecondary} style={styles.tagline}>
          BUSINESS, MADE INTELLIGENT.
        </AuthText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    alignItems: "center",
    marginBottom: BRAND_SIZE.headingGap,
    gap: 4,
  },
  wordmarkBlock: { alignItems: "center", gap: 2 },
  wordmark: {
    fontFamily: "SpaceGrotesk_700Bold",
    fontSize: 28,
    lineHeight: 35,
    fontWeight: "700",
    letterSpacing: 2.8,
    textAlign: "center",
  },
  tagline: { letterSpacing: 1.2, textAlign: "center" },
});

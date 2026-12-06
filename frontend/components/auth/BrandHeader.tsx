import React from "react";
import { Image, StyleSheet, useWindowDimensions, View } from "react-native";

const BRAND_SIZE = {
  compactWidth: 196,
  standardWidth: 220,
  aspectRatio: 1200 / 682,
  headingGap: 26,
};

export function BrandHeader() {
  const { width } = useWindowDimensions();
  const targetWidth = width < 360 ? BRAND_SIZE.compactWidth : BRAND_SIZE.standardWidth;
  const logoWidth = Math.min(targetWidth, Math.max(0, width - 44));

  return (
    <View style={styles.container}>
      <Image
        source={require("../../assets/images/brand-wordmark-stacked.png")}
        resizeMode="contain"
        accessibilityLabel="ARTHIQ — Business, Made Intelligent."
        style={{ width: logoWidth, height: logoWidth / BRAND_SIZE.aspectRatio }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    alignItems: "center",
    marginBottom: BRAND_SIZE.headingGap,
  },
});

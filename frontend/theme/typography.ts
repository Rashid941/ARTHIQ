import type { TextStyle } from "react-native";

// These local Expo font assets implement the supplied ARTHIQ auth typography.
export const typography = {
  display: { fontFamily: "SpaceGrotesk_700Bold", fontSize: 32, lineHeight: 40, fontWeight: "700" },
  headline: { fontFamily: "SpaceGrotesk_700Bold", fontSize: 24, lineHeight: 32, fontWeight: "700" },
  title: { fontFamily: "SpaceGrotesk_600SemiBold", fontSize: 18, lineHeight: 26, fontWeight: "600" },
  body: { fontFamily: "Inter_400Regular", fontSize: 16, lineHeight: 24, fontWeight: "400" },
  bodySmall: { fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 20, fontWeight: "400" },
  label: { fontFamily: "Inter_600SemiBold", fontSize: 13, lineHeight: 18, fontWeight: "600" },
  caption: { fontFamily: "Inter_400Regular", fontSize: 12, lineHeight: 16, fontWeight: "400" },
} satisfies Record<string, TextStyle>;

export type TypographyVariant = keyof typeof typography;

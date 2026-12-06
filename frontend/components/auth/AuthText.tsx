import React from "react";
import { StyleSheet } from "react-native";
import type { TextStyle } from "react-native";
import { AppText, AppTextProps } from "../ui/AppText";
import type { TypographyVariant } from "../../theme/typography";
import { useAuthTheme } from "./AuthTheme";

const authTypography: Record<TypographyVariant, TextStyle> = {
  display: { fontFamily: "SpaceGrotesk_700Bold", fontSize: 32, lineHeight: 40, fontWeight: "700" },
  headline: { fontFamily: "SpaceGrotesk_600SemiBold", fontSize: 28, lineHeight: 35, fontWeight: "600" },
  title: { fontFamily: "SpaceGrotesk_600SemiBold", fontSize: 20, lineHeight: 26, fontWeight: "600" },
  body: { fontFamily: "Inter_400Regular", fontSize: 16, lineHeight: 24, fontWeight: "400" },
  bodySmall: { fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 21, fontWeight: "400" },
  label: { fontFamily: "Inter_500Medium", fontSize: 12, lineHeight: 18, fontWeight: "500" },
  caption: { fontFamily: "Inter_400Regular", fontSize: 12, lineHeight: 18, fontWeight: "400" },
};

export function AuthText({ color, variant = "body", style, ...props }: AppTextProps) {
  const { colors } = useAuthTheme();
  const textStyle = StyleSheet.flatten([authTypography[variant], style]);
  return (
    <AppText
      {...props}
      variant={variant}
      color={color ?? colors.text}
      style={textStyle ?? authTypography[variant]}
    />
  );
}

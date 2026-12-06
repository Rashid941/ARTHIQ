import React from "react";
import { Text, TextProps, TextStyle } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import { typography, TypographyVariant } from "../../theme/typography";

export interface AppTextProps extends TextProps {
  variant?: TypographyVariant;
  color?: string;
  style?: TextStyle | TextStyle[];
}

export function AppText({ variant = "body", color, style, ...props }: AppTextProps) {
  const { colors } = useTheme();
  return <Text {...props} style={[typography[variant], { color: color ?? colors.text }, style]} />;
}

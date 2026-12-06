import React from "react";
import { StyleProp, StyleSheet, View, ViewProps, ViewStyle } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import { elevation, radius, spacing } from "../../theme/spacing";

export interface CardProps extends ViewProps {
  children: React.ReactNode;
  padded?: boolean;
  elevated?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Card({ children, padded = true, elevated = false, style, ...props }: CardProps) {
  const { colors, isDark } = useTheme();
  return <View {...props} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, padded && styles.padded, elevated && !isDark && elevation.card, style]}>{children}</View>;
}

const styles = StyleSheet.create({ card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg }, padded: { padding: spacing.lg } });

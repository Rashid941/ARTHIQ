import React from "react";
import { ActivityIndicator, Pressable, PressableProps, StyleSheet, ViewStyle } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import { radius, spacing } from "../../theme/spacing";
import { AppText } from "./AppText";

export interface ButtonProps extends Omit<PressableProps, "style" | "children"> {
  label: string;
  variant?: "primary" | "secondary" | "destructive" | "tertiary";
  loading?: boolean;
  style?: ViewStyle | ViewStyle[];
}

export function Button({ label, variant = "primary", loading = false, disabled, style, accessibilityLabel, ...props }: ButtonProps) {
  const { colors } = useTheme();
  const primary = variant === "primary";
  const destructive = variant === "destructive";
  const backgroundColor = primary ? colors.primary : destructive ? colors.danger : "transparent";
  const foreground = primary || destructive ? colors.textOnPrimary : destructive ? colors.danger : colors.text;
  return (
    <Pressable
      {...props}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled || loading, busy: loading }}
      disabled={disabled || loading}
      style={({ pressed }) => [styles.base, { backgroundColor: pressed && primary ? colors.primaryPressed : backgroundColor, borderColor: destructive ? colors.danger : colors.border, opacity: disabled ? 0.55 : 1 }, style]}
    >
      {loading ? <ActivityIndicator color={foreground} /> : <AppText variant="label" color={foreground}>{label}</AppText>}
    </Pressable>
  );
}

const styles = StyleSheet.create({ base: { minHeight: 48, paddingHorizontal: spacing.lg, borderWidth: 1, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" } });

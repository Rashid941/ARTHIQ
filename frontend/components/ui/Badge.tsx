import React from "react";
import { StyleSheet, View, ViewStyle } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import { radius, spacing } from "../../theme/spacing";
import { AppText } from "./AppText";

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info" | "primary";
export interface BadgeProps { label: string; tone?: BadgeTone; style?: ViewStyle | ViewStyle[]; }

export function Badge({ label, tone = "neutral", style }: BadgeProps) {
  const { colors } = useTheme();
  const map = {
    neutral: [colors.surfaceSecondary, colors.textSecondary], success: [colors.successSoft, colors.success],
    warning: [colors.warningSoft, colors.warning], danger: [colors.dangerSoft, colors.danger],
    info: [colors.infoSoft, colors.info], primary: [colors.primarySoft, colors.primary],
  } as const;
  const [backgroundColor, foreground] = map[tone];
  return <View style={[styles.badge, { backgroundColor }, style]}><AppText variant="caption" color={foreground}>{label}</AppText></View>;
}

const styles = StyleSheet.create({ badge: { alignSelf: "flex-start", minHeight: 24, justifyContent: "center", paddingHorizontal: spacing.sm, borderRadius: radius.sm } });

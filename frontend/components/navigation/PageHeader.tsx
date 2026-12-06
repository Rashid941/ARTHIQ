import React from "react";
import { StyleSheet, View, ViewStyle } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import { spacing } from "../../theme/spacing";
import { AppText } from "../ui/AppText";

export interface PageHeaderProps { title: string; subtitle?: string; trailing?: React.ReactNode; style?: ViewStyle; }

export function PageHeader({ title, subtitle, trailing, style }: PageHeaderProps) {
  const { colors } = useTheme();
  return <View style={[styles.header, { borderBottomColor: colors.border }, style]}><View style={styles.copy}><AppText variant="title">{title}</AppText>{!!subtitle && <AppText variant="caption" color={colors.textSecondary}>{subtitle}</AppText>}</View>{trailing}</View>;
}

const styles = StyleSheet.create({ header: { minHeight: 56, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md }, copy: { flex: 1, gap: spacing.xxs } });

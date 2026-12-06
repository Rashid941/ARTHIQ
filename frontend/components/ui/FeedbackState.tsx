import React from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import { spacing } from "../../theme/spacing";
import { AppText } from "./AppText";
import { Button } from "./Button";

export interface FeedbackStateProps {
  kind: "loading" | "empty" | "error" | "success";
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function FeedbackState({ kind, title, message, actionLabel, onAction }: FeedbackStateProps) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole={kind === "error" ? "alert" : undefined} style={styles.container}>
      {kind === "loading" && <ActivityIndicator color={colors.primary} accessibilityLabel={title} />}
      <AppText variant="title" accessibilityLiveRegion={kind === "error" ? "assertive" : "polite"}>{title}</AppText>
      {!!message && <AppText color={colors.textSecondary} style={styles.message}>{message}</AppText>}
      {!!actionLabel && !!onAction && <Button label={actionLabel} variant="secondary" onPress={onAction} />}
    </View>
  );
}

const styles = StyleSheet.create({ container: { alignItems: "center", justifyContent: "center", gap: spacing.md, padding: spacing.xl }, message: { textAlign: "center" } });

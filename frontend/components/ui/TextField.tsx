import React from "react";
import { StyleSheet, TextInput, TextInputProps, View } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import { radius, spacing } from "../../theme/spacing";
import { AppText } from "./AppText";

export interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string;
  hint?: string;
}

export function TextField({ label, error, hint, accessibilityLabel, style, ...props }: TextFieldProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.container}>
      <AppText variant="label">{label}</AppText>
      <TextInput {...props} accessibilityLabel={accessibilityLabel ?? label} placeholderTextColor={colors.muted} selectionColor={colors.primary} style={[styles.input, { color: colors.text, backgroundColor: colors.surface, borderColor: error ? colors.danger : colors.border }, style]} />
      {!!error && <AppText variant="caption" color={colors.danger} accessibilityLiveRegion="polite">{error}</AppText>}
      {!error && !!hint && <AppText variant="caption" color={colors.textSecondary}>{hint}</AppText>}
    </View>
  );
}

const styles = StyleSheet.create({ container: { gap: spacing.xs }, input: { minHeight: 48, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: 16 }, });

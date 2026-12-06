import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from "react-native";
import { AppText } from "../ui/AppText";
import { useTheme } from "../../contexts/ThemeContext";

export function AuthField({ label, style, onFocus, onBlur, hideLabel = false, endAdornment, containerStyle, ...props }: TextInputProps & { label: string; hideLabel?: boolean; endAdornment?: React.ReactNode; containerStyle?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.fieldWrap}>
      {!hideLabel ? <AppText variant="label" style={styles.label}>{label.toUpperCase()}</AppText> : null}
      <View style={[styles.inputWrapper, containerStyle]}>
        <TextInput
          {...props}
          onFocus={(event) => { setFocused(true); onFocus?.(event); }}
          onBlur={(event) => { setFocused(false); onBlur?.(event); }}
          accessibilityLabel={label}
          autoCorrect={false}
          placeholderTextColor={colors.muted}
          selectionColor={colors.primary}
          style={[
            styles.input,
            {
              backgroundColor: colors.surface,
              borderColor: focused ? colors.focus : colors.borderStrong,
              color: colors.text,
              paddingRight: endAdornment ? 52 : 16,
            },
            style,
          ]}
        />
        {endAdornment ? <View style={styles.endAdornment}>{endAdornment}</View> : null}
      </View>
    </View>
  );
}

export function AuthButton({
  children,
  onPress,
  loading = false,
  disabled = false,
  secondary = false,
  style,
}: {
  children: React.ReactNode;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  secondary?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: secondary ? colors.surface : colors.primary,
          borderColor: secondary ? colors.borderStrong : colors.primary,
          opacity: disabled || loading ? 0.58 : pressed ? 0.86 : 1,
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={secondary ? colors.primary : colors.textOnPrimary} /> : children}
    </Pressable>
  );
}

export function AuthLink({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} hitSlop={8}>
      <AppText variant="label" color={disabled ? colors.muted : colors.primary}>{label}</AppText>
    </Pressable>
  );
}

export function AuthCheckbox({
  checked,
  onPress,
  label,
}: {
  checked: boolean;
  onPress: () => void;
  label: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onPress}
      style={styles.checkboxRow}
    >
      <View style={[
        styles.checkbox,
        { borderColor: checked ? colors.primary : colors.borderStrong, backgroundColor: checked ? colors.primary : colors.surface },
      ]}>
        {checked ? <AppText variant="label" color={colors.textOnPrimary}>✓</AppText> : null}
      </View>
      <AppText variant="body" color={colors.textSecondary} style={styles.checkboxText}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fieldWrap: { gap: 8, marginBottom: 16 },
  label: { fontSize: 12, letterSpacing: 1.1, fontWeight: "700" },
  input: {
    width: "100%",
    minHeight: 54,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
  },
  inputWrapper: { position: "relative", width: "100%" },
  endAdornment: { position: "absolute", right: 7, top: 0, bottom: 0, justifyContent: "center" },
  button: {
    minHeight: 56,
    borderWidth: 1,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  checkboxRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 42 },
  checkbox: {
    width: 22,
    height: 22,
    borderWidth: 1.5,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxText: { flex: 1 },
});

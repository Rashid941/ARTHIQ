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
import { AuthText } from "./AuthText";
import { useAuthTheme } from "./AuthTheme";
import { useAuthInputScroll } from "./AuthShell";

export function AuthField({ label, style, onFocus, onBlur, hideLabel = false, endAdornment, containerStyle, fieldStyle, ...props }: TextInputProps & { label: string; hideLabel?: boolean; endAdornment?: React.ReactNode; containerStyle?: StyleProp<ViewStyle>; fieldStyle?: StyleProp<ViewStyle> }) {
  const { colors } = useAuthTheme();
  const scrollToFocusedInput = useAuthInputScroll();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.fieldWrap, fieldStyle]}>
      {!hideLabel ? <AuthText variant="label" style={styles.label}>{label.toUpperCase()}</AuthText> : null}
      <View style={[styles.inputWrapper, containerStyle]}>
        <TextInput
          {...props}
          onFocus={(event) => {
            setFocused(true);
            scrollToFocusedInput?.(event.nativeEvent.target);
            onFocus?.(event);
          }}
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
  const { colors } = useAuthTheme();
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
  const { colors } = useAuthTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} hitSlop={8}>
      <AuthText
        variant="bodySmall"
        color={disabled ? colors.muted : colors.primary}
        style={styles.linkText}
      >
        {label}
      </AuthText>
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
  const { colors } = useAuthTheme();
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
        {checked ? <AuthText variant="label" color={colors.textOnPrimary}>✓</AuthText> : null}
      </View>
      <AuthText variant="bodySmall" color={colors.textSecondary} style={styles.checkboxText}>{label}</AuthText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fieldWrap: { gap: 8, marginBottom: 16 },
  label: { fontFamily: "Inter_600SemiBold", fontSize: 12, lineHeight: 18, letterSpacing: 0.6, fontWeight: "600" },
  input: {
    width: "100%",
    height: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 0,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    lineHeight: 24,
  },
  inputWrapper: { position: "relative", width: "100%" },
  endAdornment: { position: "absolute", right: 7, top: 0, bottom: 0, justifyContent: "center" },
  button: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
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
  linkText: { fontFamily: "Inter_600SemiBold", fontWeight: "600" },
});

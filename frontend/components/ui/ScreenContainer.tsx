import React from "react";
import { ScrollView, ScrollViewProps, StyleSheet, View, ViewProps, ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../../contexts/ThemeContext";
import { spacing } from "../../theme/spacing";

interface SharedProps {
  children: React.ReactNode;
  scroll?: boolean;
  contentStyle?: ViewStyle;
  safeAreaProps?: React.ComponentProps<typeof SafeAreaView>;
}
export type ScreenContainerProps = SharedProps & Omit<ViewProps, "style"> & Omit<ScrollViewProps, "style" | "contentContainerStyle"> & { style?: ViewStyle };

export function ScreenContainer({ children, scroll = false, contentStyle, safeAreaProps, style, ...props }: ScreenContainerProps) {
  const { colors } = useTheme();
  return (
    <SafeAreaView {...safeAreaProps} style={[styles.safe, { backgroundColor: colors.background }, style]}>
      {scroll ? <ScrollView {...props} contentContainerStyle={[styles.content, contentStyle]} keyboardShouldPersistTaps="handled">{children}</ScrollView> : <View {...props} style={[styles.content, contentStyle]}>{children}</View>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ safe: { flex: 1 }, content: { flexGrow: 1, padding: spacing.lg } });

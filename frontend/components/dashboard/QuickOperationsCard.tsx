import React from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import { radius, spacing } from "../../theme/spacing";
import { AppText } from "../ui/AppText";

type QuickOperationsCardProps = {
  title: string;
  subtitle: string;
  available?: boolean;
  onPress?: () => void;
};

export function QuickOperationsCard({ title, subtitle, available = false, onPress }: QuickOperationsCardProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={available ? title : `${title}, unavailable`}
      accessibilityHint={available ? undefined : "This operation is not available in this build."}
      accessibilityState={{ disabled: !available }}
      disabled={!available}
      onPress={onPress}
      style={({ pressed }) => [styles.action, { backgroundColor: colors.dashboardAction, opacity: available ? (pressed ? 0.82 : 1) : 0.58 }]}
    >
      <View style={styles.actionLeft}>
        <View style={styles.actionIcon}>
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.actionIconBackground, { backgroundColor: colors.dashboardActionText }]} />
          <MaterialCommunityIcons name="lightning-bolt" size={17} color={colors.dashboardActionText} />
        </View>
        <View style={styles.actionCopy}>
          <AppText variant="title" color={colors.dashboardActionText} style={styles.actionTitle} numberOfLines={1}>{title}</AppText>
          <AppText variant="caption" color={colors.dashboardActionText} style={styles.actionSubtitle} numberOfLines={1}>{subtitle}</AppText>
        </View>
      </View>
      <MaterialCommunityIcons name="arrow-right" size={20} color={colors.dashboardActionText} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  action: { width: "100%", minHeight: 54, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.md, gap: spacing.sm },
  actionLeft: { minWidth: 0, flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  actionIcon: { width: 28, height: 28, borderRadius: radius.full, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  actionIconBackground: { opacity: 0.15, borderRadius: radius.full },
  actionCopy: { flex: 1, minWidth: 0 },
  actionTitle: { fontSize: 16, lineHeight: 24, fontWeight: "600" },
  actionSubtitle: { fontSize: 11, lineHeight: 14, opacity: 0.8 },
});

import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import type { DashboardPeriod } from "../../services/dashboard/types";
import { radius, spacing } from "../../theme/spacing";
import { AppText } from "../ui/AppText";

type PeriodSelectorProps = {
  period: DashboardPeriod;
  onChange: (period: DashboardPeriod) => void;
  labels: { today: string; sevenDays: string; monthToDate: string };
};

export function PeriodSelector({ period, onChange, labels }: PeriodSelectorProps) {
  const { colors } = useTheme();
  const periods: ReadonlyArray<{ value: DashboardPeriod; label: string }> = [
    { value: "today", label: labels.today },
    { value: "7d", label: labels.sevenDays },
    { value: "mtd", label: labels.monthToDate },
  ];
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Dashboard period" style={[styles.container, { backgroundColor: colors.surfaceSecondary }]}>
      {periods.map((item) => {
        const selected = item.value === period;
        return (
          <Pressable
            key={item.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, selected }}
            onPress={() => onChange(item.value)}
            style={({ pressed }) => [styles.option, selected && { backgroundColor: colors.primary }, pressed && styles.pressed]}
          >
            <AppText variant="caption" color={selected ? colors.textOnPrimary : colors.textSecondary} style={selected ? styles.selectedText : styles.text}>
              {item.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: "100%", flexDirection: "row", alignItems: "center", padding: spacing.xs, borderRadius: radius.lg },
  option: { flex: 1, minHeight: 36, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.md, borderRadius: radius.md },
  text: { fontSize: 16, lineHeight: 24, fontWeight: "500" },
  selectedText: { fontSize: 16, lineHeight: 24, fontWeight: "600" },
  pressed: { opacity: 0.8 },
});

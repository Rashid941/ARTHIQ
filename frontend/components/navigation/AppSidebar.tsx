import React from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import { useTheme } from "../../contexts/ThemeContext";
import { radius, spacing } from "../../theme/spacing";
import { AppText } from "../ui/AppText";
import { ProfileMenu } from "./ProfileMenu";

const icons: Record<string, keyof typeof MaterialCommunityIcons.glyphMap> = { index: "view-dashboard-outline", products: "package-variant-closed", inventory: "warehouse", sales: "receipt-text-outline", settings: "cog-outline" };

export function AppSidebar() {
  const { colors } = useTheme();
  const pathname = usePathname();
  const router = useRouter();
  const items = [
    { name: "index", path: "/(tabs)", label: "Home" },
    { name: "products", path: "/(tabs)/products", label: "Products" },
    { name: "inventory", path: "/(tabs)/inventory", label: "Inventory" },
    { name: "sales", path: "/(tabs)/sales", label: "Invoices" },
    { name: "settings", path: "/(tabs)/settings", label: "Settings" },
  ] as const;
  return (
    <View style={[styles.sidebar, { backgroundColor: colors.surface, borderRightColor: colors.border }]}>
      <View style={styles.brand}><AppText variant="headline">ARTHIQ</AppText><AppText variant="caption" color={colors.textSecondary}>Business, Made Intelligent</AppText></View>
      <View style={styles.nav}>
        {items.map((item) => {
          const selected = item.name === "index" ? pathname === "/" || pathname === "/(tabs)" : pathname.endsWith(`/${item.name}`);
          return <Pressable key={item.name} onPress={() => router.navigate(item.path)} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={item.label} style={[styles.item, selected && { backgroundColor: colors.primarySoft }]}>
            <MaterialCommunityIcons name={icons[item.name] ?? "circle-outline"} size={22} color={selected ? colors.primary : colors.textSecondary} />
            <AppText variant="label" color={selected ? colors.primary : colors.textSecondary}>{item.label}</AppText>
          </Pressable>;
        })}
      </View>
      <View style={styles.bottom}><ProfileMenu /></View>
    </View>
  );
}

const styles = StyleSheet.create({ sidebar: { width: 248, height: "100%", borderRightWidth: StyleSheet.hairlineWidth, paddingTop: spacing.lg }, brand: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.xs }, nav: { gap: spacing.xs, paddingHorizontal: spacing.md }, item: { minHeight: 48, borderRadius: radius.md, paddingHorizontal: spacing.md, flexDirection: "row", alignItems: "center", gap: spacing.md }, bottom: { marginTop: "auto", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "transparent" } });

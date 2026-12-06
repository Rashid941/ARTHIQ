import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppShell } from "../../components/navigation/AppShell";
import { useTheme } from "../../contexts/ThemeContext";
import { useWindowClass } from "../../hooks/useWindowClass";

export default function TabsLayout() {
  const { colors } = useTheme();
  const expanded = useWindowClass() === "expanded";
  const insets = useSafeAreaInsets();
  const horizontalTabPadding = Math.max(insets.left, insets.right);

  return (
    <AppShell>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          // Stitch uses the readable on-surface-variant color for inactive tabs.
          // `muted` is intentionally softer and is too faint for persistent navigation.
          tabBarInactiveTintColor: colors.textSecondary,
          tabBarStyle: {
            display: expanded ? "none" : "flex",
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            borderTopWidth: 1,
            // BottomTabBar adds the system inset as bottom padding. Include that
            // space in our explicit height so the 66px tab row stays above Android
            // system navigation controls instead of being covered by them.
            height: 66 + insets.bottom,
            paddingTop: 7,
            // Keep visible tabs evenly distributed across the available bar width.
            paddingHorizontal: horizontalTabPadding,
          },
          tabBarItemStyle: { minHeight: 48 },
          tabBarLabelStyle: { fontSize: 10, fontWeight: "700" },
        }}
      >
        <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: ({ focused, size }) => <MaterialCommunityIcons name="view-dashboard-outline" color={focused ? colors.primary : colors.textSecondary} size={Math.max(size, 28)} /> }} />
        <Tabs.Screen name="products" options={{ title: "Products", tabBarIcon: ({ focused, size }) => <MaterialCommunityIcons name="package-variant-closed" color={focused ? colors.primary : colors.textSecondary} size={Math.max(size, 28)} /> }} />
        <Tabs.Screen name="inventory" options={{ title: "Inventory", tabBarIcon: ({ focused, size }) => <MaterialCommunityIcons name="warehouse" color={focused ? colors.primary : colors.textSecondary} size={Math.max(size, 28)} /> }} />
        <Tabs.Screen name="sales" options={{ title: "Invoices", tabBarIcon: ({ focused, size }) => <MaterialCommunityIcons name="receipt-text-outline" color={focused ? colors.primary : colors.textSecondary} size={Math.max(size, 28)} /> }} />
        <Tabs.Screen name="settings" options={{ title: "Settings", tabBarIcon: ({ focused, size }) => <MaterialCommunityIcons name="cog-outline" color={focused ? colors.primary : colors.textSecondary} size={Math.max(size, 28)} /> }} />
        {/* Hidden routes stay navigable directly, but must not reserve a visual tab slot. */}
        <Tabs.Screen name="new-sale" options={{ tabBarButton: () => null, tabBarItemStyle: { display: "none" } }} />
        <Tabs.Screen name="customers" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
        <Tabs.Screen name="gst-calculator" options={{ href: null, tabBarItemStyle: { display: "none" } }} />
      </Tabs>
    </AppShell>
  );
}

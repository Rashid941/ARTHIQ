import React from "react";
import { StyleSheet, View } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import { useWindowClass } from "../../hooks/useWindowClass";
import { AppSidebar } from "./AppSidebar";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const windowClass = useWindowClass();
  const expanded = windowClass === "expanded";
  return <View style={[styles.shell, { backgroundColor: colors.background }]}>
    {expanded ? <AppSidebar /> : null}
    <View style={styles.content}>{children}</View>
  </View>;
}

const styles = StyleSheet.create({ shell: { flex: 1, flexDirection: "row" }, content: { flex: 1, minWidth: 0 } });

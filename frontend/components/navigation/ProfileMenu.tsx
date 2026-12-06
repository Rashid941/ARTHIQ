import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useAuth } from "../../contexts/AuthContext";
import { useTheme } from "../../contexts/ThemeContext";
import { radius, spacing } from "../../theme/spacing";
import { AppText } from "../ui/AppText";

export function ProfileMenu() {
  const { user, logout } = useAuth();
  const { colors } = useTheme();
  if (!user) return null;
  const initials = user.owner_name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
  return (
    <View style={styles.container}>
      <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]} accessibilityLabel={`Signed in as ${user.owner_name}`}>
        <AppText variant="label" color={colors.primary}>{initials || "A"}</AppText>
      </View>
      <View style={styles.identity}>
        <AppText variant="label" numberOfLines={1}>{user.owner_name}</AppText>
        <AppText variant="caption" color={colors.textSecondary} numberOfLines={1}>{user.email}</AppText>
      </View>
      <Pressable onPress={() => void logout()} accessibilityRole="button" accessibilityLabel="Log out" hitSlop={8} style={styles.logout}>
        <AppText variant="caption" color={colors.textSecondary}>Log out</AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({ container: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md }, avatar: { width: 36, height: 36, borderRadius: radius.full, alignItems: "center", justifyContent: "center" }, identity: { flex: 1, minWidth: 0 }, logout: { minHeight: 44, justifyContent: "center", paddingHorizontal: spacing.xs } });

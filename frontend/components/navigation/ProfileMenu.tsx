import React, { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useAuth } from "../../contexts/AuthContext";
import { useTheme } from "../../contexts/ThemeContext";
import { radius, spacing } from "../../theme/spacing";
import { AppText } from "../ui/AppText";

export function ProfileMenu() {
  const { user, logout } = useAuth();
  const { colors } = useTheme();
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  if (!user) return null;
  const initials = user.owner_name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
  const confirmLogout = async () => {
    setLoggingOut(true);
    await logout();
  };
  return (
    <View style={styles.container}>
      <View style={styles.identityRow}>
        <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]} accessibilityLabel={`Signed in as ${user.owner_name}`}>
          <AppText variant="label" color={colors.primary}>{initials || "A"}</AppText>
        </View>
        <View style={styles.identity}>
          <AppText variant="label" numberOfLines={1}>{user.owner_name}</AppText>
          <AppText variant="caption" color={colors.textSecondary} numberOfLines={1}>{user.email}</AppText>
        </View>
      </View>
      {confirmingLogout ? (
        <View style={styles.confirmRow}>
          <AppText variant="caption" color={colors.textSecondary} style={styles.confirmLabel}>Sign out?</AppText>
          <Pressable
            onPress={() => void confirmLogout()}
            accessibilityRole="button"
            accessibilityLabel="Confirm sign out"
            accessibilityState={{ disabled: loggingOut }}
            disabled={loggingOut}
            style={[styles.actionButton, { backgroundColor: colors.dangerSoft }]}
          >
            <AppText variant="caption" color={colors.danger}>{loggingOut ? "Signing out..." : "Confirm"}</AppText>
          </Pressable>
          <Pressable
            onPress={() => setConfirmingLogout(false)}
            accessibilityRole="button"
            accessibilityLabel="Cancel sign out"
            accessibilityState={{ disabled: loggingOut }}
            disabled={loggingOut}
            style={styles.actionButton}
          >
            <AppText variant="caption" color={colors.textSecondary}>Cancel</AppText>
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={() => setConfirmingLogout(true)}
          accessibilityRole="button"
          accessibilityLabel="Log out"
          hitSlop={8}
          style={styles.logout}
        >
          <AppText variant="caption" color={colors.textSecondary}>Log out</AppText>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs, padding: spacing.md },
  identityRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  avatar: { width: 36, height: 36, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  identity: { flex: 1, minWidth: 0 },
  logout: { minHeight: 44, justifyContent: "center", paddingHorizontal: spacing.xs },
  confirmRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4, minHeight: 44 },
  confirmLabel: { flex: 1 },
  actionButton: { minHeight: 38, justifyContent: "center", paddingHorizontal: spacing.xs, borderRadius: radius.sm },
});

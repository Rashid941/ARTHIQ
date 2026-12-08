import React from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import type { ScrollViewInstance } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuthTheme } from "./AuthTheme";
import { AuthText } from "./AuthText";
import { BrandHeader } from "./BrandHeader";

const BRAND_NAVY = "#0D1322";
const AuthInputScrollContext = React.createContext<((target: number) => void) | null>(null);

export function useAuthInputScroll() {
  return React.useContext(AuthInputScrollContext);
}

function BrandFact({ icon, title, description }: { icon: string; title: string; description: string }) {
  return (
    <View style={styles.factRow}>
      <MaterialCommunityIcons name={icon as never} size={21} color="#C3C0FF" />
      <View style={styles.factText}>
        <AuthText variant="bodySmall" color="#F8FAFC" style={styles.factTitle}>{title}</AuthText>
        <AuthText variant="caption" color="#A7B0C4" style={styles.factDescription}>{description}</AuthText>
      </View>
    </View>
  );
}

export function AuthShell({
  children,
  title,
  subtitle,
  titleSize = "large",
  subtitleVariant = "body",
  footer,
  backLabel,
  onBack,
  footerTagline,
  showCopyright = true,
  footerAtBottom = false,
  compact = false,
}: {
  children: React.ReactNode;
  title: string;
  subtitle: string;
  titleSize?: "large" | "medium";
  subtitleVariant?: "body" | "bodySmall";
  footer?: React.ReactNode;
  backLabel?: string;
  onBack?: () => void;
  footerTagline?: boolean;
  showCopyright?: boolean;
  footerAtBottom?: boolean;
  compact?: boolean;
}) {
  const { colors, isDark, toggleTheme } = useAuthTheme();
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === "web" && width >= 1024;
  const compactMobile = compact && !desktop;
  const canvas = colors.background;
  const scrollRef = React.useRef<ScrollViewInstance | null>(null);
  const scrollToFocusedInput = React.useCallback((target: number) => {
    if (Platform.OS !== "android") return;
    setTimeout(() => {
      scrollRef.current?.scrollResponderScrollNativeHandleToKeyboard(target, 32, true);
    }, 350);
  }, []);

  return (
    <AuthInputScrollContext.Provider value={scrollToFocusedInput}>
      <SafeAreaView style={[styles.safe, { backgroundColor: canvas }]}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : "height"}>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={[
              styles.page,
              compactMobile && styles.compactPage,
              desktop && styles.desktopPage,
            ]}
            keyboardShouldPersistTaps="handled"
          >
          <View
            style={[
              styles.shell,
              desktop && styles.desktopShell,
              { backgroundColor: desktop ? colors.surface : canvas },
              desktop && { borderColor: colors.border },
            ]}
          >
            {desktop ? (
              <View style={styles.brandPanel}>
                <View>
                  <Image
                    source={require("../../assets/images/brand-wordmark.png")}
                    resizeMode="contain"
                    accessibilityLabel="ARTHIQ — Business, Made Intelligent."
                    style={styles.desktopLogo}
                  />
                  <View style={styles.brandCopy}>
                    <AuthText variant="headline" color="#F8FAFC" style={styles.brandTitle}>
                      Retail operations, made clear.
                    </AuthText>
                    <AuthText variant="bodySmall" color="#A7B0C4" style={styles.brandDescription}>
                      Keep sales, stock, GST billing, and customer balances together in one business workspace.
                    </AuthText>
                  </View>
                </View>

                <View style={styles.factList}>
                  <BrandFact icon="chart-box-outline" title="Sales and invoices" description="Review recorded transactions and balances." />
                  <BrandFact icon="barcode-scan" title="Products and stock" description="Find items quickly and keep inventory current." />
                  <BrandFact icon="shield-check-outline" title="Business access" description="Workspace access follows account permissions." />
                </View>
                <AuthText variant="caption" color="#848FA5">Business, Made Intelligent.</AuthText>
              </View>
            ) : null}

            <View style={[styles.main, desktop && styles.desktopMain, footerAtBottom && styles.footerStack]}>
              <View style={[styles.header, compactMobile && styles.compactHeader]}>
                {desktop ? (
                  <View style={styles.desktopHeaderLeft}>
                    {onBack ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={backLabel ?? "Go back"}
                        onPress={onBack}
                        hitSlop={8}
                        style={[styles.backButton, { backgroundColor: colors.surface, borderColor: colors.borderStrong }]}
                      >
                        <MaterialCommunityIcons name="arrow-left" size={20} color={colors.text} />
                      </Pressable>
                    ) : null}
                    <View style={styles.workspaceLabel}>
                      <MaterialCommunityIcons name="lock-outline" size={16} color={isDark ? "#C3C0FF" : colors.primary} />
                      <AuthText variant="caption" color={colors.textSecondary}>Workspace authentication</AuthText>
                    </View>
                  </View>
                ) : (
                  onBack ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={backLabel ?? "Go back"}
                      onPress={onBack}
                      hitSlop={8}
                      style={[styles.backButton, { backgroundColor: colors.surface, borderColor: colors.borderStrong }]}
                    >
                      <MaterialCommunityIcons name="arrow-left" size={20} color={colors.text} />
                    </Pressable>
                  ) : <View style={styles.headerSpacer} />
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Switch to ${isDark ? "light" : "dark"} theme`}
                  onPress={() => void toggleTheme()}
                  hitSlop={10}
                  style={[styles.themeButton, { backgroundColor: colors.surface, borderColor: colors.borderStrong }]}
                >
                  <MaterialCommunityIcons name={isDark ? "white-balance-sunny" : "moon-waning-crescent"} size={19} color={colors.textSecondary} />
                </Pressable>
              </View>

              <View style={[
                styles.content,
                desktop && styles.desktopContent,
                compactMobile && styles.compactContent,
              ]}>
                <BrandHeader />
                <View style={[styles.heading, compactMobile && styles.compactHeading]}>
                  <AuthText
                    variant={titleSize === "medium" ? "title" : "display"}
                    style={StyleSheet.flatten([
                      !desktop ? styles.centeredText : undefined,
                      titleSize === "medium" ? styles.mediumScreenTitle : undefined,
                    ]) || undefined}
                  >
                    {title}
                  </AuthText>
                  <AuthText
                    variant={subtitleVariant}
                    color={colors.textSecondary}
                    style={!desktop ? styles.centeredText : undefined}
                  >
                    {subtitle}
                  </AuthText>
                </View>
                {children}
                {footer && !footerAtBottom ? (
                  <View style={[styles.footer, compactMobile && styles.compactFooter]}>{footer}</View>
                ) : null}
              </View>

              {footer && footerAtBottom ? (
                <View style={[styles.footer, compactMobile && styles.compactFooter]}>{footer}</View>
              ) : null}
              {!footerTagline && showCopyright ? (
                <AuthText variant="caption" color={colors.muted} style={styles.copyright}>
                  ARTHIQ © {new Date().getFullYear()}.
                </AuthText>
              ) : null}
              {footerTagline ? (
                <View style={[
                  styles.welcomeFooter,
                  compactMobile && styles.compactWelcomeFooter,
                  { borderTopColor: colors.border },
                ]}>
                  <AuthText variant="caption" color={colors.muted}>
                    ARTHIQ © {new Date().getFullYear()}.
                  </AuthText>
                  <AuthText variant="caption" color={colors.muted}>
                    Business, Made Intelligent.
                  </AuthText>
                </View>
              ) : null}
            </View>
          </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </AuthInputScrollContext.Provider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1 },
  page: { flexGrow: 1, paddingHorizontal: 22, paddingVertical: 18 },
  compactPage: { paddingVertical: 8 },
  desktopPage: { justifyContent: "center", paddingHorizontal: 28, paddingVertical: 28, minHeight: "100%" },
  shell: { flexGrow: 1, width: "100%", maxWidth: 480, alignSelf: "center" },
  desktopShell: {
    maxWidth: 1180,
    minHeight: 700,
    flexGrow: 0,
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 18,
    overflow: "hidden",
    shadowColor: "#050812",
    shadowOpacity: 0.13,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 18 },
    elevation: 10,
  },
  brandPanel: {
    flex: 5,
    minWidth: 340,
    backgroundColor: BRAND_NAVY,
    paddingHorizontal: 38,
    paddingVertical: 36,
    justifyContent: "space-between",
    borderRightWidth: 1,
    borderRightColor: "#283044",
  },
  desktopLogo: { width: 220, height: 62, alignSelf: "flex-start" },
  brandCopy: { gap: 12, marginTop: 34, maxWidth: 400 },
  brandTitle: { fontSize: 28, lineHeight: 36 },
  brandDescription: { lineHeight: 22 },
  factList: { gap: 22, marginVertical: 30 },
  factRow: { flexDirection: "row", alignItems: "flex-start", gap: 14 },
  factText: { flex: 1, gap: 4 },
  factTitle: { fontWeight: "600" },
  factDescription: { lineHeight: 18 },
  main: { flexGrow: 1, paddingHorizontal: 0, paddingTop: 2 },
  footerStack: { flexDirection: "column" },
  desktopMain: { flex: 7, paddingHorizontal: 48, paddingTop: 32, paddingBottom: 20, justifyContent: "space-between" },
  header: { minHeight: 60, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 18 },
  compactHeader: { minHeight: 48, marginBottom: 8 },
  headerSpacer: { flex: 1 },
  desktopHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 14 },
  backButton: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  workspaceLabel: { flexDirection: "row", alignItems: "center", gap: 8 },
  themeButton: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  content: { width: "100%", maxWidth: 480, alignSelf: "center", flexGrow: 1, justifyContent: "center", paddingTop: 18, paddingBottom: 14 },
  compactContent: { justifyContent: "flex-start", paddingTop: 4, paddingBottom: 4 },
  desktopContent: { maxWidth: 520, paddingTop: 10, paddingBottom: 18 },
  heading: { gap: 8, marginBottom: 24 },
  compactHeading: { marginBottom: 12 },
  centeredText: { textAlign: "center" },
  mediumScreenTitle: { fontSize: 28, lineHeight: 35 },
  footer: { marginTop: 22 },
  compactFooter: { marginTop: 10 },
  copyright: { textAlign: "center", paddingTop: 18, paddingBottom: 4 },
  welcomeFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  compactWelcomeFooter: { marginTop: 8, paddingTop: 8 },
});

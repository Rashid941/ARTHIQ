
import React, { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { Stack, useGlobalSearchParams, useRouter, useSegments } from "expo-router";
import { useFonts } from "expo-font";
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from "@expo-google-fonts/inter";
import { SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AuthProvider, useAuth } from "../contexts/AuthContext";
import { ThemeProvider } from "../contexts/ThemeContext";
import { useTheme } from "../contexts/ThemeContext";
import { LanguageProvider } from "../contexts/LanguageContext";

function NavigationGuard() {
  const { isAuthenticated, isLoading } = useAuth();
  const { colors, isDark, isLoading: isThemeLoading } = useTheme();
  const segments = useSegments();
  const params = useGlobalSearchParams<{
    dashboardSource?: string;
    dashboardScenario?: string;
  }>();
  const router = useRouter();
  const fixtureParams = __DEV__ && params.dashboardSource === "fixtures"
    ? {
        dashboardSource: "fixtures" as const,
        ...(typeof params.dashboardScenario === "string"
          ? { dashboardScenario: params.dashboardScenario }
          : {}),
      }
    : null;

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === "(auth)";
    const inTabsGroup = segments[0] === "(tabs)";

    if (!isAuthenticated && inTabsGroup) {
      router.replace(fixtureParams
        ? { pathname: "/(auth)/login", params: fixtureParams }
        : "/(auth)/login");
    } else if (isAuthenticated && inAuthGroup) {
      router.replace(fixtureParams
        ? { pathname: "/(tabs)", params: fixtureParams }
        : "/(tabs)");
    }
  }, [isAuthenticated, isLoading, segments, router, fixtureParams?.dashboardSource, fixtureParams?.dashboardScenario]);

  if (isLoading || isThemeLoading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: "fade",
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="invoice-detail" />
      <Stack.Screen name="i/[token]" />
    </Stack>
  );
}

function ThemedStatusBar() {
  const { isDark } = useTheme();
  return <StatusBar style={isDark ? "light" : "dark"} />;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  });

  if (!fontsLoaded && !fontError) {
    return <View style={{ flex: 1, backgroundColor: "#F7F8FC", alignItems: "center", justifyContent: "center" }}><ActivityIndicator color="#4F46E5" /></View>;
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <LanguageProvider>
          <AuthProvider>
            <ThemedStatusBar />
            <NavigationGuard />
          </AuthProvider>
        </LanguageProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

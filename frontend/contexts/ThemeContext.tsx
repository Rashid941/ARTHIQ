import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Platform, useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { ThemeColors, ThemeMode, ThemePreference, themes } from "../theme/colors";

const THEME_STORAGE_KEY = "arthiq_theme_preference";

interface ThemeContextValue {
  /** Currently resolved theme, retained for existing screen consumers. */
  theme: ThemeMode;
  /** User choice; system follows the operating-system appearance. */
  preference: ThemePreference;
  colors: ThemeColors;
  isDark: boolean;
  isLoading: boolean;
  setTheme: (theme: ThemePreference) => Promise<void>;
  toggleTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemTheme = useColorScheme();
  const [preference, setPreference] = useState<ThemePreference>("system");
  const [isLoading, setIsLoading] = useState(true);
  const [isHydrated, setIsHydrated] = useState(false);
  // Web server render and the first browser hydration render must match.
  // Native can resolve the system appearance immediately.
  const deferWebSystemTheme = Platform.OS === "web" && !isHydrated;
  const theme: ThemeMode = deferWebSystemTheme
    ? "light"
    : preference === "system"
      ? (systemTheme === "dark" ? "dark" : "light")
      : preference;

  useEffect(() => {
    let mounted = true;

    async function restoreTheme() {
      try {
        const savedTheme = await AsyncStorage.getItem(THEME_STORAGE_KEY);
        if (
          mounted &&
          (savedTheme === "light" || savedTheme === "dark" || savedTheme === "system")
        ) {
          setPreference(savedTheme);
        }
      } catch {
        // Keep the system-derived theme in memory when storage is unavailable.
      } finally {
        if (mounted) {
          setIsHydrated(true);
          setIsLoading(false);
        }
      }
    }

    void restoreTheme();
    return () => {
      mounted = false;
    };
  }, []);

  const setTheme = useCallback(async (nextPreference: ThemePreference) => {
    setPreference(nextPreference);
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, nextPreference);
    } catch {
      // The current session still uses the requested preference.
    }
  }, []);

  const toggleTheme = useCallback(async () => {
    await setTheme(theme === "light" ? "dark" : "light");
  }, [theme, setTheme]);

  const value = useMemo<ThemeContextValue>(() => ({
    theme,
    preference,
    colors: themes[theme],
    isDark: theme === "dark",
    isLoading,
    setTheme,
    toggleTheme,
  }), [theme, preference, isLoading, setTheme, toggleTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used inside ThemeProvider.");
  return context;
}

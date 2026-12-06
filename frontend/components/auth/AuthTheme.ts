import { useMemo } from "react";
import type { ThemeColors } from "../../theme/colors";
import { useTheme } from "../../contexts/ThemeContext";

const authPalettes: Record<"light" | "dark", Partial<ThemeColors>> = {
  light: {
    background: "#F7F8FC",
    surface: "#FFFFFF",
    surfaceSecondary: "#F1F3F9",
    surfaceRaised: "#FFFFFF",
    surfaceOverlay: "#FFFFFF",
    text: "#171B2D",
    textSecondary: "#667085",
    muted: "#9299A8",
    textOnPrimary: "#FFFFFF",
    border: "#E8EAF1",
    borderStrong: "#DCE1EC",
    primary: "#4930D5",
    primaryPressed: "#3924B5",
    primarySoft: "#EFEDFF",
    focus: "#4930D5",
  },
  dark: {
    background: "#0D1322",
    surface: "#141C2E",
    surfaceSecondary: "#192238",
    surfaceRaised: "#192238",
    surfaceOverlay: "#202B43",
    text: "#F7F8FC",
    textSecondary: "#A8B1C4",
    muted: "#78839B",
    textOnPrimary: "#0D1322",
    border: "#28334E",
    borderStrong: "#28334E",
    primary: "#A69BFF",
    primaryPressed: "#B9B0FF",
    primarySoft: "#28234D",
    focus: "#A69BFF",
  },
};

export function useAuthTheme() {
  const theme = useTheme();
  const colors = useMemo(
    () => ({ ...theme.colors, ...authPalettes[theme.theme] }),
    [theme.colors, theme.theme],
  );
  return { ...theme, colors };
}

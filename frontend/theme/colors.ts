export type ThemeMode = "light" | "dark";
export type ThemePreference = ThemeMode | "system";

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceSecondary: string;
  surfaceRaised: string;
  surfaceOverlay: string;
  text: string;
  textSecondary: string;
  muted: string;
  textOnPrimary: string;
  border: string;
  borderStrong: string;
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  dashboardAction: string;
  dashboardActionText: string;
  secondary: string;
  tertiary: string;
  success: string;
  successSoft: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  info: string;
  infoSoft: string;
  focus: string;
  statusBar: "light" | "dark";
}

export const themes: Record<ThemeMode, ThemeColors> = {
  light: {
    background: "#FAF8FF",
    surface: "#FFFFFF",
    surfaceSecondary: "#EAEDFF",
    surfaceRaised: "#FFFFFF",
    surfaceOverlay: "#FFFFFF",
    text: "#131B2E",
    textSecondary: "#464555",
    muted: "#777587",
    textOnPrimary: "#FFFFFF",
    border: "#F2F3FF",
    borderStrong: "#C7C4D8",
    primary: "#3525CD",
    primaryPressed: "#4F46E5",
    primarySoft: "#E2DFFF",
    dashboardAction: "#3525CD",
    dashboardActionText: "#FFFFFF",
    secondary: "#006591",
    tertiary: "#005338",
    success: "#005338",
    successSoft: "#E5F5ED",
    danger: "#BA1A1A",
    dangerSoft: "#FFDAD6",
    warning: "#875A00",
    warningSoft: "#FFF3D6",
    info: "#006591",
    infoSoft: "#C9E6FF",
    focus: "#3525CD",
    statusBar: "dark",
  },
  dark: {
    background: "#0E1321",
    surface: "#161B2A",
    surfaceSecondary: "#1A1F2E",
    surfaceRaised: "#252A39",
    surfaceOverlay: "#303444",
    text: "#DEE2F6",
    textSecondary: "#C7C4D7",
    muted: "#908FA0",
    textOnPrimary: "#0E1321",
    border: "#464554",
    borderStrong: "#656477",
    primary: "#A5A7FF",
    primaryPressed: "#C0C1FF",
    primarySoft: "#2A2A4A",
    dashboardAction: "#3525CD",
    dashboardActionText: "#FFFFFF",
    secondary: "#BDC2FF",
    tertiary: "#89CEFF",
    success: "#71D5A8",
    successSoft: "#17382E",
    danger: "#FFB4AB",
    dangerSoft: "#4A2225",
    warning: "#F2C66D",
    warningSoft: "#443517",
    info: "#89CEFF",
    infoSoft: "#163747",
    focus: "#C0C1FF",
    statusBar: "light",
  },
};

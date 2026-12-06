import { Platform, useWindowDimensions } from "react-native";
import { useEffect, useState } from "react";

export type WindowClass = "compact" | "medium" | "expanded";

// Shared layout breakpoints: compact phones, medium tablets, expanded desktop/tablet.
export function useWindowClass(): WindowClass {
  const { width } = useWindowDimensions();
  const [isWebHydrated, setIsWebHydrated] = useState(Platform.OS !== "web");

  useEffect(() => {
    if (Platform.OS === "web") setIsWebHydrated(true);
  }, []);

  // Use the same compact navigation markup for SSR and the first web render.
  if (Platform.OS === "web" && !isWebHydrated) return "compact";
  if (width >= 1024) return "expanded";
  if (width >= 768) return "medium";
  return "compact";
}

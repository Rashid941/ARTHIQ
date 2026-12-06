import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

const LEGACY_ACCESS_TOKEN_KEY = "arthiq_access_token";
const REFRESH_TOKEN_KEY = "arthiq_refresh_token";
const EXPLICIT_LOGOUT_KEY = "arthiq_explicit_logout";

let accessTokenInMemory: string | null = null;
let refreshTokenInMemory: string | null = null;

export type AuthTokens = {
  access_token: string;
  refresh_token?: string | null;
  expires_in: number;
  refresh_expires_in?: number;
  remember_me?: boolean;
  token_type?: string;
};

export function setAccessTokenInMemory(token: string | null): void {
  accessTokenInMemory = token;
}

export async function markExplicitlyLoggedOut(): Promise<void> {
  await AsyncStorage.setItem(EXPLICIT_LOGOUT_KEY, "true");
}

export async function clearExplicitLogoutMarker(): Promise<void> {
  await AsyncStorage.removeItem(EXPLICIT_LOGOUT_KEY);
}

export async function hasExplicitLogoutMarker(): Promise<boolean> {
  return (await AsyncStorage.getItem(EXPLICIT_LOGOUT_KEY)) === "true";
}

export async function getStoredAccessToken(): Promise<string | null> {
  if (accessTokenInMemory) return accessTokenInMemory;
  if (Platform.OS !== "web") {
    // Read once for migration from pre-refresh builds; newly issued access
    // tokens are held in memory and refresh tokens are stored in SecureStore.
    return SecureStore.getItemAsync(LEGACY_ACCESS_TOKEN_KEY);
  }
  return null;
}

export async function getLegacyAccessToken(): Promise<string | null> {
  // Web sessions now rely exclusively on the HttpOnly refresh cookie. Do not
  // restore the former plaintext localStorage access token during migration.
  if (Platform.OS === "web") return null;
  return SecureStore.getItemAsync(LEGACY_ACCESS_TOKEN_KEY);
}

export async function getRefreshToken(): Promise<string | null> {
  if (refreshTokenInMemory) return refreshTokenInMemory;
  if (Platform.OS === "web") return null;
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

export async function storeAuthTokens(
  tokens: AuthTokens,
  rememberMe: boolean,
): Promise<void> {
  accessTokenInMemory = tokens.access_token;
  refreshTokenInMemory = tokens.refresh_token ?? refreshTokenInMemory;

  if (Platform.OS === "web") {
    // The browser refresh token is an HttpOnly server cookie. Only the short
    // lived access token remains in memory; nothing new is written to storage.
    await AsyncStorage.removeItem(LEGACY_ACCESS_TOKEN_KEY);
    return;
  }

  await SecureStore.deleteItemAsync(LEGACY_ACCESS_TOKEN_KEY);
  if (rememberMe && tokens.refresh_token) {
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, tokens.refresh_token, {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
    });
  } else if (!rememberMe) {
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  }
}

export async function clearAuthTokens(): Promise<void> {
  accessTokenInMemory = null;
  refreshTokenInMemory = null;
  if (Platform.OS === "web") {
    await AsyncStorage.removeItem(LEGACY_ACCESS_TOKEN_KEY);
    return;
  }
  await Promise.all([
    SecureStore.deleteItemAsync(LEGACY_ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
  ]);
}

export async function clearLegacyAccessToken(): Promise<void> {
  if (Platform.OS === "web") {
    await AsyncStorage.removeItem(LEGACY_ACCESS_TOKEN_KEY);
  } else {
    await SecureStore.deleteItemAsync(LEGACY_ACCESS_TOKEN_KEY);
  }
}

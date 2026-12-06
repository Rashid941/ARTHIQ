
import { Platform } from "react-native";
import { invalidateDashboardCache } from "./dashboard/dashboardCache";
import {
  AuthTokens,
  clearAuthTokens,
  getRefreshToken,
  storeAuthTokens,
} from "./session";

const WEB_API_URL =
  process.env.EXPO_PUBLIC_API_URL_WEB || "http://127.0.0.1:8000";

const NATIVE_API_URL =
  process.env.EXPO_PUBLIC_API_URL_NATIVE || "http://127.0.0.1:8000";

const ANDROID_REVERSE_API_URL = "http://127.0.0.1:8000";

export function getApiBaseUrlCandidates(
  platform: string,
  webUrl: string,
  nativeUrl: string,
): string[] {
  // adb reverse maps the Android device's loopback port to the development
  // machine. This also needs to work in Gradle-built bundles where __DEV__ may
  // be false. If reverse is unavailable, safe requests can discover the
  // configured native URL and pin it for later calls.
  const candidates = platform === "web"
    ? [webUrl]
    : platform === "android"
      ? [ANDROID_REVERSE_API_URL, nativeUrl]
      : [nativeUrl];

  return [...new Set(candidates.map((url) => url.trim().replace(/\/+$/, "")).filter(Boolean))];
}

const API_BASE_URL_CANDIDATES = getApiBaseUrlCandidates(
  Platform.OS,
  WEB_API_URL,
  NATIVE_API_URL,
);

let activeApiBaseUrl = API_BASE_URL_CANDIDATES[0];
export let API_BASE_URL = activeApiBaseUrl;

function canRetryOnAnotherBaseUrl(path: string, method: string): boolean {
  void path;
  return ["GET", "HEAD", "OPTIONS"].includes(method);
}

let refreshInFlight: Promise<AuthTokens | null> | null = null;

export async function refreshAuthSessionNow(): Promise<AuthTokens | null> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const refreshToken = await getRefreshToken();
    if (Platform.OS !== "web" && !refreshToken) return null;
    let response: Response;
    try {
      response = await fetch(`${activeApiBaseUrl}/api/auth/refresh`, {
        method: "POST",
        credentials: Platform.OS === "web" ? "include" : "omit",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(refreshToken ? { refresh_token: refreshToken } : {}),
      });
    } catch {
      throw new ApiConnectionError(`Cannot refresh ARTHIQ session at ${activeApiBaseUrl}.`);
    }
    if (response.status === 401) {
      await clearAuthTokens();
      return null;
    }
    const raw = await response.text();
    let result: any = {};
    try { result = raw ? JSON.parse(raw) : {}; } catch { result = {}; }
    if (!response.ok) {
      throw new ApiError(typeof result.detail === "string" ? result.detail : "Session renewal failed.", response.status);
    }
    if (typeof result.access_token !== "string") {
      throw new ApiError("The server returned an invalid session renewal response.", 502);
    }
    const tokens = result as AuthTokens;
    await storeAuthTokens(tokens, Boolean(tokens.remember_me));
    return tokens;
  })();
  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export class ApiConnectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiConnectionError";
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const retrySafe = canRetryOnAnotherBaseUrl(path, method);
  const candidates = [
    activeApiBaseUrl,
    ...(retrySafe ? API_BASE_URL_CANDIDATES : []),
  ].filter((url, index, all) => Boolean(url) && all.indexOf(url) === index);
  let response: Response | undefined;
  let failedBaseUrl = activeApiBaseUrl;

  for (const baseUrl of candidates) {
    try {
      response = await fetch(`${baseUrl}${path}`, {
        ...options,
        credentials: Platform.OS === "web" ? "include" : "omit",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...options.headers,
        },
      });
      activeApiBaseUrl = baseUrl;
      API_BASE_URL = baseUrl;
      break;
    } catch {
      failedBaseUrl = baseUrl;
      if (!retrySafe || baseUrl === candidates[candidates.length - 1]) {
        const reverseHint = Platform.OS === "android"
          ? " For USB development, run `adb reverse tcp:8000 tcp:8000`."
          : "";
        throw new ApiConnectionError(
          `Cannot connect to ARTHIQ server at ${failedBaseUrl}. Check your network and backend URL.${reverseHint}`,
        );
      }
    }
  }

  if (!response) {
    throw new ApiConnectionError(`Cannot connect to ARTHIQ server at ${failedBaseUrl}.`);
  }

  if (response.status === 401
      && ["GET", "HEAD"].includes(method)
      && !path.startsWith("/api/auth/")) {
    try {
      const renewed = await refreshAuthSessionNow();
      if (renewed?.access_token) {
        response = await fetch(`${activeApiBaseUrl}${path}`, {
          ...options,
          credentials: Platform.OS === "web" ? "include" : "omit",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            Authorization: `Bearer ${renewed.access_token}`,
            ...options.headers,
          },
        });
      }
    } catch {
      // Preserve the original authorization response; the app will return to sign-in.
    }
  }

  const responseText = await response.text();
  let data: any = {};

  try {
    data = responseText ? JSON.parse(responseText) : {};
  } catch {
    data = { detail: responseText };
  }

  if (!response.ok) {
    const message =
      typeof data.detail === "string"
        ? data.detail
        : `Request failed with status ${response.status}`;

    throw new ApiError(message, response.status);
  }

  if (!["GET", "HEAD", "OPTIONS"].includes(method)
      && /^\/api\/(sales|products|inventory|customers|businesses)(\/|\?|$)/.test(path)) {
    invalidateDashboardCache();
  }

  return data as T;
}

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

import {
  getCurrentUser,
  loginUser,
  logoutAuthSession,
  registerUser,
  AuthTokenResponse,
  RegisterPayload,
  RegisterResponse,
  UserProfile,
} from "../services/auth";
import { refreshAuthSessionNow } from "../services/api";
import {
  clearAuthTokens,
  clearExplicitLogoutMarker,
  clearLegacyAccessToken,
  getLegacyAccessToken,
  getRefreshToken,
  getStoredAccessToken,
  hasExplicitLogoutMarker,
  markExplicitlyLoggedOut,
  setAccessTokenInMemory,
  storeAuthTokens,
} from "../services/session";
import { useOtpListener } from "../services/otpListener";
import { clearAuthFlow } from "../services/authFlow";
import type { OtpListenerMode, OtpListenerRuntimeDiagnostic } from "../services/otpListenerStatus";

type LogoutNotice =
  | "restoration-block-unconfirmed"
  | "server-revocation-unconfirmed"
  | "credential-cleanup-unconfirmed";

interface AuthContextValue {
  user: UserProfile | null;
  logoutNotice: LogoutNotice | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  register: (payload: RegisterPayload, phoneVerificationToken: string, rememberMe: boolean) => Promise<RegisterResponse>;
  establishSession: (tokens: AuthTokenResponse, rememberMe: boolean) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  prepareOtpListener: (channel: "sms" | "email") => Promise<string | null>;
  diagnoseOtpListener: () => Promise<OtpListenerRuntimeDiagnostic>;
  stopOtpListener: () => void;
  otpCode: string | null;
  otpListenerMode: OtpListenerMode;
  otpListenerStatus: string;
  otpListenerFallbackUsed: boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [logoutNotice, setLogoutNotice] = useState<LogoutNotice | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const {
    prepareOtpListener,
    diagnoseOtpListener,
    stopOtpListener,
    otpCode,
    otpListenerMode,
    otpListenerStatus,
    otpListenerFallbackUsed,
  } = useOtpListener();

  const establishSession = useCallback(async (tokens: AuthTokenResponse, rememberMe: boolean) => {
    try {
      await clearExplicitLogoutMarker();
      await storeAuthTokens(tokens, rememberMe);
      const profile = await getCurrentUser(tokens.access_token);
      setUser(profile);
      setLogoutNotice(null);
    } catch (error) {
      try { await logoutAuthSession(tokens.refresh_token); } catch { /* session cleanup is best effort */ }
      await clearAuthTokens();
      setUser(null);
      throw error;
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const token = await getStoredAccessToken();
    if (!token) {
      setUser(null);
      return;
    }
    const profile = await getCurrentUser(token);
    setUser(profile);
  }, []);

  const restoreSession = useCallback(async () => {
    let legacyToken: string | null = null;
    try {
      if (await hasExplicitLogoutMarker()) {
        await clearAuthTokens();
        setUser(null);
        return;
      }

      legacyToken = await getLegacyAccessToken();
      if (legacyToken) {
        setAccessTokenInMemory(legacyToken);
      }
      // Also remove any old Web localStorage token without ever restoring it.
      await clearLegacyAccessToken();

      const refreshed = await refreshAuthSessionNow();
      if (refreshed?.access_token) {
        const profile = await getCurrentUser(refreshed.access_token);
        setUser(profile);
        return;
      }

      if (legacyToken) {
        setAccessTokenInMemory(legacyToken);
        const profile = await getCurrentUser(legacyToken);
        setUser(profile);
        return;
      }
      await clearAuthTokens();
      setUser(null);
    } catch {
      // Keep a remembered refresh credential if the server is temporarily
      // unavailable. A provider/network outage must not destroy the session.
      if (!legacyToken) setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  const login = async (email: string, password: string, rememberMe: boolean) => {
    const tokens = await loginUser(email, password, rememberMe);
    await establishSession(tokens, rememberMe);
  };

  const register = async (
    payload: RegisterPayload,
    phoneVerificationToken: string,
    rememberMe: boolean,
  ) => {
    const result = await registerUser(payload, phoneVerificationToken, rememberMe);
    if (result.token) await establishSession(result.token, rememberMe);
    return result;
  };

  const logout = async () => {
    let restorationBlockConfirmed = false;
    let serverRevocationConfirmed = false;
    let credentialCleanupConfirmed = false;

    stopOtpListener();
    clearAuthFlow();

    try {
      await markExplicitlyLoggedOut();
      restorationBlockConfirmed = true;
    } catch {
      restorationBlockConfirmed = false;
    }

    try {
      const refreshToken = await getRefreshToken();
      await logoutAuthSession(refreshToken);
      serverRevocationConfirmed = true;
    } catch {
      serverRevocationConfirmed = false;
    }

    try {
      await clearAuthTokens();
      credentialCleanupConfirmed = true;
    } catch {
      credentialCleanupConfirmed = false;
    } finally {
      setUser(null);
    }

    setLogoutNotice(
      !restorationBlockConfirmed
        ? "restoration-block-unconfirmed"
        : !serverRevocationConfirmed
        ? "server-revocation-unconfirmed"
        : !credentialCleanupConfirmed
          ? "credential-cleanup-unconfirmed"
          : null,
    );
  };

  return (
    <AuthContext.Provider value={{
      user,
      logoutNotice,
      isLoading,
      isAuthenticated: !!user,
      login,
      register,
      establishSession,
      logout,
      refreshUser,
      prepareOtpListener,
      diagnoseOtpListener,
      stopOtpListener,
      otpCode,
      otpListenerMode,
      otpListenerStatus,
      otpListenerFallbackUsed,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}

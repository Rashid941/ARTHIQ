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
  clearLegacyAccessToken,
  getLegacyAccessToken,
  getRefreshToken,
  getStoredAccessToken,
  setAccessTokenInMemory,
  storeAuthTokens,
} from "../services/session";
import { useOtpListener } from "../services/otpListener";

interface AuthContextValue {
  user: UserProfile | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  register: (payload: RegisterPayload, phoneVerificationToken: string, rememberMe: boolean) => Promise<RegisterResponse>;
  establishSession: (tokens: AuthTokenResponse, rememberMe: boolean) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  prepareOtpListener: (channel: "sms" | "email") => Promise<string | null>;
  stopOtpListener: () => void;
  otpCode: string | null;
  otpListenerStatus: string;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const {
    prepareOtpListener,
    stopOtpListener,
    otpCode,
    otpListenerStatus,
  } = useOtpListener();

  const establishSession = useCallback(async (tokens: AuthTokenResponse, rememberMe: boolean) => {
    await storeAuthTokens(tokens, rememberMe);
    try {
      const profile = await getCurrentUser(tokens.access_token);
      setUser(profile);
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
    const legacyToken = await getLegacyAccessToken();
    if (legacyToken) {
      setAccessTokenInMemory(legacyToken);
    }
    // Also remove any old Web localStorage token without ever restoring it.
    await clearLegacyAccessToken();

    try {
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
    const refreshToken = await getRefreshToken();
    try {
      await logoutAuthSession(refreshToken);
    } finally {
      await clearAuthTokens();
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{
      user,
      isLoading,
      isAuthenticated: !!user,
      login,
      register,
      establishSession,
      logout,
      refreshUser,
      prepareOtpListener,
      stopOtpListener,
      otpCode,
      otpListenerStatus,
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

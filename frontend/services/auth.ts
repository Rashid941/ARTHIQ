
import { apiRequest } from "./api";
import { Platform } from "react-native";

export interface BusinessProfile {
  business_id: string;
  business_name: string;
  business_type: string;
  role: string;
  gstin?: string | null;
  gst_supplier_state_code?: string | null;
  gst_supplier_state_confirmed?: boolean;
  sales_targets?: { daily?: number | null; weekly?: number | null; monthly?: number | null };
  is_active?: boolean;
}

export interface UserProfile {
  user_id: string;
  owner_name: string;
  email: string;
  email_verified?: boolean | null;
  phone_verified?: boolean | null;
  phone_masked?: string | null;
  businesses: BusinessProfile[];
}

export interface RegisterPayload {
  owner_name: string;
  email: string;
  password: string;
  phone: string;
  business_name: string;
  business_type: string;
  account_consent: true;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token?: string | null;
  refresh_expires_in?: number;
  remember_me?: boolean;
}

export interface RegisterResponse {
  message: string;
  user: {
    user_id: string;
    owner_name: string;
    email: string;
  };
  business: {
    business_id: string;
    business_name: string;
    business_type: string;
    role: string;
  };
  token?: AuthTokenResponse | null;
  email_verification_required: boolean;
  email_verification_id?: string | null;
  email_verification_resend_after?: number;
  email_verified: boolean;
}

export type OtpPurpose = "login" | "signup" | "email_verification" | "password_reset";
export type OtpChannel = "sms" | "email";

export interface OtpRequestResult {
  verification_id: string;
  expires_in: number;
  resend_after: number;
  delivery_status?: "provider_accepted" | "not_sent";
  message: string;
}

export interface OtpVerifyResult extends Partial<AuthTokenResponse> {
  verified: boolean;
  password_reset?: boolean;
  phone_verification_token?: string;
}

export interface PhoneLinkRequestResult {
  verification_id: string;
  expires_in: number;
  resend_after: number;
  delivery_status: "provider_accepted" | "not_sent";
  message: string;
}

export interface PhoneLinkVerifyResult {
  verified: boolean;
  phone_verified: boolean;
  phone_masked: string;
}

export function isE164PhoneShape(value: string): boolean {
  const compact = value.trim().replace(/[\s().-]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(compact);
}

function sessionTransport(): "native" | "cookie" {
  return Platform.OS === "web" ? "cookie" : "native";
}

export async function loginUser(
  email: string,
  password: string,
  rememberMe: boolean,
): Promise<AuthTokenResponse> {
  return apiRequest<AuthTokenResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      password,
      remember_me: rememberMe,
      session_transport: sessionTransport(),
    }),
  });
}

export async function registerUser(
  payload: RegisterPayload,
  phoneVerificationToken: string,
  rememberMe: boolean,
): Promise<RegisterResponse> {
  return apiRequest<RegisterResponse>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      ...payload,
      phone_verification_token: phoneVerificationToken,
      remember_me: rememberMe,
      session_transport: sessionTransport(),
      owner_name: payload.owner_name.trim(),
      email: payload.email.trim().toLowerCase(),
      business_name: payload.business_name.trim(),
      business_type: payload.business_type.trim(),
    }),
  });
}

export async function requestOtp(
  destination: string,
  channel: OtpChannel,
  purpose: OtpPurpose,
  appHash?: string,
): Promise<OtpRequestResult> {
  return apiRequest<OtpRequestResult>("/api/auth/otp/request", {
    method: "POST",
    body: JSON.stringify({
      destination: channel === "email" ? destination.trim().toLowerCase() : destination.trim(),
      channel,
      purpose,
      ...(appHash ? { app_hash: appHash } : {}),
    }),
  });
}

export async function verifyOtp(input: {
  verificationId: string;
  destination: string;
  channel: OtpChannel;
  purpose: OtpPurpose;
  code: string;
  rememberMe: boolean;
  newPassword?: string;
}): Promise<OtpVerifyResult> {
  return apiRequest<OtpVerifyResult>("/api/auth/otp/verify", {
    method: "POST",
    body: JSON.stringify({
      verification_id: input.verificationId,
      destination: input.channel === "email" ? input.destination.trim().toLowerCase() : input.destination.trim(),
      channel: input.channel,
      purpose: input.purpose,
      code: input.code,
      remember_me: input.rememberMe,
      session_transport: sessionTransport(),
      ...(input.newPassword ? { new_password: input.newPassword } : {}),
    }),
  });
}

export async function requestPhoneLinkCode(
  phone: string,
  appHash: string | undefined,
  token: string,
): Promise<PhoneLinkRequestResult> {
  return apiRequest<PhoneLinkRequestResult>(
    "/api/auth/phone/link/request",
    {
      method: "POST",
      body: JSON.stringify({
        phone: phone.trim(),
        ...(appHash ? { app_hash: appHash } : {}),
      }),
    },
    token,
  );
}

export async function verifyPhoneLinkCode(
  input: {
    verificationId: string;
    phone: string;
    code: string;
  },
  token: string,
): Promise<PhoneLinkVerifyResult> {
  return apiRequest<PhoneLinkVerifyResult>(
    "/api/auth/phone/link/verify",
    {
      method: "POST",
      body: JSON.stringify({
        verification_id: input.verificationId,
        phone: input.phone.trim(),
        code: input.code,
      }),
    },
    token,
  );
}

export async function logoutAuthSession(refreshToken?: string | null): Promise<void> {
  await apiRequest<{ logged_out: boolean }>("/api/auth/logout", {
    method: "POST",
    body: JSON.stringify(refreshToken ? { refresh_token: refreshToken } : {}),
  });
}

export async function getCurrentUser(
  token: string
): Promise<UserProfile> {
  return apiRequest<UserProfile>(
    "/api/auth/me",
    { method: "GET" },
    token
  );
}

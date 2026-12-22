/**
 * Authentication Service
 * Handles user authentication, session management, and secure token storage.
 * Updated to support Unified Auth (Email/Phone) and Google OAuth via WebBrowser.
 */

import supabase from "../config/supabase";
import { User, AuthSession, ApiResponse } from "../types"; 
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as WebBrowser from "expo-web-browser";
import * as ExpoAuthSession from "expo-auth-session";
import * as AppleAuthentication from "expo-apple-authentication";
import { unregisterPushTokenAsync } from "../utils/pushRegistration";
import { clearMyIdentityCache } from "../utils/myIdentity";
import { stopPresence } from "../utils/presence";
import { keepTokensInSync } from "../utils/sessionGuard";

WebBrowser.maybeCompleteAuthSession();

// Supabase rotates tokens on every refresh — keep the app's saved copy current
keepTokensInSync();

const AUTH_TOKEN_KEY = "auth_token";
const REFRESH_TOKEN_KEY = "refresh_token";
const USER_KEY = "user_data";

/** Where someone lives: "NG" needs a phone number for SOS and journeys; abroad it's optional. */
export type Country = "NG" | "OTHER";

/**
 * Supabase allows one code per address or number per minute. If someone leaves the code screen to read
 * their message and comes back within that minute, the code they already have still works, so we reuse it
 * instead of failing. Saved on the phone because the system may close the app while they're in Gmail.
 */
const SENT_KEY = "strompulse_code_sent";
const wasJustSent = async (id: string): Promise<boolean> => {
  try {
    const last = JSON.parse((await AsyncStorage.getItem(SENT_KEY)) || "null");
    const age = Date.now() - (last?.at ?? 0);
    return last?.id === id && age >= 0 && age < 55_000;
  } catch {
    return false;
  }
};
const markSent = (id: string) => AsyncStorage.setItem(SENT_KEY, JSON.stringify({ id, at: Date.now() })).catch(() => {});
const clearSent = () => AsyncStorage.removeItem(SENT_KEY).catch(() => {});

export class AuthService {
  private static isPhoneNumber(identifier: string): boolean {
    return /^\d+$/.test(identifier.replace(/[\s\-\+]/g, ""));
  }

  private static formatPhoneNumber(phone: string): string {
    let cleaned = phone.replace(/[^\d+]/g, "");
    if (cleaned.startsWith("+")) return cleaned;
    if (cleaned.startsWith("0") && cleaned.length === 11) {
      return "+234" + cleaned.substring(1);
    }
    if (cleaned.startsWith("234") && cleaned.length === 13) {
      return "+" + cleaned;
    }
    return "+" + cleaned;
  }

  /** "0803 123 4567", "803…", "234…" or "+234…" → "+2348031234567" */
  static normalizePhone(phone: string): string {
    const digits = phone.replace(/[^\d+]/g, "");
    if (!digits.startsWith("+") && digits.length === 10 && !digits.startsWith("0")) return "+234" + digits;
    return this.formatPhoneNumber(digits);
  }

  static isEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
  }

  private static async keepSession(data: any): Promise<ApiResponse<AuthSession>> {
    if (!data?.user || !data?.session) return { success: false, error: "That code didn't work. Please try again." };
    const sessionData: AuthSession = {
      user: this.mapAuthUser(data.user),
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token || "",
    };
    await this.storeSession(sessionData);
    return { success: true, data: sessionData };
  }

  /**
   * Text a 6-digit code to a phone number.
   * create = true (sign up): makes the account if it's new, saving the name.
   * create = false (log in / forgot password): only works for numbers that already have an account.
   */
  static async sendPhoneCode(phone: string, opts: { create: boolean; fullName?: string; country?: Country }): Promise<ApiResponse<void>> {
    try {
      const number = this.normalizePhone(phone);
      if (await wasJustSent(number)) return { success: true };
      const { error } = await supabase.auth.signInWithOtp({
        phone: number,
        options: {
          shouldCreateUser: opts.create,
          channel: "sms",
          ...(opts.fullName ? { data: { full_name: opts.fullName, role: "user", ...(opts.country ? { country: opts.country } : {}) } } : {}),
        },
      });
      if (error) return { success: false, error: friendlyAuthError(error.message) };
      await markSent(number);
      return { success: true };
    } catch (e) {
      return { success: false, error: friendlyAuthError(String(e)) };
    }
  }

  static async verifyPhoneCode(phone: string, code: string): Promise<ApiResponse<AuthSession>> {
    try {
      const { data, error } = await supabase.auth.verifyOtp({ phone: this.normalizePhone(phone), token: code.trim(), type: "sms" });
      if (error) return { success: false, error: friendlyAuthError(error.message) };
      await clearSent();
      return this.keepSession(data);
    } catch (e) {
      return { success: false, error: friendlyAuthError(String(e)) };
    }
  }

  /** Email a 6-digit code. create = true (sign up) makes the account if it's new; otherwise the email must already have one. */
  static async sendEmailCode(email: string, opts: { create?: boolean; fullName?: string; country?: Country } = {}): Promise<ApiResponse<void>> {
    try {
      const address = email.trim().toLowerCase();
      if (await wasJustSent(address)) return { success: true };
      const { error } = await supabase.auth.signInWithOtp({
        email: address,
        options: {
          shouldCreateUser: !!opts.create,
          ...(opts.fullName ? { data: { full_name: opts.fullName, role: "user", ...(opts.country ? { country: opts.country } : {}) } } : {}),
        },
      });
      if (error) return { success: false, error: friendlyAuthError(error.message) };
      await markSent(address);
      return { success: true };
    } catch (e) {
      return { success: false, error: friendlyAuthError(String(e)) };
    }
  }

  static async verifyEmailCode(email: string, code: string): Promise<ApiResponse<AuthSession>> {
    try {
      const { data, error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: "email" });
      if (error) return { success: false, error: friendlyAuthError(error.message) };
      await clearSent(); // used up: the next request must send a new one
      return this.keepSession(data);
    } catch (e) {
      return { success: false, error: friendlyAuthError(String(e)) };
    }
  }

  /** Set (or reset) the password of the signed-in account. */
  static async setPassword(password: string): Promise<ApiResponse<void>> {
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error && !/same|different from the old/i.test(error.message)) return { success: false, error: friendlyAuthError(error.message) };
      return { success: true };
    } catch (e) {
      return { success: false, error: friendlyAuthError(String(e)) };
    }
  }

  /** Connect an email (optional). Emails it a 6-digit code, confirmed with verifyAddedEmail. */
  static async addEmail(email: string): Promise<ApiResponse<void>> {
    try {
      const address = email.trim().toLowerCase();
      if (await wasJustSent("add:" + address)) return { success: true };
      const { error } = await supabase.auth.updateUser({ email: address });
      if (error) return { success: false, error: friendlyAuthError(error.message) };
      await markSent("add:" + address);
      return { success: true };
    } catch (e) {
      return { success: false, error: friendlyAuthError(String(e)) };
    }
  }

  static async verifyAddedEmail(email: string, code: string): Promise<ApiResponse<AuthSession>> {
    try {
      const { data, error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: "email_change" });
      if (error) return { success: false, error: friendlyAuthError(error.message) };
      await clearSent();
      return this.keepSession(data);
    } catch (e) {
      return { success: false, error: friendlyAuthError(String(e)) };
    }
  }

  /**
   * Add a phone number to the signed-in account (used for SOS and journey alerts, and phone log-in).
   * needsCode: Supabase's "phone confirmations" is on, so it texted a code → confirm with verifyAddedPhone.
   */
  static async addPhone(phone: string): Promise<ApiResponse<{ needsCode: boolean }>> {
    try {
      const number = this.normalizePhone(phone);
      if (await wasJustSent("add:" + number)) return { success: true, data: { needsCode: true } };
      const { data, error } = await supabase.auth.updateUser({ phone: number });
      if (error) return { success: false, error: friendlyAuthError(error.message) };
      const digits = (s?: string) => String(s || "").replace(/\D/g, "");
      if (digits(data.user?.phone) !== digits(number)) {
        await markSent("add:" + number);
        return { success: true, data: { needsCode: true } };
      }
      await clearMyIdentityCache(); // alerts are matched by this number
      return { success: true, data: { needsCode: false } };
    } catch (e) {
      return { success: false, error: friendlyAuthError(String(e)) };
    }
  }

  static async verifyAddedPhone(phone: string, code: string): Promise<ApiResponse<AuthSession>> {
    try {
      const { data, error } = await supabase.auth.verifyOtp({ phone: this.normalizePhone(phone), token: code.trim(), type: "phone_change" });
      if (error) return { success: false, error: friendlyAuthError(error.message) };
      await clearSent();
      await clearMyIdentityCache(); // alerts are matched by this number
      return this.keepSession(data);
    } catch (e) {
      return { success: false, error: friendlyAuthError(String(e)) };
    }
  }

  /** Remember where they live, so people abroad aren't asked for a Nigerian number. */
  static async setCountry(country: Country): Promise<void> {
    try { await supabase.auth.updateUser({ data: { country } }); } catch {}
  }

  /** iPhone only. Apple shares the name just once, on the very first sign-in, so save it then. */
  static async loginWithApple(): Promise<ApiResponse<AuthSession>> {
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      });
      if (!credential.identityToken) return { success: false, error: "Apple didn't confirm who you are. Please try again." };
      const { data, error } = await supabase.auth.signInWithIdToken({ provider: "apple", token: credential.identityToken });
      if (error) return { success: false, error: friendlyAuthError(error.message) };
      const session = await this.keepSession(data);
      const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(" ").trim();
      if (name && session.data?.user.full_name === "Unknown User") {
        await this.updateProfile(name);
        AsyncStorage.setItem("global_name", name).catch(() => {});
      }
      return session;
    } catch (e: any) {
      if (e?.code === "ERR_REQUEST_CANCELED") return { success: false, error: "Apple sign-in was cancelled." };
      return { success: false, error: friendlyAuthError(String(e?.message || e)) };
    }
  }

  /** Log in with phone number or email + password. */
  static async loginWithPassword(identifier: string, password: string): Promise<ApiResponse<AuthSession>> {
    try {
      const id = identifier.trim();
      const credentials = this.isEmail(id) ? { email: id.toLowerCase(), password } : { phone: this.normalizePhone(id), password };
      const { data, error } = await supabase.auth.signInWithPassword(credentials as any);
      if (error) return { success: false, error: friendlyAuthError(error.message) };
      return this.keepSession(data);
    } catch (e) {
      return { success: false, error: friendlyAuthError(String(e)) };
    }
  }

  static async signupWithEmail(
    identifier: string,
    password: string,
    fullName: string,
  ): Promise<ApiResponse<AuthSession>> {
    try {
      const isPhone = this.isPhoneNumber(identifier);
      const credentials = isPhone
        ? { phone: identifier, password }
        : { email: identifier, password };

      const { data, error } = await supabase.auth.signUp({
        ...credentials,
        options: {
          data: {
            full_name: fullName,
            role: "user",
          },
        },
      });

      if (error) return { success: false, error: error.message };
      if (!data.user) return { success: false, error: "User creation failed" };

      if (data.session) {
        await this.storeSession({
          user: this.mapAuthUser(data.user),
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token || "",
        });
      }

      return {
        success: true,
        data: data.session
          ? {
              user: this.mapAuthUser(data.user),
              access_token: data.session.access_token,
              refresh_token: data.session.refresh_token || "",
            }
          : undefined,
      };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  }

  static async loginWithEmail(
    identifier: string,
    password: string,
  ): Promise<ApiResponse<AuthSession>> {
    try {
      const isPhone = this.isPhoneNumber(identifier);
      const credentials = isPhone
        ? { phone: identifier, password }
        : { email: identifier, password };

      const { data, error } = await supabase.auth.signInWithPassword(credentials);

      if (error) return { success: false, error: error.message };
      if (!data.user || !data.session) return { success: false, error: "Login failed" };

      const sessionData: AuthSession = {
        user: this.mapAuthUser(data.user),
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token || "",
      };

      await this.storeSession(sessionData);
      return { success: true, data: sessionData };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  }

  static async loginWithGoogle(): Promise<ApiResponse<AuthSession>> {
    try {
      const redirectUrl = ExpoAuthSession.makeRedirectUri();

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: redirectUrl,
          skipBrowserRedirect: true, 
        },
      });

      if (error) return { success: false, error: error.message };
      if (!data?.url) return { success: false, error: "No URL returned" };

      const result = await WebBrowser.openAuthSessionAsync(
        data.url,
        redirectUrl,
      );

      if (result.type === "success") {
        const params = result.url.split("#")[1];
        if (!params) return { success: false, error: "No tokens returned" };

        const urlParams = new URLSearchParams(params);
        const accessToken = urlParams.get("access_token");
        const refreshToken = urlParams.get("refresh_token");

        if (accessToken && refreshToken) {
          const { data: sessionData, error: sessionError } =
            await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });

          if (sessionError) throw sessionError;

          if (sessionData.session) {
            const appSession: AuthSession = {
              user: this.mapAuthUser(sessionData.session.user),
              access_token: sessionData.session.access_token,
              refresh_token: sessionData.session.refresh_token || "",
            };

            await this.storeSession(appSession);
            return { success: true, data: appSession };
          }
        }
      }

      return { success: false, error: "Google sign-in was cancelled." };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  }

  static async loginWithPhoneOTP(
    phone: string,
  ): Promise<ApiResponse<{ sessionId: string }>> {
    try {
      const { data, error } = await supabase.auth.signInWithOtp({ phone });
      if (error) return { success: false, error: error.message };
      return {
        success: true,
        data: { sessionId: ((data as any)?.user?.id as string) || "" },
      };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  }

  // UPDATED: Now dynamically checks if the identifier is an email or phone number
  // and correctly sets the type to "signup" for emails or "sms" for phones.
  static async verifyOTP(
    identifier: string,
    token: string,
  ): Promise<ApiResponse<AuthSession>> {
    try {
      const isPhone = this.isPhoneNumber(identifier);
      
      let verifyParams: any = {
        token: token,
      };

      if (isPhone) {
        verifyParams.phone = identifier;
        verifyParams.type = "sms";
      } else {
        verifyParams.email = identifier;
        verifyParams.type = "signup"; // CRITICAL: This allows email 6-digit OTP verification
      }

      const { data, error } = await supabase.auth.verifyOtp(verifyParams);

      if (error) return { success: false, error: error.message };
      if (!data.user || !data.session) return { success: false, error: "OTP verification failed" };

      const sessionData: AuthSession = {
        user: this.mapAuthUser(data.user),
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token || "",
      };

      await this.storeSession(sessionData);
      return { success: true, data: sessionData };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  }

  static async getCurrentSession(): Promise<AuthSession | null> {
    try {
      const jsonStr = await SecureStore.getItemAsync(USER_KEY);
      if (jsonStr) return JSON.parse(jsonStr);
      return null;
    } catch (error) {
      console.error("Error retrieving session:", error);
      return null;
    }
  }

  static async storeSession(session: AuthSession): Promise<void> {
    try {
      await SecureStore.setItemAsync(USER_KEY, JSON.stringify(session));
      await SecureStore.setItemAsync(AUTH_TOKEN_KEY, session.access_token);
      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, session.refresh_token);
    } catch (error) {
      console.error("Error storing session:", error);
    }
  }

  static async refreshToken(): Promise<ApiResponse<string>> {
    try {
      const refreshToken = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
      if (!refreshToken) return { success: false, error: "No refresh token available" };

      const { data, error } = await supabase.auth.refreshSession({
        refresh_token: refreshToken,
      });

      if (error) return { success: false, error: error.message };

      if (data.session) {
        await SecureStore.setItemAsync(
          AUTH_TOKEN_KEY,
          data.session.access_token,
        );
        return { success: true, data: data.session.access_token };
      }

      return { success: false, error: "Token refresh failed" };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  }

  static async logout(): Promise<ApiResponse<void>> {
    try {
      // Stop this phone receiving the old account's SOS / journey alerts (must run BEFORE signOut,
      // while we're still logged in), then forget the cached phone number.
      await unregisterPushTokenAsync();
      await clearMyIdentityCache();
      stopPresence();

      const { error } = await supabase.auth.signOut();
      if (error) console.warn("Supabase logout error:", error);

      await SecureStore.deleteItemAsync(USER_KEY);
      await SecureStore.deleteItemAsync(AUTH_TOKEN_KEY);
      await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);

      return { success: true };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  }

  static async updateProfile(
    fullName: string,
    avatarUrl?: string,
  ): Promise<ApiResponse<User>> {
    try {
      const { data, error } = await supabase.auth.updateUser({
        data: {
          full_name: fullName,
          avatar_url: avatarUrl,
        },
      });

      if (error) return { success: false, error: error.message };
      if (!data.user) return { success: false, error: "Profile update failed" };

      const user = this.mapAuthUser(data.user);
      const session = await this.getCurrentSession();
      if (session) {
        session.user = user;
        await this.storeSession(session);
      }

      return { success: true, data: user };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  }

  static async changePassword(newPassword: string): Promise<ApiResponse<void>> {
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  }

  static async requestPasswordReset(email: string): Promise<ApiResponse<void>> {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: "strompulse://auth/reset-password",
      });

      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  }

  private static mapAuthUser(authUser: any): User {
    return {
      id: authUser.id,
      email: authUser.email,
      phone: authUser.phone,
      full_name: authUser.user_metadata?.full_name || "Unknown User",
      role: authUser.user_metadata?.role || "user",
      avatar_url: authUser.user_metadata?.avatar_url,
      created_at: authUser.created_at,
      updated_at: authUser.updated_at,
    };
  }

  static async isAuthenticated(): Promise<boolean> {
    const session = await this.getCurrentSession();
    return !!session?.access_token;
  }
}

/** Supabase's messages → plain words for users */
export function friendlyAuthError(msg: string): string {
  const m = (msg || "").toLowerCase();
  if (m.includes("couldn't send the sms code") || m.includes("sms codes only go to")) return msg; // from our send-sms function
  if (m.includes("invalid login credentials")) return "Wrong phone number / email or password.";
  if (m.includes("signups not allowed") || m.includes("user not found") || m.includes("otp_disabled"))
    return "There's no Strompulse account with that email or number. Check it, or create an account.";
  if (m.includes("expired") || m.includes("invalid") && m.includes("token")) return "That code is wrong or has expired. Check it, or send a new one.";
  if (m.includes("email rate limit")) return "We're sending a lot of codes right now. Please try again in a few minutes.";
  if (m.includes("email address") && m.includes("invalid")) return "That email address doesn't look right. Check it and try again.";
  if (m.includes("rate limit") || m.includes("security purposes") || m.includes("too many")) return "Please wait a minute before asking for another code.";
  if (m.includes("not authorized") || (m.includes("error sending") && m.includes("email")) || m.includes("magic link"))
    return "We couldn't send the email code right now. Please try again shortly.";
  // Keep the provider's reason so the real problem (credit, region, number) can be seen and fixed
  if (m.includes("sms") || m.includes("twilio") || m.includes("provider")) return `We couldn't send the SMS code. (${msg.replace(/^error sending [a-z ]+otp to provider:\s*/i, "")})`;
  if (m.includes("password") && m.includes("at least")) return "Your password needs at least 6 characters.";
  if (m.includes("already") && (m.includes("registered") || m.includes("exists"))) return "That email or number is already used by another account.";
  if (m.includes("network") || m.includes("fetch")) return "No internet connection. Check your data or Wi-Fi.";
  return msg && msg !== "{}" ? msg : "Something went wrong. Please try again.";
}

export default AuthService;
/**
 * Log in — phone number (or email) + password, like every standard app.
 *   • "Forgot password?" → reset it with a code sent to your phone or email
 *   • "Log in with a code instead" → no password needed, we send you a code
 *   • Continue with Google, and Continue with Apple on iPhone
 */
import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, BackHandler } from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { AuthStackParamList } from "../navigation/AuthNavigator";
import AuthService from "../services/authService";
import { useSmsCodes } from "../utils/smsCodes";
import { guessCountry } from "../utils/guessCountry";
import SocialButtons from "../components/auth/SocialButtons";
import {
  A, AuthScreen, Label, Field, PhoneField, CodeInput, ResendTimer, PrimaryButton, TextButton, ErrorText,
  validNgPhone, prettyPhone,
} from "../components/auth/AuthUI";

type Props = NativeStackScreenProps<AuthStackParamList, "Login">;
type Mode = "phone" | "email";

const LoginScreen: React.FC<Props> = ({ navigation }) => {
  const smsOn = useSmsCodes();
  const [mode, setMode] = useState<Mode>(() => (guessCountry() === "NG" ? "phone" : "email"));
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Code login
  const [codeStep, setCodeStep] = useState(false);
  const [code, setCode] = useState("");
  const [sentAt, setSentAt] = useState(0);

  // Phone's back button on the code step returns to the log-in form
  useEffect(() => {
    if (!codeStep) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { setCodeStep(false); setError(null); return true; });
    return () => sub.remove();
  }, [codeStep]);

  const identifier = mode === "phone" ? phone : email;
  const identifierOk = mode === "phone" ? validNgPhone(phone) : AuthService.isEmail(email);

  const login = async () => {
    if (!identifierOk) { setError(mode === "phone" ? "Enter a valid Nigerian phone number." : "Enter a valid email address."); return; }
    if (!password) { setError("Enter your password."); return; }
    setBusy(true); setError(null);
    const res = await AuthService.loginWithPassword(identifier, password);
    setBusy(false);
    if (!res.success) setError(res.error || "Couldn't log in.");
    // On success the app opens by itself
  };

  const requestCode = () => (mode === "email" ? AuthService.sendEmailCode(email) : AuthService.sendPhoneCode(phone, { create: false }));

  const sendLoginCode = async () => {
    if (!identifierOk) { setError(`Enter your ${mode === "phone" ? "phone number" : "email"} first, then tap "Log in with a code".`); return; }
    setBusy(true); setError(null);
    const res = await requestCode();
    setBusy(false);
    if (!res.success) { setError(res.error || "Couldn't send the code."); return; }
    setCode(""); setSentAt(Date.now()); setCodeStep(true);
  };

  const verifyLoginCode = async (value = code) => {
    if (value.length !== 6 || busy) return;
    setBusy(true); setError(null);
    const res = mode === "email" ? await AuthService.verifyEmailCode(email, value) : await AuthService.verifyPhoneCode(phone, value);
    setBusy(false);
    if (!res.success) {
      setError(res.error || "That code didn't work.");
      if (!/internet/i.test(res.error || "")) setCode("");
    }
  };

  if (codeStep) {
    return (
      <AuthScreen onBack={() => { setCodeStep(false); setError(null); }} title="Enter the code" subtitle={mode === "email" ? `We emailed a 6-digit code to ${email.trim()}. Check your spam folder too.` : `We sent a 6-digit code by SMS to ${prettyPhone(phone)}.`}>
        <CodeInput value={code} onChange={(v) => { setCode(v); setError(null); }} onComplete={verifyLoginCode} error={!!error} />
        <ErrorText>{error}</ErrorText>
        <PrimaryButton title="Log in" onPress={() => verifyLoginCode()} loading={busy} disabled={code.length !== 6} />
        <View style={{ marginTop: 18 }}>
          <ResendTimer seconds={60} resetKey={sentAt} onResend={async () => {
            setError(null);
            const r = await requestCode();
            if (!r.success) setError(r.error || "Couldn't resend the code.");
            return r.success;
          }} />
        </View>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      pose="login"
      onBack={() => navigation.goBack()}
      title="Welcome back"
      subtitle="Log in to see live power, safety alerts and your communities."
      footer={
        <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", marginTop: 16 }}>
          <Text style={{ fontFamily: "DMSans_400Regular", fontSize: 14, color: A.sub }}>New to Strompulse? </Text>
          <TextButton title="Create account" onPress={() => navigation.replace("Signup")} />
        </View>
      }
    >
      {/* Phone / Email switch */}
      <View style={{ flexDirection: "row", backgroundColor: A.input, borderRadius: 16, padding: 4 }}>
        {(["phone", "email"] as Mode[]).map((m) => (
          <TouchableOpacity key={m} style={{ flex: 1 }} onPress={() => { setMode(m); setError(null); }}>
            <View style={{ paddingVertical: 10, borderRadius: 12, alignItems: "center", backgroundColor: mode === m ? "#FFF" : "transparent" }}>
              <Text style={{ fontFamily: "DMSans_700Bold", fontSize: 14, color: mode === m ? A.ink : A.sub }}>{m === "phone" ? "Phone number" : "Email"}</Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>

      {mode === "phone" ? (
        <>
          <Label>Phone number</Label>
          <PhoneField value={phone} onChangeText={setPhone} />
        </>
      ) : (
        <>
          <Label>Email</Label>
          <Field icon="mail" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" />
        </>
      )}
      <Label>Password</Label>
      <Field icon="lock" secure value={password} onChangeText={setPassword} placeholder="Your password" autoComplete="password" textContentType="password" onSubmitEditing={login} />
      <View style={{ alignItems: "flex-end" }}>
        <TextButton title="Forgot password?" center={false} onPress={() => navigation.navigate("ForgotPassword", { identifier: identifier.trim() || undefined })} />
      </View>
      <ErrorText>{error}</ErrorText>
      <PrimaryButton title="Log in" onPress={login} loading={busy && !codeStep} disabled={!identifier.trim() || !password} />
      {mode === "email" || smsOn
        ? <TextButton title="Log in with a code instead" onPress={sendLoginCode} />
        : <TextButton title="Log in with an email code" onPress={() => { setMode("email"); setError(null); }} />}

      <SocialButtons />
    </AuthScreen>
  );
};

export default LoginScreen;

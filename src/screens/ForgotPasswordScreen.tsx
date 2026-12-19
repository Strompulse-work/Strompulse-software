/**
 * Forgot password — standard 3 steps:
 *   1. Your phone number (or the email connected to your account)
 *   2. Enter the 6-digit code we send
 *   3. Choose a new password  →  you're logged in
 * Confirming the code signs you in; the app waits (onboarding "pending") until the new password is saved.
 */
import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, Alert, BackHandler } from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { AuthStackParamList } from "../navigation/AuthNavigator";
import AuthService from "../services/authService";
import { useSmsCodes } from "../utils/smsCodes";
import { setOnboardingPending } from "../utils/onboarding";
import {
  A, AuthScreen, Label, Field, PhoneField, CodeInput, ResendTimer, PrimaryButton, TextButton, ErrorText,
  validNgPhone, prettyPhone,
} from "../components/auth/AuthUI";

type Props = NativeStackScreenProps<AuthStackParamList, "ForgotPassword">;
type Mode = "phone" | "email";

const ForgotPasswordScreen: React.FC<Props> = ({ navigation, route }) => {
  const given = route.params?.identifier || "";
  const smsOn = useSmsCodes();
  const [mode, setMode] = useState<Mode>(!smsOn || AuthService.isEmail(given) ? "email" : "phone");
  const [phone, setPhone] = useState(AuthService.isEmail(given) ? "" : given);
  const [email, setEmail] = useState(AuthService.isEmail(given) ? given : "");
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState(0);

  useEffect(() => () => setOnboardingPending(false), []);

  // Phone's back button: code → first step; new password → ask, because they're already logged in
  useEffect(() => {
    if (step === 0) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (step === 1) { setStep(0); setError(null); return true; }
      Alert.alert("Keep your old password?", "You're logged in, but your password hasn't been changed.", [
        { text: "Set new password", style: "cancel" },
        { text: "Keep old one", onPress: () => setOnboardingPending(false) },
      ]);
      return true;
    });
    return () => sub.remove();
  }, [step]);

  const target = mode === "phone" ? prettyPhone(phone) : email.trim();

  const send = async () => {
    if (mode === "phone" && !validNgPhone(phone)) { setError("Enter a valid Nigerian phone number."); return; }
    if (mode === "email" && !AuthService.isEmail(email)) { setError("Enter a valid email address."); return; }
    setBusy(true); setError(null);
    const res = mode === "phone" ? await AuthService.sendPhoneCode(phone, { create: false }) : await AuthService.sendEmailCode(email);
    setBusy(false);
    if (!res.success) { setError(res.error || "Couldn't send the code."); return; }
    setCode(""); setSentAt(Date.now()); setStep(1);
  };

  const verify = async (value = code) => {
    if (value.length !== 6 || busy) return;
    setBusy(true); setError(null);
    setOnboardingPending(true);
    const res = mode === "phone" ? await AuthService.verifyPhoneCode(phone, value) : await AuthService.verifyEmailCode(email, value);
    setBusy(false);
    if (!res.success) {
      setOnboardingPending(false);
      setError(res.error || "That code didn't work.");
      if (!/internet/i.test(res.error || "")) setCode("");
      return;
    }
    setStep(2);
  };

  const save = async () => {
    if (password.length < 6) { setError("Use at least 6 characters."); return; }
    setBusy(true); setError(null);
    const res = await AuthService.setPassword(password);
    setBusy(false);
    if (!res.success) { setError(res.error || "Couldn't save your new password."); return; }
    Alert.alert("Password changed", "You're logged in. Use your new password next time.", [{ text: "OK", onPress: () => setOnboardingPending(false) }]);
  };

  if (step === 1) {
    return (
      <AuthScreen step={1} steps={3} onBack={() => { setStep(0); setError(null); }} title="Enter the code"
        subtitle={mode === "phone" ? `We sent a 6-digit code by SMS to ${target}.` : `We emailed a 6-digit code to ${target}. Check your spam folder too.`}>
        <CodeInput value={code} onChange={(v) => { setCode(v); setError(null); }} onComplete={verify} error={!!error} />
        <ErrorText>{error}</ErrorText>
        <PrimaryButton title="Confirm" onPress={() => verify()} loading={busy} disabled={code.length !== 6} />
        <View style={{ marginTop: 18 }}>
          <ResendTimer seconds={60} resetKey={sentAt} onResend={async () => {
            setError(null);
            const r = mode === "phone" ? await AuthService.sendPhoneCode(phone, { create: false }) : await AuthService.sendEmailCode(email);
            if (!r.success) setError(r.error || "Couldn't resend the code.");
            return r.success;
          }} />
        </View>
      </AuthScreen>
    );
  }

  if (step === 2) {
    return (
      <AuthScreen step={2} steps={3} title="New password" subtitle="Choose a new password for your Strompulse account.">
        <Label>New password</Label>
        <Field icon="lock" secure value={password} onChangeText={setPassword} placeholder="At least 6 characters" autoComplete="password-new" textContentType="newPassword" autoFocus onSubmitEditing={save} />
        <ErrorText>{error}</ErrorText>
        <PrimaryButton title="Save and log in" onPress={save} loading={busy} disabled={password.length < 6} />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen step={0} steps={3} onBack={() => navigation.goBack()} title="Forgot password?"
      subtitle={smsOn ? "No problem. We'll send a code to your phone or email so you can set a new one." : "No problem. We'll send a code to the email on your account so you can set a new one."}>
      {smsOn && <View style={{ flexDirection: "row", backgroundColor: A.input, borderRadius: 16, padding: 4 }}>
        {(["phone", "email"] as Mode[]).map((m) => (
          <TouchableOpacity key={m} style={{ flex: 1 }} onPress={() => { setMode(m); setError(null); }}>
            <View style={{ paddingVertical: 10, borderRadius: 12, alignItems: "center", backgroundColor: mode === m ? "#FFF" : "transparent" }}>
              <Text style={{ fontFamily: "DMSans_700Bold", fontSize: 14, color: mode === m ? A.ink : A.sub }}>{m === "phone" ? "Phone number" : "Email"}</Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>}
      {mode === "phone" ? (
        <>
          <Label>Phone number</Label>
          <PhoneField value={phone} onChangeText={setPhone} autoFocus onSubmitEditing={send} />
        </>
      ) : (
        <>
          <Label>Email</Label>
          <Field icon="mail" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" autoFocus onSubmitEditing={send} />
        </>
      )}
      <ErrorText>{error}</ErrorText>
      <PrimaryButton title="Send code" onPress={send} loading={busy} disabled={mode === "phone" ? !phone.trim() : !email.trim()} />
      <TextButton title="Back to log in" color={A.sub} onPress={() => navigation.goBack()} />
    </AuthScreen>
  );
};

export default ForgotPasswordScreen;

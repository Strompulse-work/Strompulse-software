/**
 * Sign up — the standard phone-first flow:
 *   1. Your name + phone number  →  we text you a 6-digit code
 *   2. Enter the code (fills itself from the SMS on most phones)
 *   3. Create a password (so you can log in with number + password next time)
 *   4. Connect an email — optional, "Skip" is fine (helps recover the account)
 *   5. Choose how Strompulse looks: Light, Dark or Strompulse — or Skip
 * Confirming the code signs you in; the app waits (onboarding "pending") until step 5 is done or skipped.
 */
import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, Alert, BackHandler } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Feather } from "@expo/vector-icons";
import { AuthStackParamList } from "../navigation/AuthNavigator";
import AuthService from "../services/authService";
import { setOnboardingPending } from "../utils/onboarding";
import { useTheme, ThemeMode } from "../theme/ThemeContext";
import {
  A, AuthScreen, Label, Field, PhoneField, CodeInput, ResendTimer, PrimaryButton, TextButton, ErrorText,
  validNgPhone, prettyPhone,
} from "../components/auth/AuthUI";

type Props = NativeStackScreenProps<AuthStackParamList, "Signup">;
type Step = "details" | "code" | "password" | "email" | "theme";
const ORDER: Step[] = ["details", "code", "password", "email", "theme"];

const THEMES: { mode: ThemeMode; label: string; desc: string; icon: any; bg: string; fg: string; card: string }[] = [
  { mode: "light", label: "Light", desc: "Bright and clean", icon: "sun", bg: "#F4F7F5", fg: "#0F172A", card: "#FFFFFF" },
  { mode: "dark", label: "Dark", desc: "Easy on the eyes at night", icon: "moon", bg: "#0E110F", fg: "#FFFFFF", card: "#1F2622" },
  { mode: "stromer", label: "Strompulse", desc: "Our signature green", icon: "zap", bg: "#0B3D2A", fg: "#FFFFFF", card: "#10BE7E" },
];

const SignupScreen: React.FC<Props> = ({ navigation }) => {
  const { themeMode, setThemeMode } = useTheme();
  const [step, setStep] = useState<Step>("details");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState(0);

  const go = (s: Step) => { setError(null); setStep(s); };

  // Done (or skipped the last steps) → into the app
  const finish = () => setOnboardingPending(false);

  // Leaving half-way through after the code was confirmed still signs you in
  useEffect(() => () => setOnboardingPending(false), []);

  const back = () => {
    if (step === "details") { navigation.goBack(); return true; }
    if (step === "code") { go("details"); return true; }
    if (step === "password") {
      Alert.alert("Skip the password?", "You can still log in with a code sent to your phone, and set a password later in Profile.", [
        { text: "Set password", style: "cancel" },
        { text: "Skip", onPress: () => go("email") },
      ]);
      return true;
    }
    if (step === "email") { go("password"); return true; }
    go("email");
    return true;
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", back);
    return () => sub.remove();
  }, [step]);

  // 1 → send code
  const sendCode = async () => {
    if (name.trim().length < 2) { setError("Please enter your name."); return; }
    if (!validNgPhone(phone)) { setError("Enter a valid Nigerian phone number, e.g. 0803 123 4567."); return; }
    setBusy(true); setError(null);
    const res = await AuthService.sendPhoneCode(phone, { create: true, fullName: name.trim() });
    setBusy(false);
    if (!res.success) { setError(res.error || "Couldn't send the code."); return; }
    AsyncStorage.setItem("global_name", name.trim()).catch(() => {});
    setCode(""); setSentAt(Date.now());
    go("code");
  };

  // 2 → verify code (signs in, but stays on these screens)
  const verify = async (value = code) => {
    if (value.length !== 6) return;
    setBusy(true); setError(null);
    setOnboardingPending(true);
    const res = await AuthService.verifyPhoneCode(phone, value);
    setBusy(false);
    if (!res.success) { setOnboardingPending(false); setError(res.error || "That code didn't work."); return; }
    // Keep the name on the account (an existing account keeps its own name)
    if (res.data?.user?.full_name === "Unknown User") AuthService.updateProfile(name.trim()).catch(() => {});
    go("password");
  };

  // 3 → password
  const savePassword = async () => {
    if (password.length < 6) { setError("Use at least 6 characters."); return; }
    setBusy(true); setError(null);
    const res = await AuthService.setPassword(password);
    setBusy(false);
    if (!res.success) { setError(res.error || "Couldn't save your password."); return; }
    go("email");
  };

  // 4 → optional email
  const saveEmail = async () => {
    if (!email.trim()) { go("theme"); return; }
    if (!AuthService.isEmail(email)) { setError("That email doesn't look right."); return; }
    setBusy(true); setError(null);
    const res = await AuthService.addEmail(email);
    setBusy(false);
    if (!res.success) { setError(res.error || "Couldn't connect that email."); return; }
    Alert.alert("Check your inbox", `We sent a confirmation link to ${email.trim()}. Tap it to finish connecting your email.`);
    go("theme");
  };

  const idx = ORDER.indexOf(step);
  const stepProps = { step: idx, steps: ORDER.length, onBack: () => back() };

  if (step === "details") {
    return (
      <AuthScreen
        {...stepProps}
        title="Create your account"
        subtitle="Enter your name and phone number. We'll text you a code to confirm it's you."
        footer={
          <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", marginTop: 16 }}>
            <Text style={{ fontFamily: "DMSans_400Regular", fontSize: 14, color: A.sub }}>Already have an account? </Text>
            <TextButton title="Log in" onPress={() => navigation.replace("Login")} />
          </View>
        }
      >
        <Label>Your name</Label>
        <Field icon="user" value={name} onChangeText={setName} placeholder="e.g. Tunde Bakare" autoCapitalize="words" autoComplete="name" textContentType="name" autoFocus />
        <Label>Phone number</Label>
        <PhoneField value={phone} onChangeText={setPhone} onSubmitEditing={sendCode} />
        <ErrorText>{error}</ErrorText>
        <PrimaryButton title="Send code" onPress={sendCode} loading={busy} disabled={!name.trim() || !phone.trim()} />
        <Text style={{ fontFamily: "DMSans_400Regular", fontSize: 12, color: A.sub, textAlign: "center", marginTop: 14, lineHeight: 18 }}>
          By continuing you agree to Strompulse's Terms and Privacy Policy. Standard SMS rates may apply.
        </Text>
      </AuthScreen>
    );
  }

  if (step === "code") {
    return (
      <AuthScreen {...stepProps} title="Enter the code" subtitle={`We sent a 6-digit code by SMS to ${prettyPhone(phone)}.`}>
        <CodeInput value={code} onChange={(v) => { setCode(v); setError(null); }} onComplete={verify} error={!!error} />
        <ErrorText>{error}</ErrorText>
        <PrimaryButton title="Confirm" onPress={() => verify()} loading={busy} disabled={code.length !== 6} />
        <View style={{ marginTop: 18 }}>
          <ResendTimer resetKey={sentAt} onResend={async () => {
            const r = await AuthService.sendPhoneCode(phone, { create: true, fullName: name.trim() });
            if (!r.success) setError(r.error || "Couldn't resend the code.");
          }} />
        </View>
        <TextButton title="Wrong number? Change it" color={A.sub} onPress={() => go("details")} />
      </AuthScreen>
    );
  }

  if (step === "password") {
    return (
      <AuthScreen {...stepProps} title="Create a password" subtitle="You'll use your phone number and this password to log in.">
        <Label>Password</Label>
        <Field icon="lock" secure value={password} onChangeText={setPassword} placeholder="At least 6 characters" autoComplete="password-new" textContentType="newPassword" autoFocus onSubmitEditing={savePassword} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 }}>
          <Feather name={password.length >= 6 ? "check-circle" : "circle"} size={14} color={password.length >= 6 ? A.green : A.sub} />
          <Text style={{ fontFamily: "DMSans_500Medium", fontSize: 12.5, color: password.length >= 6 ? A.green : A.sub }}>At least 6 characters</Text>
        </View>
        <ErrorText>{error}</ErrorText>
        <PrimaryButton title="Continue" onPress={savePassword} loading={busy} disabled={password.length < 6} />
      </AuthScreen>
    );
  }

  if (step === "email") {
    return (
      <AuthScreen {...stepProps} title="Add your email" subtitle="Optional — it helps you get back into your account if you lose your number.">
        <Label>Email (optional)</Label>
        <Field icon="mail" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" onSubmitEditing={saveEmail} />
        <ErrorText>{error}</ErrorText>
        <PrimaryButton title={email.trim() ? "Connect email" : "Continue"} onPress={saveEmail} loading={busy} />
        <TextButton title="Skip for now" color={A.sub} onPress={() => go("theme")} />
      </AuthScreen>
    );
  }

  // theme
  return (
    <AuthScreen
      {...stepProps}
      title="Choose your look"
      subtitle="Pick a theme. You can change it any time in Profile."
      footer={
        <>
          <PrimaryButton title="Start using Strompulse" onPress={finish} />
          <TextButton title="Skip" color={A.sub} onPress={finish} />
        </>
      }
    >
      <View style={{ gap: 12 }}>
        {THEMES.map((t) => {
          const on = themeMode === t.mode;
          return (
            <TouchableOpacity key={t.mode} activeOpacity={0.85} onPress={() => setThemeMode(t.mode)}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 14, padding: 12, borderRadius: 20, borderWidth: 2, borderColor: on ? A.green : A.line, backgroundColor: on ? A.greenSoft : "#FFF" }}>
                {/* mini preview */}
                <View style={{ width: 64, height: 64, borderRadius: 14, backgroundColor: t.bg, padding: 8, justifyContent: "space-between" }}>
                  <View style={{ height: 8, width: 30, borderRadius: 4, backgroundColor: t.fg, opacity: 0.85 }} />
                  <View style={{ height: 22, borderRadius: 6, backgroundColor: t.card }} />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Feather name={t.icon} size={15} color={A.ink} />
                    <Text style={{ fontFamily: "DMSans_700Bold", fontSize: 16, color: A.ink }}>{t.label}</Text>
                  </View>
                  <Text style={{ fontFamily: "DMSans_400Regular", fontSize: 13, color: A.sub, marginTop: 2 }}>{t.desc}</Text>
                </View>
                <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: on ? A.green : A.line, backgroundColor: on ? A.green : "transparent", justifyContent: "center", alignItems: "center" }}>
                  {on && <Feather name="check" size={14} color="#FFF" />}
                </View>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </AuthScreen>
  );
};

export default SignupScreen;

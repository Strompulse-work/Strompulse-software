/**
 * Sign up:
 *   1. Your country, your name, and:  Nigeria → phone number  ·  another country → email only
 *   2. Enter the 6-digit code we send
 *   3. Create a password
 *   4. Nigeria only: an email (optional). Abroad there's no such step.
 *   5. Choose how Strompulse looks: Light, Dark or Strompulse, or Skip
 * While SMS codes are switched off (utils/smsCodes) we can't text anyone, so Nigerians still give their phone
 * number first, then an email to receive the code. The number is saved once the code is confirmed; step 4 only
 * shows if it couldn't be saved. SOS and journey alerts are matched by it.
 * Confirming the code signs you in; the app waits (onboarding "pending") until step 5 is done or skipped.
 */
import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, Alert, BackHandler } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Feather } from "@expo/vector-icons";
import { AuthStackParamList } from "../navigation/AuthNavigator";
import AuthService, { Country } from "../services/authService";
import { useSmsCodes } from "../utils/smsCodes";
import { guessCountry } from "../utils/guessCountry";
import ConnectPhone from "../components/auth/ConnectPhone";
import SocialButtons from "../components/auth/SocialButtons";
import { setOnboardingPending } from "../utils/onboarding";
import ConnectEmail from "../components/auth/ConnectEmail";
import { useTheme, ThemeMode } from "../theme/ThemeContext";
import {
  A, AuthScreen, Label, Field, PhoneField, CodeInput, ResendTimer, PrimaryButton, TextButton, ErrorText,
  validNgPhone, prettyPhone,
} from "../components/auth/AuthUI";

type Props = NativeStackScreenProps<AuthStackParamList, "Signup">;
type Step = "details" | "code" | "password" | "contact" | "theme";

const PLACES: { id: Country; label: string }[] = [{ id: "NG", label: "🇳🇬  Nigeria" }, { id: "OTHER", label: "🌍  Another country" }];

const THEMES: { mode: ThemeMode; label: string; desc: string; icon: any; bg: string; fg: string; card: string }[] = [
  { mode: "light", label: "Light", desc: "Bright and clean", icon: "sun", bg: "#F4F7F5", fg: "#0F172A", card: "#FFFFFF" },
  { mode: "dark", label: "Dark", desc: "Easy on the eyes at night", icon: "moon", bg: "#0E110F", fg: "#FFFFFF", card: "#1F2622" },
  { mode: "stromer", label: "Strompulse", desc: "Our signature green", icon: "zap", bg: "#0B3D2A", fg: "#FFFFFF", card: "#10BE7E" },
];

const SignupScreen: React.FC<Props> = ({ navigation }) => {
  const { themeMode, setThemeMode } = useTheme();
  const [step, setStep] = useState<Step>("details");
  const smsOn = useSmsCodes();
  const [country, setCountry] = useState<Country>(guessCountry);
  const [sentBy, setSentBy] = useState<"email" | "phone" | null>(null); // fixed once a code is sent
  const by = sentBy ?? (country === "NG" && smsOn ? "phone" : "email"); // how I'm signing up
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [phoneProblem, setPhoneProblem] = useState<string | null>(null); // why my number wasn't saved
  const [hasContact, setHasContact] = useState(false); // an existing account that already has the step 4 detail
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState(0);

  const go = (s: Step) => { setError(null); setStep(s); if (s === "details") setSentBy(null); };
  const askPhone = country === "NG"; // Nigerians always give their phone number first
  const ORDER: Step[] = askPhone && (by === "phone" || step === "contact") ? ["details", "code", "password", "contact", "theme"] : ["details", "code", "password", "theme"];
  const skipContact = country !== "NG" || hasContact;

  // Done (or skipped the last steps) → into the app
  const finish = () => setOnboardingPending(false);

  // Leaving half-way through after the code was confirmed still signs you in
  useEffect(() => () => setOnboardingPending(false), []);

  const back = () => {
    if (step === "details") { navigation.goBack(); return true; }
    if (step === "code") { go("details"); return true; }
    if (step === "password") {
      Alert.alert("Skip the password?", `You can still log in with a code sent to your ${by}, and set a password later with "Forgot password".`, [
        { text: "Set password", style: "cancel" },
        { text: "Skip", onPress: afterPassword },
      ]);
      return true;
    }
    if (step === "contact") { go("password"); return true; }
    go(skipContact ? "password" : "contact");
    return true;
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", back);
    return () => sub.remove();
  }, [step]);

  const requestCode = () => {
    const opts = { create: true, fullName: name.trim(), country };
    return by === "email" ? AuthService.sendEmailCode(email, opts) : AuthService.sendPhoneCode(phone, opts);
  };

  // 1 → send code
  const sendCode = async () => {
    if (name.trim().length < 2) { setError("Please enter your name."); return; }
    if (askPhone && !validNgPhone(phone)) { setError("Enter a valid Nigerian phone number, e.g. 0906 012 2891."); return; }
    if (by === "email" && !AuthService.isEmail(email)) { setError("Enter a valid email address."); return; }
    setBusy(true); setError(null);
    const res = await requestCode();
    setBusy(false);
    if (!res.success) { setError(res.error || "Couldn't send the code."); return; }
    AsyncStorage.setItem("global_name", name.trim()).catch(() => {});
    setCode(""); setSentAt(Date.now()); setSentBy(by);
    go("code");
  };

  // 2 → verify code (signs in, but stays on these screens)
  const verify = async (value = code) => {
    if (value.length !== 6 || busy) return;
    setBusy(true); setError(null);
    setOnboardingPending(true);
    const res = by === "email" ? await AuthService.verifyEmailCode(email, value) : await AuthService.verifyPhoneCode(phone, value);
    if (!res.success) {
      setBusy(false);
      setOnboardingPending(false);
      setError(res.error || "That code didn't work.");
      if (!/internet/i.test(res.error || "")) setCode("");
      return;
    }
    // Keep the name on the account (an existing account keeps its own name)
    if (res.data?.user?.full_name === "Unknown User") AuthService.updateProfile(name.trim()).catch(() => {});
    AuthService.setCountry(country); // an existing account may not have it yet
    let done = !!(by === "email" ? res.data?.user?.phone : res.data?.user?.email);
    // The code went to their email, so add the phone number they gave in step 1
    if (askPhone && by === "email" && !done) {
      const saved = await AuthService.addPhone(phone);
      done = saved.success && !saved.data?.needsCode;
      setPhoneProblem(saved.success ? null : saved.error || "Couldn't save your phone number.");
    }
    setHasContact(done);
    setBusy(false);
    go("password");
  };
  const afterPassword = () => go(skipContact ? "theme" : "contact");

  // 3 → password
  const savePassword = async () => {
    if (password.length < 6) { setError("Use at least 6 characters."); return; }
    setBusy(true); setError(null);
    const res = await AuthService.setPassword(password);
    setBusy(false);
    if (!res.success) { setError(res.error || "Couldn't save your password."); return; }
    afterPassword();
  };

  const idx = ORDER.indexOf(step);
  const stepProps = { step: idx, steps: ORDER.length, onBack: () => { back(); } };

  if (step === "details") {
    return (
      <AuthScreen
        {...stepProps}
        pose="signup"
        title="Create your account"
        subtitle={`We'll ${by === "email" ? "email" : "text"} you a code to confirm it's you.`}
        footer={
          <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", marginTop: 16 }}>
            <Text style={{ fontFamily: "DMSans_400Regular", fontSize: 14, color: A.sub }}>Already have an account? </Text>
            <TextButton title="Log in" onPress={() => navigation.replace("Login")} />
          </View>
        }
      >
        <Label>Your country</Label>
        <View style={{ flexDirection: "row", backgroundColor: A.input, borderRadius: 16, padding: 4 }}>
          {PLACES.map((p) => (
            <TouchableOpacity key={p.id} style={{ flex: 1 }} onPress={() => { setCountry(p.id); setError(null); }} accessibilityRole="radio" accessibilityState={{ selected: country === p.id }}>
              <View style={{ paddingVertical: 10, borderRadius: 12, alignItems: "center", backgroundColor: country === p.id ? "#FFF" : "transparent" }}>
                <Text style={{ fontFamily: "DMSans_700Bold", fontSize: 14, color: country === p.id ? A.ink : A.sub }}>{p.label}</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={{ fontFamily: "DMSans_400Regular", fontSize: 12.5, color: A.sub, marginTop: 8 }}>Choose Nigeria if you live there or come from there.</Text>
        <Label>Your name</Label>
        <Field icon="user" value={name} onChangeText={setName} placeholder="e.g. Taiwo Afolabi" autoCapitalize="words" autoComplete="name" textContentType="name" />
        {askPhone && (
          <>
            <Label>Phone number</Label>
            <PhoneField value={phone} onChangeText={setPhone} onSubmitEditing={by === "phone" ? sendCode : undefined} />
          </>
        )}
        {by === "email" && (
          <>
            <Label>{askPhone ? "Email for your code" : "Email"}</Label>
            <Field icon="mail" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" onSubmitEditing={sendCode} />
            {askPhone && <Text style={{ fontFamily: "DMSans_400Regular", fontSize: 12.5, color: A.sub, marginTop: 8 }}>Codes by text message are coming soon. For now we'll email yours.</Text>}
          </>
        )}
        <ErrorText>{error}</ErrorText>
        <PrimaryButton title="Send code" onPress={sendCode} loading={busy} disabled={!name.trim() || (askPhone && !phone.trim()) || (by === "email" && !email.trim())} />
        <Text style={{ fontFamily: "DMSans_400Regular", fontSize: 12, color: A.sub, textAlign: "center", marginTop: 14, lineHeight: 18 }}>
          By continuing you agree to Strompulse's Terms and Privacy Policy.
        </Text>
        <SocialButtons />
      </AuthScreen>
    );
  }

  if (step === "code") {
    return (
      <AuthScreen {...stepProps} title="Enter the code" subtitle={by === "email" ? `We emailed a 6-digit code to ${email.trim()}. Check your spam folder too.` : `We sent a 6-digit code by SMS to ${prettyPhone(phone)}.`}>
        <CodeInput value={code} onChange={(v) => { setCode(v); setError(null); }} onComplete={verify} error={!!error} />
        <ErrorText>{error}</ErrorText>
        <PrimaryButton title="Confirm" onPress={() => verify()} loading={busy} disabled={code.length !== 6} />
        <View style={{ marginTop: 18 }}>
          <ResendTimer seconds={60} resetKey={sentAt} onResend={async () => {
            setError(null);
            const r = await requestCode();
            if (!r.success) setError(r.error || "Couldn't resend the code.");
            return r.success;
          }} />
        </View>
        <TextButton title={by === "email" ? "Wrong email? Change it" : "Wrong number? Change it"} color={A.sub} onPress={() => go("details")} />
      </AuthScreen>
    );
  }

  if (step === "password") {
    return (
      <AuthScreen {...stepProps} title="Create a password" subtitle={`You'll use your ${by === "email" ? (hasContact && askPhone ? "phone number or email" : "email") : "phone number"} and this password to log in.`}>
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

  if (step === "contact" && by === "email") {
    return <ConnectPhone {...stepProps} startWith={phone} problem={phoneProblem} onDone={() => go("theme")} />;
  }

  if (step === "contact") {
    return <ConnectEmail {...stepProps} onDone={() => go("theme")} onSkip={() => go("theme")} />;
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

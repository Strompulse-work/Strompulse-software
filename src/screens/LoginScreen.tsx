/**
 * Log in — phone number (or email) + password, like every standard app.
 *   • "Forgot password?" → reset it with a code sent to your phone or email
 *   • "Log in with a code instead" → no password needed, we text you a code
 *   • Continue with Google (for accounts created with Google)
 */
import React, { useState } from "react";
import { View, Text, TouchableOpacity, Alert, ActivityIndicator } from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { AntDesign } from "@expo/vector-icons";
import { AuthStackParamList } from "../navigation/AuthNavigator";
import AuthService from "../services/authService";
import {
  A, AuthScreen, Label, Field, PhoneField, CodeInput, ResendTimer, PrimaryButton, TextButton, ErrorText,
  validNgPhone, prettyPhone,
} from "../components/auth/AuthUI";

type Props = NativeStackScreenProps<AuthStackParamList, "Login">;
type Mode = "phone" | "email";

const LoginScreen: React.FC<Props> = ({ navigation }) => {
  const [mode, setMode] = useState<Mode>("phone");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Code login
  const [codeStep, setCodeStep] = useState(false);
  const [code, setCode] = useState("");
  const [sentAt, setSentAt] = useState(0);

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

  const sendLoginCode = async () => {
    if (!validNgPhone(phone)) { setMode("phone"); setError("Enter your phone number first, then tap \"Log in with a code\"."); return; }
    setBusy(true); setError(null);
    const res = await AuthService.sendPhoneCode(phone, { create: false });
    setBusy(false);
    if (!res.success) { setError(res.error || "Couldn't send the code."); return; }
    setCode(""); setSentAt(Date.now()); setCodeStep(true);
  };

  const verifyLoginCode = async (value = code) => {
    if (value.length !== 6) return;
    setBusy(true); setError(null);
    const res = await AuthService.verifyPhoneCode(phone, value);
    setBusy(false);
    if (!res.success) setError(res.error || "That code didn't work.");
  };

  const google = async () => {
    setGoogleBusy(true);
    try {
      const res = await AuthService.loginWithGoogle();
      if (!res.success && res.error !== "Google sign-in was cancelled.") Alert.alert("Google sign-in", res.error || "Couldn't connect to Google.");
    } finally {
      setGoogleBusy(false);
    }
  };

  if (codeStep) {
    return (
      <AuthScreen onBack={() => { setCodeStep(false); setError(null); }} title="Enter the code" subtitle={`We sent a 6-digit code by SMS to ${prettyPhone(phone)}.`}>
        <CodeInput value={code} onChange={(v) => { setCode(v); setError(null); }} onComplete={verifyLoginCode} error={!!error} />
        <ErrorText>{error}</ErrorText>
        <PrimaryButton title="Log in" onPress={() => verifyLoginCode()} loading={busy} disabled={code.length !== 6} />
        <View style={{ marginTop: 18 }}>
          <ResendTimer resetKey={sentAt} onResend={async () => {
            const r = await AuthService.sendPhoneCode(phone, { create: false });
            if (!r.success) setError(r.error || "Couldn't resend the code.");
          }} />
        </View>
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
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
      {mode === "phone" && <TextButton title="Log in with a code instead" onPress={sendLoginCode} />}

      <View style={{ flexDirection: "row", alignItems: "center", marginVertical: 14 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: A.line }} />
        <Text style={{ fontFamily: "DMSans_500Medium", fontSize: 12, color: A.sub, marginHorizontal: 12 }}>or</Text>
        <View style={{ flex: 1, height: 1, backgroundColor: A.line }} />
      </View>
      <TouchableOpacity onPress={google} disabled={googleBusy} activeOpacity={0.85}>
        <View style={{ height: 54, borderRadius: 27, borderWidth: 1.5, borderColor: A.line, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }}>
          {googleBusy ? <ActivityIndicator color={A.ink} /> : (
            <>
              <AntDesign name="google" size={18} color="#EA4335" />
              <Text style={{ fontFamily: "DMSans_700Bold", fontSize: 15, color: A.ink }}>Continue with Google</Text>
            </>
          )}
        </View>
      </TouchableOpacity>
    </AuthScreen>
  );
};

export default LoginScreen;

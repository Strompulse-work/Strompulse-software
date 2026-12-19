// src/components/auth/ConnectEmail.tsx — connect an email to the signed-in account: type it, then confirm
// the 6-digit code we email. Used at sign-up (optional step) and from Profile → Email.
import React, { useEffect, useState } from "react";
import { View, BackHandler } from "react-native";
import AuthService from "../../services/authService";
import { A, AuthScreen, Label, Field, CodeInput, ResendTimer, PrimaryButton, TextButton, ErrorText } from "./AuthUI";

type Props = { onDone: () => void; onBack: () => void; onSkip?: () => void; step?: number; steps?: number };

const ConnectEmail: React.FC<Props> = ({ onDone, onBack, onSkip, step, steps }) => {
  const [email, setEmail] = useState("");
  const [enterCode, setEnterCode] = useState(false);
  const [code, setCode] = useState("");
  const [sentAt, setSentAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const backToEmail = () => { setEnterCode(false); setCode(""); setError(null); };
  useEffect(() => {
    if (!enterCode) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { backToEmail(); return true; });
    return () => sub.remove();
  }, [enterCode]);

  const send = async () => {
    if (!AuthService.isEmail(email)) { setError("Enter a valid email address."); return; }
    setBusy(true); setError(null);
    const res = await AuthService.addEmail(email);
    setBusy(false);
    if (!res.success) { setError(res.error || "Couldn't send the code."); return; }
    setCode(""); setSentAt(Date.now()); setEnterCode(true);
  };

  const verify = async (value = code) => {
    if (value.length !== 6 || busy) return;
    setBusy(true); setError(null);
    const res = await AuthService.verifyAddedEmail(email, value);
    setBusy(false);
    if (!res.success) {
      setError(res.error || "That code didn't work.");
      if (!/internet/i.test(res.error || "")) setCode("");
      return;
    }
    onDone();
  };

  if (enterCode) {
    return (
      <AuthScreen step={step} steps={steps} onBack={backToEmail} title="Enter the code" subtitle={`We emailed a 6-digit code to ${email.trim()}. Check your spam folder too.`}>
        <CodeInput value={code} onChange={(v) => { setCode(v); setError(null); }} onComplete={verify} error={!!error} />
        <ErrorText>{error}</ErrorText>
        <PrimaryButton title="Confirm email" onPress={() => verify()} loading={busy} disabled={code.length !== 6} />
        <View style={{ marginTop: 18 }}>
          <ResendTimer seconds={60} resetKey={sentAt} onResend={async () => {
            setError(null);
            const r = await AuthService.addEmail(email);
            if (!r.success) setError(r.error || "Couldn't resend the code.");
            return r.success;
          }} />
        </View>
        <TextButton title="Wrong email? Change it" color={A.sub} onPress={backToEmail} />
        {onSkip && <TextButton title="Skip for now" color={A.sub} onPress={onSkip} />}
      </AuthScreen>
    );
  }

  return (
    <AuthScreen step={step} steps={steps} onBack={onBack} title="Add your email" subtitle="Optional. You can then log in or reset your password with a code we email you.">
      <Label>Email</Label>
      <Field icon="mail" value={email} onChangeText={(v) => { setEmail(v); setError(null); }} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" autoFocus onSubmitEditing={send} />
      <ErrorText>{error}</ErrorText>
      <PrimaryButton title="Send code" onPress={send} loading={busy} disabled={!email.trim()} />
      {onSkip && <TextButton title="Skip for now" color={A.sub} onPress={onSkip} />}
    </AuthScreen>
  );
};

export default ConnectEmail;

// src/components/auth/ConnectPhone.tsx — add a Nigerian phone number to the signed-in account.
// When SMS codes are on, the number is confirmed with a 6-digit code first; SOS and journey alerts
// are matched by it. Used at sign-up, from Notifications, and over the app for accounts without one.
import React, { useEffect, useState } from "react";
import { View, BackHandler } from "react-native";
import AuthService from "../../services/authService";
import { A, AuthScreen, Label, PhoneField, CodeInput, ResendTimer, PrimaryButton, TextButton, ErrorText, validNgPhone, prettyPhone } from "./AuthUI";

type Props = {
  onDone: () => void; onBack?: () => void; step?: number; steps?: number;
  startWith?: string; problem?: string | null; // a number already typed, and why it wasn't accepted
  children?: React.ReactNode; // extra links under the first step
};

const ConnectPhone: React.FC<Props> = ({ onDone, onBack, step, steps, startWith = "", problem = null, children }) => {
  const [phone, setPhone] = useState(startWith);
  const [enterCode, setEnterCode] = useState(false);
  const [code, setCode] = useState("");
  const [sentAt, setSentAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(problem);

  const backToPhone = () => { setEnterCode(false); setCode(""); setError(null); };
  useEffect(() => {
    if (!enterCode) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { backToPhone(); return true; });
    return () => sub.remove();
  }, [enterCode]);

  const save = async () => {
    if (!validNgPhone(phone)) { setError("Enter a valid Nigerian phone number, e.g. 0803 123 4567."); return; }
    setBusy(true); setError(null);
    const res = await AuthService.addPhone(phone);
    setBusy(false);
    if (!res.success) { setError(res.error || "Couldn't add that number."); return; }
    if (!res.data?.needsCode) { onDone(); return; }
    setCode(""); setSentAt(Date.now()); setEnterCode(true);
  };

  const verify = async (value = code) => {
    if (value.length !== 6 || busy) return;
    setBusy(true); setError(null);
    const res = await AuthService.verifyAddedPhone(phone, value);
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
      <AuthScreen step={step} steps={steps} onBack={backToPhone} title="Enter the code" subtitle={`We sent a 6-digit code by SMS to ${prettyPhone(phone)}.`}>
        <CodeInput value={code} onChange={(v) => { setCode(v); setError(null); }} onComplete={verify} error={!!error} />
        <ErrorText>{error}</ErrorText>
        <PrimaryButton title="Confirm number" onPress={() => verify()} loading={busy} disabled={code.length !== 6} />
        <View style={{ marginTop: 18 }}>
          <ResendTimer seconds={60} resetKey={sentAt} onResend={async () => {
            setError(null);
            const r = await AuthService.addPhone(phone);
            if (!r.success) setError(r.error || "Couldn't resend the code.");
            return r.success;
          }} />
        </View>
        <TextButton title="Wrong number? Change it" color={A.sub} onPress={backToPhone} />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen step={step} steps={steps} onBack={onBack} title="Add your phone number" subtitle="You need a Nigerian number to send SOS alerts and share journeys. It's also how your contacts' alerts reach you.">
      <Label>Phone number</Label>
      <PhoneField value={phone} onChangeText={(v) => { setPhone(v); setError(null); }} autoFocus onSubmitEditing={save} />
      <ErrorText>{error}</ErrorText>
      <PrimaryButton title="Continue" onPress={save} loading={busy} disabled={!phone.trim()} />
      {children}
    </AuthScreen>
  );
};

export default ConnectPhone;

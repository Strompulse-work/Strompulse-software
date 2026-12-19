// Add my phone number. Opened from Notifications, and shown over the whole app (required) to anyone in
// Nigeria signed in without a number, because SOS and journey alerts are matched by phone number.
import React, { useState } from "react";
import { Linking } from "react-native";
import ConnectPhone from "../components/auth/ConnectPhone";
import { A, TextButton } from "../components/auth/AuthUI";
import AuthService from "../services/authService";

const LinkPhoneScreen = ({ navigation, required, onDone }: { navigation?: any; required?: boolean; onDone?: () => void }) => {
  const [saving, setSaving] = useState(false);
  const abroad = async () => {
    if (saving) return;
    setSaving(true);
    await AuthService.setCountry("OTHER"); // remembered on the account, so we don't ask again
    setSaving(false);
    onDone?.();
  };
  return (
    <ConnectPhone onDone={() => (onDone ? onDone() : navigation?.goBack())} onBack={required ? undefined : () => navigation?.goBack()}>
      {required && (
        <>
          <TextButton title={saving ? "One moment…" : "I don't live in Nigeria"} onPress={abroad} />
          <TextButton title="Emergency? Call 112" color={A.danger} onPress={() => { Linking.openURL("tel:112").catch(() => {}); }} />
          <TextButton title="Sign out" color={A.sub} onPress={() => { AuthService.logout(); }} />
        </>
      )}
    </ConnectPhone>
  );
};

export default LinkPhoneScreen;

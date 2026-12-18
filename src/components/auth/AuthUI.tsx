// src/components/auth/AuthUI.tsx — shared pieces for the sign-up, log-in and reset-password screens.
import React, { useEffect, useRef, useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, SafeAreaView, KeyboardAvoidingView, ScrollView, Platform,
  ActivityIndicator, StatusBar, Image,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";

export const A = {
  green: "#10BE7E",
  greenDark: "#1F4B29",
  greenSoft: "#E3F7EE",
  ink: "#0F172A",
  sub: "#64748B",
  page: "#FFFFFF",
  input: "#F5F7F6",
  line: "#E5E9E7",
  danger: "#EF4444",
};

/** Page frame: back button, step dots, big title + subtitle, scrolling content */
export const AuthScreen = ({
  title, subtitle, onBack, step, steps, children, footer,
}: {
  title: string; subtitle?: string; onBack?: () => void; step?: number; steps?: number;
  children: React.ReactNode; footer?: React.ReactNode;
}) => (
  <View style={{ flex: 1, backgroundColor: A.page }}>
    <StatusBar barStyle="dark-content" backgroundColor={A.page} />
    <SafeAreaView style={{ flex: 1 }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={s.topRow}>
          {onBack ? (
            <TouchableOpacity onPress={onBack} style={s.back} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Feather name="arrow-left" size={22} color={A.ink} />
            </TouchableOpacity>
          ) : <View style={{ width: 42 }} />}
          {!!steps && (
            <View style={{ flexDirection: "row", gap: 6 }}>
              {Array.from({ length: steps }).map((_, i) => (
                <View key={i} style={{ width: i === (step ?? 0) ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i <= (step ?? 0) ? A.green : A.line }} />
              ))}
            </View>
          )}
          <View style={{ width: 42 }} />
        </View>
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
          <Image source={require("../../../assets/images/strompulselogo.png")} style={{ width: 52, height: 52, borderRadius: 14, marginTop: 8 }} />
          <Text style={s.title}>{title}</Text>
          {!!subtitle && <Text style={s.subtitle}>{subtitle}</Text>}
          <View style={{ marginTop: 26 }}>{children}</View>
          <View style={{ flex: 1 }} />
          {footer}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </View>
);

export const Label = ({ children }: { children: React.ReactNode }) => <Text style={s.label}>{children}</Text>;

export const Field = (props: React.ComponentProps<typeof TextInput> & { icon?: any; secure?: boolean }) => {
  const [hidden, setHidden] = useState(!!props.secure);
  const [focused, setFocused] = useState(false);
  return (
    <View style={[s.field, focused && { borderColor: A.green, backgroundColor: "#FFF" }]}>
      {!!props.icon && <Feather name={props.icon} size={18} color={focused ? A.green : A.sub} style={{ marginRight: 10 }} />}
      <TextInput
        placeholderTextColor="#9AA5A0"
        {...props}
        secureTextEntry={props.secure ? hidden : props.secureTextEntry}
        onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
        style={[s.fieldInput, props.style]}
      />
      {props.secure && (
        <TouchableOpacity onPress={() => setHidden((h) => !h)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Feather name={hidden ? "eye-off" : "eye"} size={18} color={A.sub} />
        </TouchableOpacity>
      )}
    </View>
  );
};

/** Nigerian phone number with a fixed +234 prefix */
export const PhoneField = ({ value, onChangeText, autoFocus, onSubmitEditing }: { value: string; onChangeText: (v: string) => void; autoFocus?: boolean; onSubmitEditing?: () => void }) => {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[s.field, focused && { borderColor: A.green, backgroundColor: "#FFF" }]}>
      <Text style={{ fontSize: 18, marginRight: 6 }}>🇳🇬</Text>
      <Text style={{ fontFamily: "DMSans_700Bold", fontSize: 16, color: A.ink }}>+234</Text>
      <View style={{ width: 1, height: 22, backgroundColor: A.line, marginHorizontal: 12 }} />
      <TextInput
        value={value}
        onChangeText={(t) => onChangeText(t.replace(/[^\d ]/g, "").slice(0, 14))}
        placeholder="803 123 4567"
        placeholderTextColor="#9AA5A0"
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel"
        autoFocus={autoFocus}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSubmitEditing={onSubmitEditing}
        style={s.fieldInput}
      />
    </View>
  );
};

/** "0803 123 4567" or "803 123 4567" → is it a valid Nigerian mobile number? */
export const validNgPhone = (v: string) => {
  const d = v.replace(/\D/g, "");
  return (d.length === 11 && d.startsWith("0")) || (d.length === 10 && !d.startsWith("0")) || (d.length === 13 && d.startsWith("234"));
};
export const prettyPhone = (v: string) => {
  let d = v.replace(/\D/g, "");
  if (d.startsWith("234")) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  return `+234 ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`.trim();
};

/** Six boxes for the SMS / email code; fills itself from the SMS on supported phones */
export const CodeInput = ({ value, onChange, onComplete, error }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; error?: boolean }) => {
  const ref = useRef<TextInput>(null);
  useEffect(() => { const t = setTimeout(() => ref.current?.focus(), 300); return () => clearTimeout(t); }, []);
  return (
    <TouchableOpacity activeOpacity={1} onPress={() => ref.current?.focus()}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        {Array.from({ length: 6 }).map((_, i) => {
          const active = i === Math.min(value.length, 5);
          return (
            <View key={i} style={[s.codeBox, active && { borderColor: A.green, backgroundColor: "#FFF" }, error && { borderColor: A.danger }]}>
              <Text style={s.codeText}>{value[i] || ""}</Text>
            </View>
          );
        })}
      </View>
      <TextInput
        ref={ref}
        value={value}
        onChangeText={(t) => {
          const v = t.replace(/\D/g, "").slice(0, 6);
          onChange(v);
          if (v.length === 6) onComplete?.(v);
        }}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete={Platform.OS === "android" ? ("sms-otp" as any) : "one-time-code"}
        maxLength={6}
        style={{ position: "absolute", opacity: 0, width: 1, height: 1 }}
      />
    </TouchableOpacity>
  );
};

/** "Resend code in 0:30" → "Resend code" */
export const ResendTimer = ({ onResend, seconds = 30, resetKey }: { onResend: () => Promise<void> | void; seconds?: number; resetKey?: any }) => {
  const [left, setLeft] = useState(seconds);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setLeft(seconds); }, [resetKey]);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((x) => x - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  if (left > 0) return <Text style={s.muted}>Resend code in 0:{String(left).padStart(2, "0")}</Text>;
  return (
    <TouchableOpacity disabled={busy} onPress={async () => { setBusy(true); try { await onResend(); setLeft(seconds); } finally { setBusy(false); } }}>
      <Text style={[s.link, { textAlign: "center" }]}>{busy ? "Sending…" : "Resend code"}</Text>
    </TouchableOpacity>
  );
};

export const PrimaryButton = ({ title, onPress, disabled, loading }: { title: string; onPress: () => void; disabled?: boolean; loading?: boolean }) => (
  <TouchableOpacity onPress={onPress} disabled={disabled || loading} activeOpacity={0.85} style={{ marginTop: 18 }}>
    <View style={[s.primary, (disabled || loading) && { opacity: 0.45 }]}>
      <LinearGradient colors={["#14C98A", "#0E9F6A"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {loading ? <ActivityIndicator color="#FFF" /> : <Text style={s.primaryText}>{title}</Text>}
    </View>
  </TouchableOpacity>
);

export const TextButton = ({ title, onPress, color = A.green, center = true }: { title: string; onPress: () => void; color?: string; center?: boolean }) => (
  <TouchableOpacity onPress={onPress} style={{ paddingVertical: 10, alignSelf: center ? "center" : "flex-start" }} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
    <Text style={[s.link, { color }]}>{title}</Text>
  </TouchableOpacity>
);

export const ErrorText = ({ children }: { children?: string | null }) =>
  children ? <Text style={{ fontFamily: "DMSans_500Medium", fontSize: 13, color: A.danger, marginTop: 10 }}>{children}</Text> : null;

export const s = StyleSheet.create({
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: Platform.OS === "android" ? 18 : 6, height: 56 },
  back: { width: 42, height: 42, borderRadius: 21, backgroundColor: A.input, justifyContent: "center", alignItems: "center" },
  title: { fontFamily: "DMSans_800ExtraBold", fontSize: 28, color: A.ink, letterSpacing: -0.6, marginTop: 18 },
  subtitle: { fontFamily: "DMSans_400Regular", fontSize: 15, color: A.sub, lineHeight: 22, marginTop: 8 },
  label: { fontFamily: "DMSans_700Bold", fontSize: 13, color: A.ink, marginBottom: 8, marginTop: 14 },
  field: { flexDirection: "row", alignItems: "center", backgroundColor: A.input, borderWidth: 1.5, borderColor: A.input, borderRadius: 16, paddingHorizontal: 14, height: 56 },
  fieldInput: { flex: 1, fontFamily: "DMSans_500Medium", fontSize: 16, color: A.ink, paddingVertical: 0 },
  codeBox: { width: 48, height: 58, borderRadius: 14, backgroundColor: A.input, borderWidth: 1.5, borderColor: A.input, justifyContent: "center", alignItems: "center" },
  codeText: { fontFamily: "DMSans_800ExtraBold", fontSize: 24, color: A.ink },
  primary: { height: 56, borderRadius: 28, justifyContent: "center", alignItems: "center", overflow: "hidden" },
  primaryText: { fontFamily: "DMSans_700Bold", fontSize: 16, color: "#FFF" },
  link: { fontFamily: "DMSans_700Bold", fontSize: 14, color: A.green },
  muted: { fontFamily: "DMSans_500Medium", fontSize: 13.5, color: A.sub, textAlign: "center" },
});

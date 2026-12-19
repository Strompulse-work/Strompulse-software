// src/utils/smsCodes.ts — are SMS codes on? Read from Supabase (table app_settings, key sms_codes) when
// the app opens, so they can be switched on or off without a new build. Off until we know otherwise.
import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import supabase from "../config/supabase";

const KEY = "strompulse_sms_codes";
let on = false;
let fresh = false; // the server has answered (don't let the saved copy overwrite it)
const listeners = new Set<(v: boolean) => void>();

const set = (v: boolean) => {
  if (on === v) return;
  on = v;
  listeners.forEach((l) => l(v));
};

export async function loadSmsCodes() {
  AsyncStorage.getItem(KEY).then((v) => { if (!fresh && v) set(v === "on"); }).catch(() => {});
  try {
    const { data, error } = await supabase.from("app_settings").select("value").eq("key", "sms_codes").maybeSingle();
    if (error || !data) return;
    fresh = true;
    set(data.value === "on");
    AsyncStorage.setItem(KEY, data.value).catch(() => {});
  } catch {}
}

export function useSmsCodes() {
  const [v, setV] = useState(on);
  useEffect(() => {
    listeners.add(setV);
    setV(on);
    return () => { listeners.delete(setV); };
  }, []);
  return v;
}

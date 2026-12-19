// src/utils/sosSms.ts — texts the SOS from our server (supabase/functions/sos-sms), so nobody has to press
// Send in their SMS app. Needs internet. The server writes the text and sends it through Termii.
import { supabase } from "../config/supabase";
import { ensureSupabaseSession } from "./sessionGuard";

const WAIT_MS = 10000; // then carry on with the other ways to alert people

/** Returns the numbers that were texted (234…). Empty = none, so use another way. */
export async function sendSosSms(phones: string[], coords: { lat: number; lng: number } | null): Promise<string[]> {
  const send = async (): Promise<string[]> => {
    if (!(await ensureSupabaseSession())) return [];
    const { data, error } = await supabase.functions.invoke("sos-sms", { body: { phones, ...(coords || {}) } });
    return !error && Array.isArray(data?.sent) ? data.sent : [];
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([send(), new Promise<string[]>((r) => { timer = setTimeout(() => r([]), WAIT_MS); })]);
  } catch {
    return [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// src/utils/onboarding.ts — keeps the sign-up / reset-password screens on screen after the SMS code
// is confirmed. Confirming the code signs the user in straight away, which would normally jump to the
// main app; while onboarding is "pending" the app waits until the last step (password, email, theme)
// is finished or skipped.
import { useEffect, useState } from "react";

let pending = false;
const listeners = new Set<(v: boolean) => void>();

export const isOnboardingPending = () => pending;

export function setOnboardingPending(v: boolean) {
  if (pending === v) return;
  pending = v;
  listeners.forEach((l) => l(v));
}

export function useOnboardingPending() {
  const [v, setV] = useState(pending);
  useEffect(() => {
    listeners.add(setV);
    setV(pending);
    return () => { listeners.delete(setV); };
  }, []);
  return v;
}

// src/utils/emergencyAlert.ts — passes an emergency push notification to the red banner (EmergencyBanner)
import type { NewsItem } from "./news";

export type EmergencyAlert = {
  newsId: string;
  title: string;
  kind?: string | null;
  place?: string | null;
  at?: string | null;
  news?: NewsItem;
  /** They tapped the notification, so the banner shows wherever they are */
  tapped?: boolean;
};

type Listener = (a: EmergencyAlert) => void;
let listener: Listener | null = null;
let waiting: EmergencyAlert | null = null; // the app was opened by the tap and the banner isn't on screen yet

export const showEmergencyAlert = (a: EmergencyAlert) => {
  if (listener) listener(a);
  else if (a.tapped) waiting = a;
};

export const onEmergencyAlert = (fn: Listener) => {
  listener = fn;
  if (waiting) { const a = waiting; waiting = null; fn(a); }
  return () => { if (listener === fn) listener = null; };
};

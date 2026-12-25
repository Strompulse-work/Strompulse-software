// supabase/functions/power-watcher/index.ts
//
// Records the EXACT time each Strompulse device lost power.
//
// Why: the hardware only writes a history entry when power COMES BACK (the key = restore time).
// When power goes off the device dies, so nothing records the outage. The only clue is
// PowerMonitor/<id>/realtime/timestamp (the last heartbeat) — and the device overwrites it
// as soon as it boots again. This function runs every minute, catches that last heartbeat
// before it is lost, and saves it as `last_seen` inside the session that just ended:
//
//   PowerMonitor/STROM002/history/23112026083039/last_seen = "23112026101530"
//
// The app already reads `last_seen` for the hourly/daily graphs and the outage notifications.
// Accuracy = the device heartbeat interval (≈30 s).
//
// It also sends a PUSH NOTIFICATION to everyone whose home address (pinned on the Electricity tab)
// is covered by that device — see supabase/home_power_alerts.sql:
//   • "Power outage at home"  — when the device stops sending heartbeats
//   • "Power is back at home" — when the device starts a new power session

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

// The new secret key (Settings → API Keys); falls back to the old service_role key until that's turned off
const serverKey = (): string => {
  try {
    const key = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
    if (key) return key;
  } catch { /* use the old key */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
};

const DB_URL = (Deno.env.get("FIREBASE_DB_URL") ?? "https://hardwarecode-default-rtdb.firebaseio.com").replace(/\/$/, "");
// Settings come from Edge Function secrets if you can set them, otherwise from the private
// table public.watcher_config (see power_watcher.sql) — only the service role can read it.
let DB_SECRET = Deno.env.get("FIREBASE_DB_SECRET") ?? "";     // Firebase → Project settings → Service accounts → Database secrets
let WATCHER_SECRET = Deno.env.get("WATCHER_SECRET") ?? "";    // shared secret sent by the cron job
const ROOT = "PowerMonitor";

// A device is "down" when its heartbeat is older than this (app uses 65 s; a bit more slack here)
const STALE_MS = 65 * 1000;
const WAT_OFFSET_MS = 60 * 60 * 1000; // device clocks are WAT (UTC+1)

const sb = createClient(Deno.env.get("SUPABASE_URL")!, serverKey(), {
  auth: { persistSession: false },
});

let configLoaded = false;
const loadConfig = async () => {
  if (configLoaded && DB_SECRET && WATCHER_SECRET) return;
  const { data, error } = await sb.from("watcher_config").select("key, value");
  if (!error && data) {
    for (const row of data as { key: string; value: string }[]) {
      if (row.key === "FIREBASE_DB_SECRET" && !DB_SECRET) DB_SECRET = row.value.trim();
      if (row.key === "WATCHER_SECRET" && !WATCHER_SECRET) WATCHER_SECRET = row.value.trim();
    }
  }
  configLoaded = true;
};

// ---------- Firebase REST helpers ----------
const fbUrl = (path: string, query = "") => {
  const parts = [query, DB_SECRET ? `auth=${encodeURIComponent(DB_SECRET)}` : ""].filter(Boolean);
  return `${DB_URL}/${path}.json${parts.length ? `?${parts.join("&")}` : ""}`;
};
const fbGet = async (path: string, query = "") => {
  const res = await fetch(fbUrl(path, query));
  if (!res.ok) throw new Error(`GET ${path} → ${res.status} ${await res.text()}`);
  return await res.json();
};
const fbPatch = async (path: string, body: Record<string, unknown>) => {
  const res = await fetch(fbUrl(path), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`PATCH ${path} → ${res.status} ${await res.text()}`);
};

// ---------- timestamps: "DDMMYYYYHHMMSS" in WAT ----------
const parseTs = (v: unknown): number | null => {
  if (v === null || v === undefined) return null;
  const s = String(v);
  if (!/^\d{14}$/.test(s)) return null;
  const ms = Date.UTC(+s.slice(4, 8), +s.slice(2, 4) - 1, +s.slice(0, 2), +s.slice(8, 10), +s.slice(10, 12), +s.slice(12, 14)) - WAT_OFFSET_MS;
  return Number.isNaN(ms) ? null : ms;
};
const dayPrefix = (ms: number) => {
  const d = new Date(ms + WAT_OFFSET_MS); // shift so UTC getters give WAT values
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}${p(d.getUTCMonth() + 1)}${d.getUTCFullYear()}`;
};

// History keys are DDMMYYYY… so they do NOT sort by time as text.
// Fetch only today's and yesterday's sessions (cheap), fall back to the key list if none.
const recentHistory = async (id: string, now: number, knownKey?: string | null) => {
  const out: Record<string, any> = {};
  for (const ms of [now, now - 24 * 60 * 60 * 1000]) {
    const prefix = dayPrefix(ms);
    // Firebase sorts these all-digit keys as NUMBERS, so one day is the range DDMMYYYY000000…DDMMYYYY999999.
    // (The old "DDMMYYYY"…"DDMMYYYY\uf8ff" range matched EVERY session, so each run downloaded all history.)
    const q = `orderBy=${encodeURIComponent('"$key"')}&startAt=${encodeURIComponent(`"${prefix}000000"`)}&endAt=${encodeURIComponent(`"${prefix}999999"`)}`;
    const part = await fbGet(`${ROOT}/${id}/history`, q);
    if (part && typeof part === "object") Object.assign(out, part);
    if (Object.keys(out).length > 0) break; // today's sessions are enough
  }
  if (Object.keys(out).length === 0) {
    // Device has been off (or quiet) for 2+ days: find the latest key from the shallow key list
    const keys = Object.keys((await fbGet(`${ROOT}/${id}/history`, "shallow=true")) ?? {});
    const latest = keys.filter((k) => parseTs(k) !== null).sort((a, b) => parseTs(a)! - parseTs(b)!).pop() ?? knownKey;
    if (latest) out[latest] = await fbGet(`${ROOT}/${id}/history/${latest}`);
  }
  return out;
};

type State = { device_id: string; session_key: string | null; last_heartbeat: string | null };

// ---------- push alerts for people whose home is on this device ----------
const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const PUSH_MAX_AGE_MS = 3 * 60 * 60 * 1000; // don't announce events older than this (e.g. after the watcher was down)

const watClock = (ms: number) => {
  const d = new Date(ms + WAT_OFFSET_MS);
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

const pushHomeUsers = async (deviceId: string, kind: "power_outage" | "power_restored", atMs: number) => {
  if (Date.now() - atMs > PUSH_MAX_AGE_MS) return "too old to announce";
  const { data: subs, error } = await sb.from("home_power_subscriptions").select("user_id, area_name").eq("device_id", deviceId);
  if (error) return `subscriptions: ${error.message}`;
  if (!subs?.length) return "no homes on this device";
  const area = (subs.find((x: any) => x.area_name)?.area_name as string) || deviceId;
  const userIds = subs.map((x: any) => x.user_id);

  const tokens = new Set<string>();
  for (let i = 0; i < userIds.length; i += 500) {
    const { data } = await sb.from("user_tokens").select("push_token").in("user_id", userIds.slice(i, i + 500));
    (data || []).forEach((t: any) => {
      const tok = String(t.push_token || "");
      if (tok.startsWith("ExponentPushToken") || tok.startsWith("ExpoPushToken")) tokens.add(tok);
    });
  }
  if (!tokens.size) return "no push tokens";

  const off = kind === "power_outage";
  const messages = [...tokens].map((to) => ({
    to,
    sound: "default",
    priority: "high",
    channelId: "default",
    title: off ? "⚡ Power outage at home" : "💡 Power is back at home",
    body: off ? `Power went off in ${area} at ${watClock(atMs)}.` : `Power was restored in ${area} at ${watClock(atMs)}.`,
    data: { type: kind, deviceId, areaName: area, createdAt: new Date(atMs).toISOString() },
  }));

  let sent = 0;
  const dead: string[] = [];
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const res = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(chunk),
    });
    const out = await res.json().catch(() => ({}));
    (out?.data || []).forEach((r: any, idx: number) => {
      if (r?.status === "ok") sent += 1;
      else if (r?.details?.error === "DeviceNotRegistered") dead.push(chunk[idx].to);
    });
  }
  if (dead.length) await sb.from("user_tokens").delete().in("push_token", dead);
  return `pushed ${kind} to ${sent}`;
};

const processDevice = async (id: string, prev: State | undefined, now: number) => {
  const actions: string[] = [];
  const rt = await fbGet(`${ROOT}/${id}/realtime`);
  const hbStr: string | null = rt?.timestamp ? String(rt.timestamp) : null;
  const hb = parseTs(hbStr);
  const statusOn = ["1", "true", "on"].includes(String(rt?.status ?? "").trim().toLowerCase());
  const alive = statusOn && hb !== null && now - hb <= STALE_MS;

  // Saves Firebase downloads: a device that has been silent for 2+ days and was already handled
  // on an earlier run needs nothing but this tiny realtime read. It gets the full check again
  // as soon as its heartbeat comes back.
  if (!alive && prev?.session_key && (hb === null || now - hb > 2 * 24 * 60 * 60 * 1000)) {
    return { id, alive, latestKey: prev.session_key, heartbeat: hbStr, actions: ["idle: skipped"] };
  }

  const history = await recentHistory(id, now, prev?.session_key);
  const keys = Object.keys(history).filter((k) => parseTs(k) !== null).sort((a, b) => parseTs(a)! - parseTs(b)!);
  const latestKey = keys[keys.length - 1] ?? null;
  const latestStart = latestKey ? parseTs(latestKey)! : null;

  // (a) Power went off AND came back between two runs (a short blip):
  //     the device already started a new session, so close the previous one with the
  //     last heartbeat we saw for it on the previous run.
  if (prev?.session_key && latestKey && prev.session_key !== latestKey) {
    const prevEntry = history[prev.session_key] ?? (await fbGet(`${ROOT}/${id}/history/${prev.session_key}`));
    const prevStart = parseTs(prev.session_key);
    const prevHb = parseTs(prev.last_heartbeat);
    if (prevEntry && typeof prevEntry === "object" && !prevEntry.last_seen && prevStart !== null && prevHb !== null && prevHb > prevStart) {
      await fbPatch(`${ROOT}/${id}/history/${prev.session_key}`, { last_seen: prev.last_heartbeat, last_seen_by: "watcher" });
      actions.push(`closed ${prev.session_key} at ${prev.last_heartbeat}`);
    }
  }

  // Power came back: a new session appeared since the last run
  if (prev?.session_key && latestKey && prev.session_key !== latestKey && latestStart !== null &&
      (parseTs(prev.session_key) ?? 0) < latestStart) {
    actions.push(await pushHomeUsers(id, "power_restored", latestStart).catch((e) => `push failed: ${e}`));
  }

  const latest = latestKey ? history[latestKey] : null;
  const latestIsObject = latest && typeof latest === "object";

  // (b) Outage in progress: save the last heartbeat as the end of the current session
  if (!alive && latestIsObject && !latest.last_seen && hb !== null && latestStart !== null && hb > latestStart) {
    await fbPatch(`${ROOT}/${id}/history/${latestKey}`, { last_seen: hbStr, last_seen_by: "watcher" });
    actions.push(`outage: ${latestKey} ended at ${hbStr}`);
    actions.push(await pushHomeUsers(id, "power_outage", hb!).catch((e) => `push failed: ${e}`));
  }

  // (c) Heartbeats resumed in the SAME session (internet dropped, power didn't): undo our mark
  if (alive && latestIsObject && latest.last_seen && latest.last_seen_by === "watcher") {
    await fbPatch(`${ROOT}/${id}/history/${latestKey}`, { last_seen: null, last_seen_by: null });
    actions.push(`cleared false outage on ${latestKey}`);
  }

  if (latestKey && !latestIsObject && latest !== null && latest !== undefined) {
    actions.push(`skipped: history/${latestKey} is not an object`);
  }

  // (d) Remember the latest heartbeat that belongs to the current session
  const heartbeatForSession = hb !== null && latestStart !== null && hb >= latestStart ? hbStr : prev?.session_key === latestKey ? prev?.last_heartbeat ?? null : null;
  await sb.from("power_watch_state").upsert({
    device_id: id,
    session_key: latestKey,
    last_heartbeat: heartbeatForSession,
    updated_at: new Date(now).toISOString(),
  });

  return { id, alive, latestKey, heartbeat: hbStr, actions };
};

Deno.serve(async (req) => {
  await loadConfig();
  if (!WATCHER_SECRET) {
    return new Response(JSON.stringify({ ok: false, error: "WATCHER_SECRET is not set (add it to watcher_config)" }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
  if (WATCHER_SECRET && req.headers.get("x-watcher-secret") !== WATCHER_SECRET) {
    return new Response("unauthorized", { status: 401 });
  }
  const now = Date.now();
  try {
    const ids = Object.keys((await fbGet(ROOT, "shallow=true")) ?? {});
    const { data: rows } = await sb.from("power_watch_state").select("device_id, session_key, last_heartbeat");
    const state = new Map<string, State>((rows ?? []).map((r: State) => [r.device_id, r]));

    const results = await Promise.all(
      ids.map((id) => processDevice(id, state.get(id), now).catch((e) => ({ id, error: String(e) }))),
    );
    return new Response(JSON.stringify({ ok: true, at: new Date(now).toISOString(), results }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
});
// supabase/functions/sos-sms/index.ts
// Texts an SOS to the user's contacts through Termii, behind the scenes. Called by the app (src/utils/sosSms.ts).
// The text is written HERE, never taken from the app, so this can't be used to send anything else.
//
// Uses the same secrets as send-sms: TERMII_API_KEY, TERMII_SENDER_ID, optional TERMII_BASE_URL / TERMII_CHANNEL.
// Needs supabase/sos_sms.sql. Deploy with JWT verification OFF: it checks the signed-in user itself.
import { createClient } from "npm:@supabase/supabase-js@2";

const MONTHLY_LIMIT = 5; // SOS sends per person per month (same as SMS_SOS_MONTHLY_LIMIT in the app)
const MAX_PEOPLE = 10; // per SOS; the app lists emergency contacts first

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// The new secret key (Settings → API Keys); falls back to the old service_role key until that's turned off
const serverKey = (): string => {
  try {
    const key = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
    if (key) return key;
  } catch { /* use the old key */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
};

/** 0803…, 803…, +234803…, 2340803… → 234803…; "" when it isn't a Nigerian mobile number */
const ngMobile = (phone: unknown): string => {
  const d = String(phone ?? "").replace(/\D/g, "").replace(/^(00)?234/, "").replace(/^0/, "");
  return /^[789]\d{9}$/.test(d) ? "234" + d : "";
};

// Plain letters only: keeps the text to one SMS page, and links out of the name
const cleanName = (name: unknown): string =>
  String(name ?? "").normalize("NFD").replace(/[^A-Za-z0-9 '\-]/g, "").replace(/\s+/g, " ").trim().slice(0, 30) || "A Strompulse user";

const coord = (v: unknown, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max ? v : null;

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, serverKey(), { auth: { persistSession: false } });

    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: auth } = token ? await db.auth.getUser(token) : { data: null };
    const user = auth?.user;
    if (!user) return json({ error: "unauthorized" }, 401);

    const apiKey = (Deno.env.get("TERMII_API_KEY") ?? "").trim();
    const from = (Deno.env.get("TERMII_SENDER_ID") ?? "").trim();
    if (!apiKey || !from) return json({ sent: [], reason: "not_ready" }); // Termii hasn't approved us yet
    const base = (Deno.env.get("TERMII_BASE_URL") || "https://v4.api.termii.com").trim().replace(/\/+$/, "");
    const channel = (Deno.env.get("TERMII_CHANNEL") || "dnd").trim();

    const body = await req.json().catch(() => ({}));
    const mine = ngMobile(user.phone);
    const phones = [...new Set((Array.isArray(body?.phones) ? body.phones : []).map(ngMobile))]
      .filter((p) => p && p !== mine)
      .slice(0, MAX_PEOPLE) as string[];
    if (phones.length === 0) return json({ sent: [], reason: "no_numbers" });

    const { data: claim, error } = await db.rpc("claim_sos_sms", { p_user: user.id, p_limit: MONTHLY_LIMIT });
    if (error) throw error;
    if (!claim) return json({ sent: [], reason: "limit" });

    const lat = coord(body?.lat, 90);
    const lng = coord(body?.lng, 180);
    const who = `${cleanName(user.user_metadata?.full_name)}${mine ? ` (0${mine.slice(3)})` : ""}`;
    const where = lat !== null && lng !== null ? ` Location: https://maps.google.com/?q=${lat.toFixed(5)},${lng.toFixed(5)}` : "";
    const sms = `SOS from ${who}: I need urgent help. Please call me now.${where}`;

    // One request each, so we know exactly who was texted
    const results = await Promise.all(phones.map(async (to) => {
      try {
        const res = await fetch(`${base}/api/sms/send`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({ api_key: apiKey, to, from, sms, type: "plain", channel }),
        });
        const out = await res.json().catch(() => ({}));
        if (res.ok && String(out?.code ?? "").toLowerCase() === "ok") return to;
        console.error(`[sos-sms] Termii refused (${res.status}) for …${to.slice(-4)}: ${String(out?.message ?? "no message").slice(0, 200)}`);
      } catch (e) {
        console.error(`[sos-sms] …${to.slice(-4)}`, (e as Error)?.name);
      }
      return "";
    }));
    const sent = results.filter(Boolean);

    // Nothing went out → it doesn't count towards the month
    const log = db.from("sos_sms_log");
    const { error: logError } = sent.length
      ? await log.update({ texts: sent.length }).eq("id", claim)
      : await log.delete().eq("id", claim);
    if (logError) console.error("[sos-sms] log", logError.message);

    console.log(`[sos-sms] ${sent.length} of ${phones.length} sent`);
    return json({ sent, reason: sent.length ? null : "failed" });
  } catch (e) {
    console.error("[sos-sms]", (e as Error)?.message);
    return json({ error: "failed" }, 500);
  }
});

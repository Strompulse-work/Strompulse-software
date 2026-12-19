// supabase/functions/send-sms/index.ts
// Sends Strompulse's SMS codes through Termii. Supabase makes and checks the code; this only delivers it.
// Called by Supabase Auth (Authentication → Hooks → Send SMS), which signs every request.
//
// Edge Function secrets (Supabase → Edge Functions → Secrets):
//   SEND_SMS_HOOK_SECRET  from the Send SMS hook page (v1,whsec_…)
//   TERMII_API_KEY        Termii → Settings → API token
//   TERMII_SENDER_ID      the approved sender ID, e.g. Strompulse
//   TERMII_BASE_URL       optional: the base URL on your Termii dashboard
//   TERMII_CHANNEL        optional: "dnd" (default; reaches every number, needs Termii to switch it on)
//
// Deploy with JWT verification OFF: it checks the hook's signature instead.
import { Webhook } from "npm:standardwebhooks@1.0.0";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fail = (message: string) => json({ error: { http_code: 500, message } }, 500);

const UNAVAILABLE = "We couldn't send the SMS code. Try again shortly, or use your email instead.";

Deno.serve(async (req: Request) => {
  const secret = (Deno.env.get("SEND_SMS_HOOK_SECRET") ?? "").replace("v1,whsec_", "").trim();
  if (!secret) { console.error("[send-sms] SEND_SMS_HOOK_SECRET is not set"); return fail(UNAVAILABLE); }

  let event: any;
  try {
    event = new Webhook(secret).verify(await req.text(), Object.fromEntries(req.headers));
  } catch {
    return json({ error: { http_code: 401, message: "unauthorized" } }, 401);
  }

  const code = String(event?.sms?.otp ?? "");
  // new_phone: a number being added to an account that has none yet
  const to = String(event?.sms?.phone || event?.user?.phone || event?.user?.new_phone || "").replace(/\D/g, "");
  if (!code || !to) { console.error("[send-sms] no code or number in the request"); return fail(UNAVAILABLE); }
  // Nigerian mobiles only: keeps foreign "SMS pumping" from emptying the Termii wallet
  if (!/^234[789]\d{9}$/.test(to)) return fail("SMS codes only go to Nigerian numbers. Please use your email instead.");

  const apiKey = (Deno.env.get("TERMII_API_KEY") ?? "").trim();
  const from = (Deno.env.get("TERMII_SENDER_ID") ?? "").trim();
  if (!apiKey || !from) { console.error("[send-sms] TERMII_API_KEY or TERMII_SENDER_ID is not set"); return fail(UNAVAILABLE); }
  const base = (Deno.env.get("TERMII_BASE_URL") || "https://v4.api.termii.com").trim().replace(/\/+$/, "");

  try {
    const res = await fetch(`${base}/api/sms/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(4300), // Supabase gives up after 5 seconds
      body: JSON.stringify({
        api_key: apiKey,
        to,
        from,
        sms: `Your Strompulse verification code is ${code}. This code expires in 10 minutes.`,
        type: "plain",
        channel: (Deno.env.get("TERMII_CHANNEL") || "dnd").trim(),
      }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok || String(out?.code ?? "").toLowerCase() !== "ok") {
      // Never log the code or the full number
      console.error(`[send-sms] Termii refused (${res.status}) for …${to.slice(-4)}: ${String(out?.message ?? "no message").slice(0, 200)}`);
      return fail(UNAVAILABLE);
    }
    console.log(`[send-sms] sent to …${to.slice(-4)}`);
    return json({});
  } catch (e) {
    console.error("[send-sms]", (e as Error)?.name, (e as Error)?.message);
    return fail(UNAVAILABLE);
  }
});

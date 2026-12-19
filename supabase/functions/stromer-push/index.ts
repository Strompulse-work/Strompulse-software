// supabase/functions/stromer-push/index.ts
// Push notifications for the Stromers tab (communities).
// Called by Database Webhooks (see supabase/stromer_push_webhooks.sql) on INSERT into:
//   • strom_posts       → every member of that community (who has post notifications on), except the author
//                         "New post in Bodija" / "⚠️ ALERT · Bodija" for posts tagged Alert
//   • strom_comments    → the post's author ("Ada commented on your post") and, for a reply,
//                         the author of the comment being replied to ("Ada replied to you")
//   • strom_post_likes  → the post's author ("Ada liked your post")
// Blocked people never notify each other, and nobody is notified about their own action.
//
// Deploy:  npx supabase functions deploy stromer-push --no-verify-jwt
// Secret:  npx supabase secrets set STROMER_PUSH_SECRET=<long random string>
//          (the same string goes in the webhook's x-webhook-secret header)
import { createClient } from "npm:@supabase/supabase-js@2";

// The new secret key (Settings → API Keys); falls back to the old service_role key until that's turned off
const serverKey = (): string => {
  try {
    const key = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
    if (key) return key;
  } catch { /* use the old key */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
};

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const CHUNK = 100; // Expo accepts up to 100 messages per request

type Msg = { userIds: string[]; title: string; body: string; data: Record<string, unknown>; urgent?: boolean };

const clip = (s: unknown, n: number) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  // Only our own database webhook may call this
  const secret = Deno.env.get("STROMER_PUSH_SECRET");
  if (!secret || req.headers.get("x-webhook-secret") !== secret) return json({ error: "unauthorized" }, 401);

  try {
    const payload = await req.json();
    const table: string = payload?.table || "";
    const record = payload?.record;
    if (payload?.type && payload.type !== "INSERT") return json({ skipped: "not an insert" });
    if (!record) return json({ skipped: "no record" });

    const db = createClient(Deno.env.get("SUPABASE_URL")!, serverKey(), {
      auth: { persistSession: false },
    });

    const nameOf = async (userId: string) => {
      const { data } = await db.from("chat_profiles").select("display_name").eq("user_id", userId).maybeSingle();
      return (data?.display_name as string) || "A Stromer";
    };

    // Everyone who blocked `actor` or whom `actor` blocked
    const blockedWith = async (actor: string) => {
      const [a, b] = await Promise.all([
        db.from("strom_blocks").select("blocker_id").eq("blocked_id", actor),
        db.from("strom_blocks").select("blocked_id").eq("blocker_id", actor),
      ]);
      return new Set<string>([
        ...((a.data || []) as any[]).map((r) => r.blocker_id),
        ...((b.data || []) as any[]).map((r) => r.blocked_id),
      ]);
    };

    const getPost = async (postId: string) => {
      const { data } = await db
        .from("strom_posts")
        .select("id, community_id, author_id, title, tag, is_removed")
        .eq("id", postId)
        .maybeSingle();
      return data as any;
    };

    const communityName = async (id: string) => {
      const { data } = await db.from("strom_communities").select("name").eq("id", id).maybeSingle();
      return (data?.name as string) || "your community";
    };

    const messages: Msg[] = [];
    const createdAt = record.created_at || new Date().toISOString();

    if (table === "strom_posts") {
      if (record.is_removed) return json({ skipped: "removed" });
      const actor: string = record.author_id;
      const [author, cName, blocked] = await Promise.all([nameOf(actor), communityName(record.community_id), blockedWith(actor)]);

      // Members with post notifications on (null counts as on)
      const members: string[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db
          .from("strom_community_members")
          .select("user_id, notify_alerts")
          .eq("community_id", record.community_id)
          .range(from, from + 999);
        if (error) throw error;
        (data || []).forEach((m: any) => {
          if (m.notify_alerts !== false && m.user_id !== actor && !blocked.has(m.user_id)) members.push(m.user_id);
        });
        if (!data || data.length < 1000) break;
      }

      const alert = record.tag === "alert";
      messages.push({
        userIds: members,
        urgent: alert,
        title: alert ? `⚠️ ALERT · ${cName}` : `New post in ${cName}`,
        body: `${author}: ${clip(record.title, 140)}`,
        data: {
          type: alert ? "post_alert" : "post_new",
          postId: record.id, communityId: record.community_id, communityName: cName,
          senderId: actor, senderName: author, createdAt,
        },
      });
    } else if (table === "strom_comments") {
      if (record.is_removed) return json({ skipped: "removed" });
      const actor: string = record.author_id;
      const post = await getPost(record.post_id);
      if (!post || post.is_removed) return json({ skipped: "post gone" });
      const [author, cName, blocked] = await Promise.all([nameOf(actor), communityName(post.community_id), blockedWith(actor)]);
      const base = { postId: post.id, communityId: post.community_id, communityName: cName, senderId: actor, senderName: author, createdAt };
      const said = `"${clip(record.body, 120)}"`;

      // Reply → the person being replied to
      let replyTo: string | null = null;
      if (record.parent_id) {
        const { data: parent } = await db.from("strom_comments").select("author_id").eq("id", record.parent_id).maybeSingle();
        replyTo = (parent?.author_id as string) || null;
        if (replyTo && replyTo !== actor && !blocked.has(replyTo)) {
          messages.push({
            userIds: [replyTo],
            title: `${author} replied to you`,
            body: `${said} · ${clip(post.title, 60)}`,
            data: { ...base, type: "post_reply", commentId: record.id },
          });
        }
      }
      // The post's author (unless they were just notified as the person replied to)
      if (post.author_id !== actor && post.author_id !== replyTo && !blocked.has(post.author_id)) {
        messages.push({
          userIds: [post.author_id],
          title: `${author} commented on your post`,
          body: `${said} · ${clip(post.title, 60)}`,
          data: { ...base, type: "post_comment", commentId: record.id },
        });
      }
    } else if (table === "strom_post_likes") {
      const actor: string = record.user_id;
      const post = await getPost(record.post_id);
      if (!post || post.is_removed || post.author_id === actor) return json({ skipped: "own or missing post" });
      const blocked = await blockedWith(actor);
      if (blocked.has(post.author_id)) return json({ skipped: "blocked" });
      const [author, cName] = await Promise.all([nameOf(actor), communityName(post.community_id)]);
      messages.push({
        userIds: [post.author_id],
        title: `${author} liked your post`,
        body: clip(post.title, 140),
        data: { type: "post_like", postId: post.id, communityId: post.community_id, communityName: cName, senderId: actor, senderName: author, createdAt },
      });
    } else {
      return json({ skipped: `table ${table} not handled` });
    }

    // Users → push tokens → Expo
    const expo: any[] = [];
    for (const m of messages) {
      const ids = [...new Set(m.userIds)].filter(Boolean);
      for (let i = 0; i < ids.length; i += 500) {
        const { data: tokens, error } = await db.from("user_tokens").select("push_token").in("user_id", ids.slice(i, i + 500));
        if (error) throw error;
        const unique = [...new Set<string>((tokens || []).map((t: any) => String(t.push_token || "")))]
          .filter((t) => t?.startsWith("ExponentPushToken") || t?.startsWith("ExpoPushToken"));
        unique.forEach((to) => expo.push({
          to,
          sound: "default",
          priority: "high",
          channelId: m.urgent ? "sos" : "default",
          title: m.title,
          body: m.body,
          data: m.data,
        }));
      }
    }
    if (!expo.length) return json({ sent: 0, reason: "nobody to notify / no push tokens" });

    let sent = 0;
    const dead: string[] = [];
    for (let i = 0; i < expo.length; i += CHUNK) {
      const chunk = expo.slice(i, i + CHUNK);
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
    // Forget tokens of uninstalled apps
    if (dead.length) await db.from("user_tokens").delete().in("push_token", dead);

    return json({ sent, removed: dead.length });
  } catch (e) {
    console.error("[stromer-push]", e);
    return json({ error: String((e as any)?.message || e) }, 500);
  }
});

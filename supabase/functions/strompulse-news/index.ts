// supabase/functions/strompulse-news/index.ts — STROMPULSE NEWS collector
//
// Every 30 minutes (pg_cron, see supabase/strompulse_news.sql) this reads Nigerian news feeds,
// keeps only stories about ELECTRICITY, SECURITY or SAFETY, and saves new ones into
// public.strompulse_news. The app shows them in the Information tab as "AUTOMATED UPDATE".
//
// Deploy:  npx supabase functions deploy strompulse-news --no-verify-jwt
// Secret:  npx supabase secrets set NEWS_SECRET=<long random string>
import { createClient } from "npm:@supabase/supabase-js@2";

// Nigerian outlets with RSS feeds (photos included) + Google News searches for wider coverage.
const FEEDS: { url: string; source?: string }[] = [
  { url: "https://tribuneonlineng.com/feed/", source: "Nigerian Tribune" },   // Ibadan-based
  { url: "https://punchng.com/feed/", source: "Punch" },
  { url: "https://www.vanguardngr.com/feed/", source: "Vanguard" },
  { url: "https://dailypost.ng/feed/", source: "Daily Post" },
  { url: "https://www.premiumtimesng.com/feed", source: "Premium Times" },
  ...[
    "IBEDC electricity",
    "power outage Nigeria",
    "NERC electricity tariff",
    "national grid collapse Nigeria",
    "Ibadan security",
    "Oyo State police",
    "Amotekun Oyo",
    "Ibadan fire OR flood OR accident",
    "FRSC road safety Nigeria",
  ].map((q) => ({ url: `https://news.google.com/rss/search?q=${encodeURIComponent(q + " when:2d")}&hl=en-NG&gl=NG&ceid=NG:en` })),
];

const RULES: { category: "electricity" | "security" | "safety"; re: RegExp }[] = [
  { category: "electricity", re: /\b(electricity|power (supply|outage|cut|restored|restoration)|blackout|ibedc|ikedc|ekedc|aedc|phed|eedc|kedco|jed|bedc|discos?|tcn|national grid|grid collapse|nerc|electricity tariff|band a|prepaid meter|metering|transformer|megawatts?)\b/i },
  { category: "security", re: /\b(police|kidnap(ped|pers|ping)?|abduct(ed|ion)?|armed robbers?|robbery|bandits?|gunmen|amotekun|insecurity|security operatives|cultists?|cult clash|vigilante|dss|army|soldiers)\b/i },
  { category: "safety", re: /\b(fire (outbreak|incident|razes|guts)|inferno|flood(s|ing)?|road (accident|crash)|auto crash|accident|frsc|road safety|building collapse|collapsed building|explosion|gas leak|outbreak|cholera|lassa fever|emergency services|nema|sema)\b/i },
];

const REGIONS: { name: string; re: RegExp }[] = [
  { name: "Oyo", re: /\b(ibadan|oyo|ogbomoso|iseyin|saki|oyo state)\b/i },
  { name: "Lagos", re: /\blagos\b/i },
  { name: "FCT", re: /\b(abuja|fct)\b/i },
  { name: "Ogun", re: /\b(abeokuta|ogun)\b/i },
  { name: "Osun", re: /\b(osogbo|osun)\b/i },
  { name: "Kwara", re: /\b(ilorin|kwara)\b/i },
  { name: "Rivers", re: /\b(port harcourt|rivers state)\b/i },
];

const decode = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;|&apos;/g, "'").replace(/&#8217;|&#8216;/g, "'").replace(/&#8220;|&#8221;/g, '"')
    .replace(/&#8211;|&#8212;/g, "–").replace(/&nbsp;|&#160;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
const stripHtml = (s: string) => decode(s).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
// Article HTML → readable text with paragraphs kept (for the in-app story page)
const htmlToParagraphs = (html: string) =>
  decode(html)
    .replace(/<(script|style|figure|figcaption|iframe)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, "\n\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, " ")
    .split(/\n{2,}/)
    .map((para) => para.replace(/[ \t\r\f\v]+/g, " ").replace(/ *\n */g, "\n").trim())
    .filter((para) => para.length > 1 && !/^(the post|read more|continue reading|appeared first on)/i.test(para) && !/appeared first on/i.test(para))
    .join("\n\n");

const allImages = (xml: string, html: string) => {
  const urls = new Set<string>();
  const add = (u: string) => { if (u && /^https?:\/\//.test(u) && !/(gravatar|emoji|pixel|feeds\.feedburner|1x1)/i.test(u)) urls.add(u); };
  (xml.match(/<media:content[^>]+url="([^"]+)"/gi) || []).forEach((m) => add(decode(m.replace(/.*url="([^"]+)".*/i, "$1"))));
  add(attr(xml, "media:thumbnail", "url"));
  if (/<enclosure[^>]+type="image/i.test(xml)) add(attr(xml, "enclosure", "url"));
  (decode(html).match(/<img[^>]+src="([^"]+)"/gi) || []).forEach((m) => add(m.replace(/.*src="([^"]+)".*/i, "$1")));
  return [...urls].slice(0, 6);
};

const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return m ? m[1].trim() : "";
};
const attr = (xml: string, name: string, a: string) => {
  const m = xml.match(new RegExp(`<${name}[^>]*\\s${a}="([^"]+)"`, "i"));
  return m ? decode(m[1]) : "";
};

type Item = { title: string; link: string; summary: string; body: string; images: string[]; image: string | null; source: string | null; published: string };

const parseFeed = (xml: string, fallbackSource?: string): Item[] =>
  (xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || []).map((it) => {
    let title = stripHtml(tag(it, "title"));
    let source = fallbackSource || stripHtml(tag(it, "source")) || null;
    // Google News titles end with " - Source"
    if (!fallbackSource && source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    const content = tag(it, "content:encoded") || tag(it, "description");
    const images = allImages(it, content);
    const body = fallbackSource ? htmlToParagraphs(content).slice(0, 12000) : ""; // Google News only gives a headline
    const pub = tag(it, "pubDate");
    return {
      title,
      link: decode(tag(it, "link")).trim(),
      summary: stripHtml(content).slice(0, 260),
      body,
      images,
      image: images[0] ?? null,
      source,
      published: pub && !isNaN(Date.parse(pub)) ? new Date(pub).toISOString() : new Date().toISOString(),
    };
  }).filter((i) => i.title && i.link);

const classify = (text: string) => {
  for (const r of RULES) if (r.re.test(text)) return r.category;
  return null;
};
const regionOf = (text: string) => REGIONS.find((r) => r.re.test(text))?.name ?? "Nigeria";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  // The secret comes from Edge Function secrets if you can set them, otherwise from the private
  // table public.watcher_config (key NEWS_SECRET) — only the service role can read it.
  let secret = Deno.env.get("NEWS_SECRET") ?? "";
  if (!secret) {
    const { data } = await db.from("watcher_config").select("value").eq("key", "NEWS_SECRET").maybeSingle();
    secret = String(data?.value ?? "").trim();
  }
  if (!secret || req.headers.get("x-news-secret") !== secret) return json({ error: "unauthorized" }, 401);
  const maxAge = Date.now() - 3 * 24 * 3600 * 1000;
  const found = new Map<string, any>();
  const errors: string[] = [];

  await Promise.all(FEEDS.map(async (f) => {
    try {
      const res = await fetch(f.url, { headers: { "User-Agent": "StromPulseNewsBot/1.0 (+https://strompulse.com)" } });
      if (!res.ok) { errors.push(`${f.url} → ${res.status}`); return; }
      for (const it of parseFeed(await res.text(), f.source)) {
        if (Date.parse(it.published) < maxAge) continue;
        const text = `${it.title} ${it.summary}`;
        const category = classify(text);
        if (!category) continue;
        // same story from two feeds: keep the one with a photo
        const key = it.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 80);
        const prev = found.get(key);
        if (prev && (prev.image_url || !it.image)) continue;
        found.set(key, {
          source_url: it.link,
          title: it.title.slice(0, 300),
          summary: it.summary || null,
          image_url: it.image,
          images: it.images,
          body: it.body && it.body.length > (it.summary?.length ?? 0) + 40 ? it.body : null,
          source_name: it.source,
          category,
          region: regionOf(text),
          published_at: it.published,
        });
      }
    } catch (e) {
      errors.push(`${f.url} → ${String((e as any)?.message || e)}`);
    }
  }));

  // Nigeria-wide sources: prefer Oyo / Ibadan stories, then newest; at most 25 per run
  const rows = [...found.values()]
    .sort((a, b) => Number(b.region === "Oyo") - Number(a.region === "Oyo") || Date.parse(b.published_at) - Date.parse(a.published_at))
    .slice(0, 25);

  let inserted = 0;
  if (rows.length) {
    const { data, error } = await db.from("strompulse_news").upsert(rows, { onConflict: "source_url", ignoreDuplicates: true }).select("id");
    if (error) errors.push(`insert → ${error.message}`);
    inserted = data?.length ?? 0;
  }
  // Keep the table small: drop anything older than 14 days
  await db.from("strompulse_news").delete().lt("published_at", new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString());

  return json({ ok: true, matched: rows.length, inserted, errors });
});

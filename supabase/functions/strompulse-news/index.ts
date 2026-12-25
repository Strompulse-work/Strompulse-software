// supabase/functions/strompulse-news/index.ts — STROMPULSE NEWS collector
//
// Every 15 minutes (pg_cron, see supabase/strompulse_news.sql) this reads Nigerian news feeds and saves
// ALL the news in Nigeria into public.strompulse_news, sorted into topics: electricity, security, safety,
// sports, music, politics, entertainment, business, tech, education, faith (religion) and general. The app shows them in the Information tab as "AUTOMATED UPDATE".
//
// When a fresh story is a MAJOR live emergency anywhere in Nigeria (fire, explosion, flood, building collapse,
// disease outbreak, attack, crash) it also sends a push notification to everyone, once per event, and
// marks the story so the app shows it as a banner.
//
// Deploy:  npx supabase functions deploy strompulse-news --no-verify-jwt
// Secret:  npx supabase secrets set NEWS_SECRET=<long random string>
import { createClient } from "npm:@supabase/supabase-js@2";

// The new secret key (Settings → API Keys); falls back to the old service_role key until that's turned off
const serverKey = (): string => {
  try {
    const key = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
    if (key) return key;
  } catch { /* use the old key */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
};

// Nigerian outlets with RSS feeds (photos included) + Google News searches for wider coverage.
type Category = "electricity" | "security" | "safety" | "sports" | "music" | "politics" | "entertainment" | "business" | "tech" | "education" | "religion" | "general";
const gnews = (q: string, category?: Category) =>
  ({ url: `https://news.google.com/rss/search?q=${encodeURIComponent(q + " when:2d")}&hl=en-NG&gl=NG&ceid=NG:en`, category });

const FEEDS: { url: string; source?: string; category?: Category }[] = [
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
    "fire outbreak Nigeria",
    "explosion OR building collapse Nigeria",
    "flood Nigeria",
    "cholera OR lassa OR diphtheria outbreak Nigeria",
    "gunmen OR bandits attack Nigeria",
    "boat OR tanker OR plane crash Nigeria",
  ].map((q) => gnews(q)),
  // Everything else happening in Nigeria (the search already says which topic it is)
  gnews("Super Eagles OR NPFL OR Nigerian footballer OR D'Tigers", "sports"),
  gnews("Nigeria sports", "sports"),
  gnews("Afrobeats OR Nigerian musician OR Davido OR Wizkid OR Burna Boy OR Tems", "music"),
  gnews("Nollywood OR BBNaija OR Nigerian celebrity", "entertainment"),
  gnews("Nigeria politics OR INEC OR National Assembly OR governor", "politics"),
  gnews("Nigeria economy OR naira OR CBN OR NGX stock", "business"),
  gnews("Nigeria tech startup OR fintech Nigeria OR NCC telecom", "tech"),
  gnews("JAMB OR WAEC OR ASUU OR Nigerian university", "education"),
  gnews("CAN Nigeria church OR Nigeria mosque OR NSCIA OR RCCG OR Redeemed Christian Church OR Muslim Nigeria", "religion"),
];

const RULES: { category: Category; re: RegExp }[] = [
  { category: "electricity", re: /\b(electricity|power (supply|outage|cut|restored|restoration)|blackout|ibedc|ikedc|ekedc|aedc|phed|eedc|kedco|jed|bedc|discos?|tcn|national grid|grid collapse|nerc|electricity tariff|band a|prepaid meter|metering|transformer|megawatts?)\b/i },
  { category: "security", re: /\b(police|kidnap(ped|pers|ping)?|abduct(ed|ion)?|armed robbers?|robbery|bandits?|gunmen|amotekun|insecurity|security operatives|cultists?|cult clash|vigilante|dss|army|soldiers)\b/i },
  { category: "safety", re: /\b(fire (outbreak|incident|razes|guts)|inferno|flood(s|ing)?|road (accident|crash)|auto crash|accident|frsc|road safety|building collapse|collapsed building|explosion|gas leak|outbreak|cholera|lassa fever|emergency services|nema|sema)\b/i },
  { category: "sports", re: /\b(super eagles|super falcons|flying eagles|golden eaglets|d'tigers|npfl|afcon|world cup|premier league|la liga|champions league|football(er)?|striker|midfielder|goalkeeper|coach|match|fixture|athletics?|olympics?|boxing|basketball|tennis|nff|osimhen|lookman|iwobi|ndidi)\b/i },
  { category: "music", re: /\b(afrobeats?|album|single|music|musician|singer|rapper|concert|grammy|headies|davido|wizkid|burna boy|tems|rema|asake|olamide|ayra starr|tiwa savage|seyi vibez|fireboy|kizz daniel)\b/i },
  { category: "entertainment", re: /\b(nollywood|movie|film|actor|actress|bbnaija|big brother|celebrity|comedian|skit|netflix|box office|amvca|reality show|influencer)\b/i },
  { category: "politics", re: /\b(tinubu|president|senate|senator|house of reps|national assembly|governor|inec|election|apc|pdp|labour party|lp|nnpp|adc|minister|lawmakers?|politic(s|al|ian)|campaign|primaries|impeach\w*|lga|chairman|local government|council)\b/i },
  { category: "business", re: /\b(naira|dollar|cbn|inflation|economy|economic|gdp|budget|tax|firs|ngx|stock|shares|bank(s|ing)?|fintech|investors?|investment|petrol price|fuel price|dangote|nnpc|oil price|crude|trade|export|import|market price|prices? of|business|company|firm|revenue|profit)\b/i },
  { category: "tech", re: /\b(tech|technology|startup|start-up|ai|artificial intelligence|app|software|internet|broadband|telecoms?|ncc|mtn|airtel|glo|9mobile|starlink|cyber|digital|data|smartphone|innovation|nitda)\b/i },
  { category: "education", re: /\b(jamb|utme|waec|neco|asuu|university|universities|polytechnic|college of education|students?|pupils?|school(s)?|teachers?|lecturers?|exam(s|ination)?|scholarship|tetfund|nuc|education)\b/i },
  { category: "religion", re: /\b(church|mosque|pastor|imam|bishop|cleric|christian(s|ity)?|muslims?|islam(ic)?|ramadan|eid|christmas|easter|can\b|nscia|rccg|winners chapel|deeper life|sultan|prayer|worship(pers)?|faith|religio(n|us))\b/i },
];

// News from a Nigerian outlet that fits no topic is still news in Nigeria
const OUTLET_DEFAULT: Category = "general";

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

// ---------------------------------------------------------------------------------------------
// Video news: the short vertical clips (YouTube Shorts) of Nigerian TV news channels, shown in Stromreels
// with their own sound. Public feeds, no key needed: feeds/videos.xml?playlist_id=UUSH + channel id without "UC".
const VIDEO_CHANNELS: { id: string; source: string; category?: Category }[] = [
  { id: "EXGDNclvmg6RW0vipJYsTQ", source: "Channels Television" },
  { id: "gp4A6I8LCWrhUzn-5SbKvA", source: "TVC News" },
  { id: "yEJX-kSj0kOOCS7Qlq2G7g", source: "Arise News" },
  { id: "KnyVIW5QvfnsXddsjFKx4A", source: "Sahara Reporters" },
  { id: "kY5L8JYwx7BT0cOXYZX_dw", source: "Plus TV Africa" },
  { id: "8jyD9yXYdDFiu3W77JeZlQ", source: "TheCable" },
  { id: "djXk1U6hmVpdLNkVrwe_gw", source: "TVC Entertainment", category: "entertainment" },
];
const cleanDescription = (s: string) =>
  decode(s).split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l && !/https?:\/\/|subscribe|follow us|#\w+\s*#|^#|whatsapp channel|like and share|download (the|our) app/i.test(l))
    .join("\n\n").slice(0, 1500);
async function collectVideos(): Promise<{ rows: any[]; errors: string[] }> {
  const rows: any[] = [];
  const errors: string[] = [];
  const maxAge = Date.now() - 4 * 24 * 3600 * 1000;
  await Promise.all(VIDEO_CHANNELS.map(async (c) => {
    try {
      const res = await fetch(`https://www.youtube.com/feeds/videos.xml?playlist_id=UUSH${c.id}`, { headers: { "User-Agent": "StrompulseNewsBot/1.0 (+https://strompulse.com)" } });
      if (!res.ok) { errors.push(`video ${c.source} → ${res.status}`); return; }
      const xml = await res.text();
      for (const e of xml.split("<entry>").slice(1, 11)) {
        const vid = (e.match(/<yt:videoId>([^<]+)</) || [])[1];
        const title = decode((e.match(/<title>([^<]*)</) || [])[1] || "").trim();
        const published = (e.match(/<published>([^<]+)</) || [])[1] || "";
        if (!vid || !title || Date.parse(published) < maxAge) continue;
        const desc = cleanDescription((e.match(/<media:description>([^<]*)</) || [])[1] || "");
        const text = `${title} ${desc}`;
        rows.push({
          source_url: `https://www.youtube.com/shorts/${vid}`,
          video_id: vid,
          title: title.slice(0, 300),
          summary: desc ? desc.split("\n\n")[0].slice(0, 400) : null,
          body: desc && desc.length > 400 ? desc : null,
          image_url: `https://i.ytimg.com/vi/${vid}/oar2.jpg`,
          images: [`https://i.ytimg.com/vi/${vid}/hqdefault.jpg`],
          source_name: c.source,
          category: c.category ?? classify(text) ?? "general",
          region: regionOf(text),
          published_at: published,
        });
      }
    } catch (err) {
      errors.push(`video ${c.source} → ${String((err as any)?.message || err)}`);
    }
  }));
  rows.sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
  return { rows: rows.slice(0, 50), errors };
}

const classify = (text: string) => {
  for (const r of RULES) if (r.re.test(text)) return r.category;
  return null;
};
const regionOf = (text: string) => REGIONS.find((r) => r.re.test(text))?.name ?? "Nigeria";

// ---------------------------------------------------------------------------------------------
// Live emergencies → push notification to everyone + a banner in the app.
// Strict on purpose: the HEADLINE must describe something happening now, in Nigeria.
// ---------------------------------------------------------------------------------------------
type EmergencyKind = "fire" | "explosion" | "flood" | "collapse" | "outbreak" | "attack" | "crash";

const EMERGENCY_RULES: { kind: EmergencyKind; re: RegExp }[] = [
  { kind: "explosion", re: /\b(explosions?|explodes?|blasts? (rocks?|hits?|kills?|injures?)|bomb blast|(gas|tanker|pipeline|bomb)[ -](explosion|blast))\b/i },
  { kind: "fire", re: /\b(fire (outbreak|guts|razes|engulfs|destroys|consumes|sweeps|breaks out|rages|hits|ravages|kills|burns|incident)|(outbreak of|raging|massive|midnight|market|tanker) fire|inferno|(catches|caught) fire|bursts? into flames|(engulfed|up) in flames|fire reported)/i },
  { kind: "collapse", re: /\b((building|storey|bridge|school|church|mosque|mine|house)\b.{0,30}\bcollapses?|building collapse|collapsed (building|school|church|mosque|mine|bridge))\b/i },
  { kind: "flood", re: /\b(floods? (hits?|kills?|submerges?|sweeps?|sacks?|ravages?|destroys?|displaces?|washes|wreaks?|claims?)|flooding (hits|kills|displaces|submerges)|flash floods?|dam (bursts?|collapses?|overflows?))\b/i },
  { kind: "outbreak", re: /\b((cholera|lassa( fever)?|diphtheria|meningitis|measles|mpox|yellow fever|ebola|anthrax|disease|epidemic)\b.{0,40}\b(outbreak|kills?|claims?|spreads?|hits?|death toll|confirmed|cases)|outbreak of (cholera|lassa|diphtheria|meningitis|measles|mpox|yellow fever|ebola|anthrax|a? ?strange))\b/i },
  { kind: "attack", re: /\b((gunmen|bandits?|terrorists?|boko haram|iswap|armed (men|robbers)|insurgents?|herders?|militia)\b.{0,40}\b(attacks?|ambush(es)?|opens? fire|kills?|invades?|raids?|storms?|abducts?|kidnaps?|burns?|strikes?|massacres?)|(killed|abducted|kidnapped|shot)\b.{0,30}\b(by|as) (gunmen|bandits|terrorists)|suicide bomb(er|ing)|mass abduction|stampede)\b/i },
  { kind: "crash", re: /\b((plane|aircraft|helicopter|train|boat) (crash(es)?|capsizes?|derails?|mishap)|boat accident|(multi-vehicle|tanker|train) (crash|accident))\b/i },
];

// Talk about an emergency (courts, politics, anniversaries, advice, aid) is not a live emergency
const NOT_LIVE = /\b(recount\w*|concerns?|curb\w*|ends?|emergency response|orders?|moves to|begins?|alleged\w*|court|arraign\w*|jail\w*|sentenc\w*|convict\w*|remand\w*|trial|judge|prosecut\w*|arrest\w*|nab\w*|suspects?|parad\w*|avert\w*|prevent\w*|foil\w*|repel\w*|thwart\w*|neutrali[sz]\w*|rescu\w* (operation|plan)|warn\w*|alert\w* (on|over|to)|predict\w*|forecast\w*|fear\w* of|risk\w*|anniversar\w*|remember\w*|memorial|years? (after|ago|later|on)|months? (after|ago|later)|weeks? after|days? after|last (year|month|week)|in 20\d\d|donat\w*|relief|compensat\w*|palliative\w*|reliev\w*|support\w*|visit\w*|commiserat\w*|condol\w*|sympathi[sz]\w*|mourn\w*|buri(al|ed)|react\w*|condemn\w*|blame\w*|call\w* for|urge\w*|demand\w*|promis\w*|vow\w*|pledg\w*|approv\w*|inaugurat\w*|commission\w*|launch\w*|train(s|ed|ing)\b.{0,20}(staff|officers|personnel|residents)|seminar|workshop|sensiti[sz]\w*|campaign|budget|senate|reps|assembly|minister|tinubu|president|governor|gov|how to|what to|why|tips|explain\w*|opinion|editorial|probe\w*|investigat\w*|report:|survivor\w*|relocat\w*|rebuild\w*|reconstruct\w*|restor\w*|contain(s|ed)|under control|put out|extinguish\w*|quell\w*|end(s|ed) outbreak|drill|simulation|movie|film|album|song|match|league|super eagles|striker|goal|coach|ceasefire|crossfire|fire (service|fighters?|station|safety|brigade|truck)\b.{0,30}\b(get|receive|recruit|urges?|needs?|strike)|sacked|fired|under fire|comes? under fire|fire brand|firepower|video:|photos?:|throwback|fake|false|hoax|den(y|ies|ied)|debunk\w*)\b/i;

const FOREIGN = /\b(ghana|kenya|south africa|johannesburg|uganda|congo|drc|sudan|somalia|ethiopia|cameroon|niger republic|chad|mali|burkina|benin republic|togo|senegal|egypt|libya|morocco|algeria|tunisia|rwanda|tanzania|zimbabwe|zambia|malawi|mozambique|angola|sierra leone|liberia|gambia|ivory coast|usa?|u\.s\.?|united states|america|california|texas|florida|new york|uk|britain|england|london|scotland|france|paris|germany|berlin|spain|italy|russia|moscow|ukraine|kyiv|china|beijing|hong kong|india|delhi|pakistan|bangladesh|afghanistan|iran|iraq|israel|gaza|lebanon|syria|turkey|yemen|saudi|dubai|uae|qatar|japan|korea|philippines|indonesia|malaysia|thailand|vietnam|australia|canada|mexico|brazil|argentina|venezuela|haiti|europe|asia|greece|swiss|switzerland|portugal|poland)\b/i;

// Every state, capital and big town, so an alert can say where it is
const PLACES: [string, RegExp][] = ([
  ["Oyo", "ibadan|oyo|ogbomos[ho]o|iseyin|saki"], ["Lagos", "lagos|festac|ikeja|lekki|ikorodu|epe|badagry|apapa|mushin|oshodi|agege|ajah|surulere|yaba|balogun|alaba"],
  ["Abuja", "abuja|fct|gwagwalada|kubwa|nyanya|wuse|garki"], ["Ogun", "ogun|abeokuta|sagamu|ijebu|ota|sango[- ]ota|mowe"], ["Osun", "osun|osogbo|ile-?ife|ife|ilesa|ede"],
  ["Ondo", "ondo|akure|owo|ore"], ["Ekiti", "ekiti"], ["Kwara", "kwara|ilorin|offa"], ["Kogi", "kogi|lokoja|okene"], ["Benue", "benue|makurdi|otukpo|gboko"],
  ["Plateau", "plateau|jos"], ["Nasarawa", "nasarawa|lafia|keffi"], ["Niger", "niger state|minna|suleja|bida|mokwa"], ["Kaduna", "kaduna|zaria"], ["Kano", "kano"], ["Katsina", "katsina|funtua"],
  ["Sokoto", "sokoto"], ["Zamfara", "zamfara|gusau"], ["Kebbi", "kebbi"], ["Jigawa", "jigawa|dutse"], ["Bauchi", "bauchi"], ["Gombe", "gombe"], ["Borno", "borno|maiduguri"], ["Yobe", "yobe|damaturu"],
  ["Adamawa", "adamawa|yola|mubi"], ["Taraba", "taraba|jalingo"], ["Rivers", "port harcourt|rivers|obio[- ]akpor"], ["Bayelsa", "bayelsa|yenagoa"], ["Delta", "delta|warri|asaba|sapele|ughelli"],
  ["Edo", "edo|benin city"], ["Anambra", "anambra|onitsha|awka|nnewi"], ["Enugu", "enugu|nsukka"], ["Ebonyi", "ebonyi|abakaliki"], ["Imo", "imo|owerri"], ["Abia", "abia|aba|umuahia"],
  ["Cross River", "cross river|calabar"], ["Akwa Ibom", "akwa[- ]ibom|uyo|eket"],
] as [string, string][]).map(([name, s]) => [name, new RegExp(`\\b(${s})\\b`, "i")]);

const placeOf = (text: string): string | null => PLACES.find(([, re]) => re.test(text))?.[0] ?? null;

/** What kind of live emergency a headline reports, and where. Null when it isn't one. */
const detectEmergency = (title: string, summary: string): { kind: EmergencyKind; place: string } | null => {
  const rule = EMERGENCY_RULES.find((r) => r.re.test(title));
  if (!rule || NOT_LIVE.test(title) || FOREIGN.test(title) || /\?\s*$/.test(title)) return null;
  const place = placeOf(title) ?? placeOf(summary.slice(0, 200)) ?? (/\bnigeria\b/i.test(title) ? "Nigeria" : null);
  return place ? { kind: rule.kind, place } : null;
};

// Only MAJOR emergencies are pushed to phones; smaller ones stay in the news feed.
// Major = several people killed, hurt, trapped or taken, or something big hit (market, plant, school, village…).
const NUM = "(?:[3-9]|[1-9]\\d+|[1-9]\\d{0,2}(?:,\\d{3})+|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundreds?|scores|dozens?|many|several|multiple)";
const HARM = "(?:kill\\w*|dead|deaths?|dies?|died|injur\\w*|wound\\w*|trapped|missing|abduct\\w*|kidnap\\w*|drown\\w*|burnt to death|displac\\w*|hospitali[sz]ed|lives|casualt\\w*)";
const CASUALTIES = new RegExp(`\\b(?:${NUM}\\b(?!\\s*(?:shops?|cars?|vehicles?|houses?|buildings?|million|billion|bn|m\\b)).{0,45}\\b${HARM}|${HARM}\\b.{0,25}\\b${NUM})\\b`, "i");
const BIG_PLACE = /\b(markets?|(gas|power|chemical|oil) (plant|station|depot)|gas station|filling station|refinery|pipeline|depot|factory|factories|warehouses?|hospitals?|schools?|universit(y|ies)|polytechnic|hostels?|barracks|palace|airport|terminal|plaza|mall|complex|estate|high-?rise|stor(e)?y building|camp|community|communities|villages?|towns?|church|mosque|students|pupils|worshippers|travellers|passengers)\b/i;
const BIG_WORDS = /\b(massive|huge|deadly|major|devastating|mass|massacre\w*|stampede|inferno|outbreak|scores|dozens|hundreds|communities|submerge\w*|displace\w*)\b/i;
const isMajor = (kind: EmergencyKind, title: string): boolean => {
  if (kind === "explosion" || kind === "collapse" || kind === "outbreak") return true;
  if (CASUALTIES.test(title)) return true;
  if (kind === "crash") return /\b(plane|aircraft|helicopter|train)\b/i.test(title);
  if (kind === "attack") return /\b(mass abduction|stampede|massacre\w*|suicide bomb\w*)\b/i.test(title) || (BIG_PLACE.test(title) && /\b(kill\w*|dead|abduct\w*|kidnap\w*|raze\w*|burn\w*)\b/i.test(title));
  return BIG_PLACE.test(title) || BIG_WORDS.test(title);
};

// ---------- emergency alerts ----------
const FRESH_MS = 8 * 3600 * 1000;       // older stories are news, not a live alert
const SAME_EVENT_MS = 24 * 3600 * 1000; // same kind of emergency in the same place = the same event
const MAX_PER_DAY = 5;                  // never flood people's phones
// Pushes for emergencies are OFF: they only ever carried frightening news (fire, explosion, attack).
// The stories still appear in the news feed as normal. Set to true to send them again.
const EMERGENCY_PUSHES = false;
const family = (k: string) => (k === "explosion" ? "fire" : k);
// Same headings as the red card in the app (src/components/EmergencyBanner.tsx)
const ALERT: Record<EmergencyKind, { emoji: string; title: string }> = {
  fire: { emoji: "🔥", title: "FIRE OUTBREAK" },
  explosion: { emoji: "💥", title: "EXPLOSION" },
  flood: { emoji: "🌊", title: "FLOOD" },
  collapse: { emoji: "🏚️", title: "BUILDING COLLAPSE" },
  outbreak: { emoji: "⚕️", title: "DISEASE OUTBREAK" },
  attack: { emoji: "🚨", title: "SECURITY ALERT" },
  crash: { emoji: "⚠️", title: "MAJOR ACCIDENT" },
};

async function pushToEveryone(db: any, title: string, body: string, data: Record<string, unknown>) {
  const tokens = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data: rows, error } = await db.from("user_tokens").select("push_token").order("id").range(from, from + 999);
    if (error) throw error;
    (rows || []).forEach((r: any) => { if (/^Expo(nent)?PushToken/.test(r.push_token || "")) tokens.add(r.push_token); });
    if ((rows || []).length < 1000) break;
  }
  const all = [...tokens];
  const dead: string[] = [];
  let sent = 0;
  for (let i = 0; i < all.length; i += 100) {
    const chunk = all.slice(i, i + 100);
    try {
      // time-sensitive: iPhone shows it at once, even in Focus; "sos" is the loudest Android channel. Old news is dropped after 6 hours.
      const res = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(chunk.map((to) => ({ to, title, body, data, sound: "default", priority: "high", channelId: "sos", interruptionLevel: "time-sensitive", ttl: 6 * 3600 }))),
      });
      const out = await res.json().catch(() => ({}));
      (out?.data || []).forEach((r: any, n: number) => {
        if (r?.status === "ok") sent += 1;
        else if (r?.details?.error === "DeviceNotRegistered") dead.push(chunk[n]);
      });
    } catch (e) {
      console.error("[emergency push]", e);
    }
  }
  if (dead.length) await db.from("user_tokens").delete().in("push_token", dead);
  return sent;
}

/** Of the stories just saved, alerts everyone about the live emergencies nobody was told about yet. */
async function alertEmergencies(db: any, fresh: any[]) {
  const alerts: any[] = [];
  const found = fresh
    .filter((n) => Date.now() - Date.parse(n.published_at) < FRESH_MS)
    .map((n) => ({ n, e: detectEmergency(n.title, n.summary || "") }))
    .filter((x) => x.e && isMajor(x.e.kind, x.n.title))
    .sort((a, b) => Date.parse(b.n.published_at) - Date.parse(a.n.published_at));
  if (!found.length) return alerts;

  const { data: recent, error } = await db.from("strompulse_news").select("emergency_kind, emergency_place")
    .gte("emergency_at", new Date(Date.now() - SAME_EVENT_MS).toISOString());
  if (error) throw error;
  const known = new Set((recent || []).map((r: any) => `${family(r.emergency_kind)}|${r.emergency_place}`));
  let room = MAX_PER_DAY - (recent || []).length;

  for (const { n, e } of found) {
    const key = `${family(e!.kind)}|${e!.place}`;
    if (room <= 0 || known.has(key)) continue;
    known.add(key);
    room -= 1;
    const { error: failed } = await db.from("strompulse_news")
      .update({ emergency_kind: e!.kind, emergency_place: e!.place, emergency_at: new Date().toISOString() }).eq("id", n.id);
    if (failed) throw failed;
    const a = ALERT[e!.kind];
    const sent = !EMERGENCY_PUSHES ? 0 : await pushToEveryone(db, `${a.emoji} ${a.title} • ${e!.place}`, n.title.slice(0, 178), { type: "news_emergency", newsId: n.id, kind: e!.kind, place: e!.place, createdAt: new Date().toISOString() });
    alerts.push({ kind: e!.kind, place: e!.place, title: n.title, sent });
  }
  return alerts;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  const db = createClient(Deno.env.get("SUPABASE_URL")!, serverKey(), { auth: { persistSession: false } });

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

  // Google News refuses many searches at once (429), so those go one after another; outlets go together
  const isGoogle = (f: { url: string }) => f.url.includes("news.google.com");
  const readFeed = async (f: (typeof FEEDS)[number]) => {
    try {
      const res = await fetch(f.url, { headers: { "User-Agent": "StrompulseNewsBot/1.0 (+https://strompulse.com)" } });
      if (!res.ok) { errors.push(`${f.url} → ${res.status}`); return; }
      for (const it of parseFeed(await res.text(), f.source)) {
        if (Date.parse(it.published) < maxAge) continue;
        const text = `${it.title} ${it.summary}`;
        const emergency = detectEmergency(it.title, it.summary);
        // Foreign stories from a Nigeria search are skipped; everything Nigerian is kept
        if (!f.source && FOREIGN.test(it.title) && !/\bnigeria(n|ns)?\b/i.test(it.title)) continue;
        const category: Category | null =
          (emergency ? (emergency.kind === "attack" ? "security" : "safety") : null) ??
          f.category ?? classify(text) ?? (f.source ? OUTLET_DEFAULT : null);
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
          region: emergency?.place ?? regionOf(text),
          published_at: it.published,
        });
      }
    } catch (e) {
      errors.push(`${f.url} → ${String((e as any)?.message || e)}`);
    }
  };
  await Promise.all([
    Promise.all(FEEDS.filter((f) => !isGoogle(f)).map(readFeed)),
    (async () => {
      for (const f of FEEDS.filter(isGoogle)) {
        await readFeed(f);
        await new Promise((r) => setTimeout(r, 700));
      }
    })(),
  ]);

  // Fresh emergencies always get in first, then every topic gets its turn (so sports, music, politics… all
  // show up, not only one busy topic), Oyo / Ibadan stories first, then newest. At most 60 per run.
  const urgent = (r: any) => Number(Date.now() - Date.parse(r.published_at) < FRESH_MS && !!detectEmergency(r.title, r.summary || ""));
  const ordered = [...found.values()]
    .sort((a, b) => urgent(b) - urgent(a) || Number(b.region === "Oyo") - Number(a.region === "Oyo") || Date.parse(b.published_at) - Date.parse(a.published_at));
  const byTopic = new Map<string, any[]>();
  ordered.forEach((r) => byTopic.set(r.category, [...(byTopic.get(r.category) || []), r]));
  const rows: any[] = ordered.filter((r) => urgent(r));
  for (let round = 0; rows.length < 60 && round < 25; round++) {
    let added = false;
    for (const list of byTopic.values()) {
      const r = list[round];
      if (r && !rows.includes(r)) { rows.push(r); added = true; }
      if (rows.length >= 60) break;
    }
    if (!added) break;
  }

  let inserted = 0;
  let alerts: any[] = [];
  if (rows.length) {
    const { data, error } = await db.from("strompulse_news").upsert(rows, { onConflict: "source_url", ignoreDuplicates: true }).select("id, title, summary, published_at");
    if (error) errors.push(`insert → ${error.message}`);
    inserted = data?.length ?? 0;
    try { alerts = await alertEmergencies(db, data || []); } catch (e) { errors.push(`alerts → ${String((e as any)?.message || e)}`); }
  }
  // Video news for Stromreels (never sends alerts)
  let videos = 0;
  try {
    const v = await collectVideos();
    errors.push(...v.errors);
    if (v.rows.length) {
      const { data, error } = await db.from("strompulse_news").upsert(v.rows, { onConflict: "source_url", ignoreDuplicates: true }).select("id");
      if (error) errors.push(`videos → ${error.message}`);
      videos = data?.length ?? 0;
    }
  } catch (e) {
    errors.push(`videos → ${String((e as any)?.message || e)}`);
  }
  // Keep the table small: drop anything older than 14 days
  await db.from("strompulse_news").delete().lt("published_at", new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString());

  return json({ ok: true, matched: rows.length, inserted, videos, alerts, errors });
});

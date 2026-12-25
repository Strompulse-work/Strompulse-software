# Strompulse: website brief for the landing page

**Read this whole file before writing any code.** It replaces any placeholder text, names, features or contact details you used earlier. Where this file says **[FILL IN]**, leave a clearly marked placeholder and list it for me at the end. Don't invent it.

Logo and image files come with this brief (see section 9). Put them in `/public`.

---

## 1. What Strompulse is (in one breath)

**Strompulse** is a Nigerian mobile app for **iPhone and Android**. It tells you **if there is electricity (light) right now** at home, in your area or anywhere in your city. It also keeps you **safe**: one-tap SOS, live journey sharing and nearby help. And it connects you with your **community**: city news, short videos (Stromreels), 24-hour moments (Stromoments) and chats.

- **Tagline in the app:** "Electricity, safety and news for your city."
- **Suggested hero headline:** "Know when the light is on. Stay safe. Stay connected."
- **Alternative headlines:**
  - "NEPA brought light? Strompulse knows first."
  - "Light. Safety. Community. One app."
  - "Your city's pulse, live."
- **Closing line used in our promo video:** "That's Strompulse. Light · Safety · Community".
- **Company:** Strompulse Limited. Built in and for Nigeria; it started in **Ibadan**.
- **Audience:** Nigerians in cities who deal with unstable power, who want to feel safe moving around, and who want local news and community. Mostly young adults and families, plus shop and office owners. Mobile-first: most visitors will be on Android phones with average data, so the site must be **fast and light**.

## 2. Features (use these for the feature sections; keep the names exactly)

### A. Live Electricity ("Is there light?")
- **Live electricity status** for your home and your area: ON or OFF, updated in real time.
- **Search any area or estate** (e.g. "Bodija Market"), see whether it has power now, and pin places you care about.
- **Today's uptime %, current streak** (e.g. "6h 20m on") and a **stability** rating.
- **Power insights:** hours of power received per day and week, and trends.
- **Instant alerts:** a push notification the moment power goes off and the moment "💡 Power is back at home".
- **City coverage map** of Strompulse coverage areas. Show an **abstract or stylised map only. Never show real device or sensor locations.**

### B. Personal Strompulse Device (for "Stromers")
- A small white **plug-in device**, glowing with a soft blue light ring and carrying the Strompulse "S" (image provided).
- **Plug into any socket and connect in 60 seconds.**
- Gives you **your own private power dashboard**:
  - know the exact second your power goes off;
  - get alerted the moment electricity comes back;
  - track hours of power per day or week;
  - estimate spending based on real uptime data;
  - check your other places remotely without phone calls.
- **Use cases:** your home ("Monitor your personal residence 24/7"), your shop or office ("Keep track of power at your workspace"), your parents' house ("Ensure your loved ones always have power").
- **Price: ₦50,000** (one-off). CTA: "Request a device". Buyers are called **Stromers**.
- Requests currently go through **WhatsApp or email**. Use links **[FILL IN: WhatsApp number]** and **[FILL IN: contact email]**.

### C. Safety (Security tab)
- **One-tap SOS:** one press with an "Are you sure?" check. It sends your **exact live location** to your emergency contacts by push and SMS, and a red "SOS live location is on" banner shows. It ends with "I'm safe — stop sharing".
- **Share My Journey:** pick a destination, and your trusted people watch your trip live with an arrival time until you arrive safely (green banner).
- **Nearby Help:** the 3 closest police stations, hospitals and pharmacies, with directions.
- **Safety tools:**
  - call your estate security, vigilante or trusted contact in one tap;
  - copy your live location link;
  - flashlight;
  - fake incoming call ("your phone will ring in 3 seconds");
  - automatic daily location sharing;
  - **safety groups** (family, work) to share journeys and SOS with a whole group;
  - safety tips.
- **Emergency contacts:** pick from your phone. The app shows which contacts are already "On Strompulse".
- Security extras: Face ID or fingerprint lock.

### D. Information: News + Stromreels
- **Strompulse News:** a news feed covering every topic happening in Nigeria and in your city.
- **Stromreels:** short vertical videos (TikTok-style), with like, comment, repost and save, and a **"Message" button to chat with the creator**. When someone you know reposts, it shows up for you. Pull down to refresh for a fresh set.
- **Community:** join your city's community, see posts and trending stories, and browse other cities' communities.

### E. Chats + Stromoments
- **Chats:** one-to-one and group chats, voice notes, photos, and WhatsApp-style online status.
- **Stromoments:** 24-hour photo or video (up to 20 s) stories with gradient rings, shown at the top of Chats.

### F. Notifications
- Power on/off alerts, SOS alerts, journey updates, likes, comments and messages, all in one place. They clear automatically after 8 weeks.

### G. Sign-in and trust
- Sign up with **email** (codes by email), **Google** or **Apple**.
- Privacy-first: location is only used for live electricity, safety and nearby help. Emergency contacts only receive alerts the user sends.
- **Free** for everyone; the personal device is the paid extra.

## 3. App download (App Store + Google Play)

The app is **not live in the stores yet** (it is in TestFlight testing).
- Show **official "Download on the App Store" and "Get it on Google Play" badges**, using the official badge artwork from Apple and Google.
- Make **one config constant** for the links, with a **"Coming soon" state** I can switch off:
  - iOS (will work once published): `https://apps.apple.com/app/id6817258333`
  - Android (will work once published): `https://play.google.com/store/apps/details?id=com.strompulse.app`
- iOS bundle ID / Android package: `com.strompulse.app`.
- Nice to have: a QR code next to the badges on desktop, pointing to a `/download` route that redirects to the right store by device.
- Add an optional "Join the waitlist / get notified" email field (front-end only for now; leave a TODO for the backend).

## 4. Brand

### Logo
- `strompulse-logo.png`: a **deep forest-green "S"** whose middle is a **pulse/heartbeat line ending in an upward arrow**. It means "the pulse of power". It sits on a transparent background.
- **Logo green ≈ `#1F4D2B`.** Use it for the logo and for very dark sections if you like.
- Wordmark: "Strompulse" (capital S, rest lowercase; **never "StromPulse"**). It's set in a bold geometric sans (in the app: **Sora Bold**).
- The device artwork uses a calligraphic "S" variant; that's fine on the device image only.
- Also make an **animated logo**: the pulse line "draws" itself (SVG stroke-dashoffset) and the arrow shoots up. Use it in the hero and loader. Make the SVG by tracing the PNG shape closely, or keep the PNG and animate a separate pulse-line SVG over it.

### Colours (from the app's "Fresh" theme)

| Token | Hex | Use |
|---|---|---|
| Strompulse Green (primary) | `#10BE7E` | buttons, highlights, ON states |
| Green gradient | `#22CC8A → #0B9F68` | primary buttons, active icons, glows |
| Green text on light | `#079A63` | links and green text on cream/white |
| Green soft | `#DAF6EA` | chips, soft backgrounds |
| Logo / deep green | `#1F4D2B` | logo, dark hero or footer |
| Cream page | `#F1F0EB` | main light background |
| Card | `#FFFFFF` | cards |
| Ink | `#1A1C1B` | headings and body text |
| Sub text | `#8B8984` | secondary text |
| Line | `#E8E5DE` | borders and dividers |
| Dark page | `#0E110F` | dark sections / dark mode |
| Dark card | `#171C19` | cards on dark |
| Bright green on dark | `#3BE0A8` | green text on dark |
| Danger / SOS red | `#EF4444` (soft `#FDE7E7`) | SOS section accents only |
| Warning amber | `#F59E0B` | small accents |
| Device glow blue | `#6C7BFF`-ish | only around the device image |

The vibe is a **warm cream background, big bold type, soft rounded white cards (radius 20–28 px), green pill buttons and soft shadows** (`0 8px 18px rgba(91,84,70,0.08)`). Contrast it with **one or two dark sections** (`#0E110F`) with green glows.

### Typography
- **DM Sans** (Google Fonts; weights 400 / 500 / 700) for everything. **Sora** (700–800) for big headlines and the wordmark. Use `next/font/google`.
- Headlines are big and tight: hero 56–88 px on desktop and 40–48 px on mobile, letter-spacing −0.02 to −0.03em.

### Icons
- **Phosphor Icons** (`@phosphor-icons/react`), "fill" or "duotone", the same set as the app. Examples: Lightning, ShieldCheck, Siren, Path, MapPin, Newspaper, PlayCircle, ChatsCircle, Bell, Plug, FirstAid.

### Voice
- Friendly, confident and Nigerian. Short sentences. Light Nigerian flavour is welcome ("NEPA has brought light", "Light don come 💡"), but keep it professional. No jargon.

## 5. Page structure (single landing page, `app/page.tsx`)

1. **Sticky glass navbar** (blur, cream at 70%). It holds the logo and wordmark; links to Features, Safety, Device, Community and FAQ; and a green "Get the app" pill. On mobile, a hamburger opens an animated full-screen menu.
2. **Hero.**
   - Left: the headline, a sub-line ("Live electricity status, one-tap SOS, journey sharing, city news and chats — built for Nigeria."), the store badges and a "Request a device" secondary button.
   - Right: a **3D-tilted phone mockup**. The screen inside is built in HTML/CSS: the Electricity screen with a big "Power is ON" card, today's 94% and a 6h 20m streak.
   - Floating chips orbit the phone: "💡 Power is back at home", "SOS sent to 3 contacts", "Bodija Market · ON".
   - Background: a soft animated green radial glow and a faint moving **pulse line** across the hero.
3. **Trust / stats strip** with animated count-ups. Stats are **[FILL IN real numbers]**; until then use clearly marked placeholders like "Live in Ibadan", "24/7 monitoring", "1-tap SOS", "Free to use".
4. **"Is there light?" section (electricity).**
   - Scroll-driven: as the user scrolls, the phone screen switches between ON and OFF and the area search, and a light bulb glows on.
   - Show the uptime chart (animated bars) and the alert notification sliding in.
5. **Safety section** (dark background).
   - The SOS button pulses red (a ring ripple). On scroll or click, the "Are you sure?" modal plays, then the red banner.
   - A journey card has a route line drawing live and a countdown arrival time.
   - Nearby help cards: police, hospital, pharmacy.
6. **Personal Device section (Stromers).**
   - The device image floats with a blue glow and a parallax tilt that follows the mouse.
   - 5 benefit bullets with icons and the **₦50,000** price.
   - "Request a device" CTA (WhatsApp / email).
   - A "Plug in → connect in 60 s → get alerts" 3-step animated timeline.
7. **News + Stromreels section.**
   - A horizontal auto-scrolling carousel of vertical reel cards (use the gradient placeholders or provided images), with heart-pop and repost-chip micro-animations.
   - Copy: "Watch what's happening in Nigeria".
8. **Chats + Stromoments section:** a chat list mockup with animated gradient story rings.
9. **"How it works":** 3 steps. 1) Download. 2) Pick your city and add your home. 3) Get live light alerts and stay safe.
10. **Testimonials:** marquee cards. Clearly mark them as placeholders **[FILL IN real quotes]**; don't present fake ones as real.
11. **FAQ** (accordion; draft answers from this brief):
    - Is Strompulse free?
    - Which cities are covered?
    - How does SOS work?
    - Do my contacts need the app?
    - What does the device do and cost?
    - Is my location private?
12. **Final CTA** (big dark-green section): "That's Strompulse." / "Light · Safety · Community", with store badges and a QR code.
13. **Footer:**
    - logo, short description, links;
    - socials **[FILL IN]**;
    - contact **[FILL IN email + WhatsApp]**;
    - legal links (Privacy Policy, Terms, and **Impressum**, since we also operate from Germany; make `/privacy`, `/terms` and `/impressum` pages with placeholder text marked **[FILL IN]**);
    - © Strompulse Limited.

## 6. Motion and "very modern" requirements

- Use **Framer Motion** (`motion`) for reveals, layout and gestures. Use **Lenis** for smooth scrolling. GSAP ScrollTrigger is optional, only if needed for pinned scroll scenes.
- Sections reveal with fade, slide up and a slight blur-to-sharp effect, with a stagger on children.
- **Pinned, scroll-driven phone scenes:** the phone stays fixed while the screens inside change as you scroll (electricity, then SOS, then journey, then reels, then chats).
- **Magnetic buttons** and hover lift on cards. Add a subtle **cursor glow** that follows the mouse on desktop only.
- An **animated SVG pulse line** runs through the page as a visual thread. It draws as you scroll.
- Number count-ups, marquee testimonials and an animated gradient-border shine on the primary CTA.
- **3D tilt** on the phone and device images, following the mouse on desktop and gentle idle float on mobile.
- Respect **`prefers-reduced-motion`**: turn off the heavy motion and keep it simple.
- **Performance:**
  - Lighthouse 90+ on mobile.
  - Use `next/image`; build mockups in HTML/CSS rather than heavy images.
  - Lazy-load below the fold; keep the JS bundle lean.
  - No autoplaying heavy videos on mobile data.
- **Accessibility:** good contrast, alt text, keyboard focus states, semantic headings.

## 7. Tech setup

- **Next.js (App Router) + TypeScript + Tailwind CSS.** Put the colours above in the Tailwind theme as tokens: `green`, `green-deep`, `cream`, `ink`, `sub`, `line`, `sos`.
- `framer-motion` (or `motion`), `lenis`, `@phosphor-icons/react`, `next/font` (DM Sans + Sora), `qrcode.react` for the QR code.
- **SEO:**
  - full metadata (title "Strompulse — Live electricity, safety & community for Nigeria", description, keywords: electricity Nigeria, NEPA light status, power outage alert, SOS app Nigeria, Ibadan);
  - Open Graph and Twitter image (generate with `next/og` using the logo + green gradient);
  - favicon / app icons from the logo;
  - `sitemap.ts`, `robots.ts`;
  - JSON-LD `MobileApplication` schema.
- Make it **deploy-ready for Vercel**. No secrets in the code. Any keys go in `.env.local` (git-ignored) with a `.env.example`.
- Keep content (features, FAQ, links, prices) in one `content.ts` file so I can edit text without touching components.

## 8. Do NOT

- Don't use fake contact emails, fake phone numbers, fake testimonials presented as real, or made-up user numbers. Use clearly marked **[FILL IN]** placeholders.
- **Don't show real device or sensor locations** or any real map with pins on actual installation spots. Use abstract map art only.
- Don't write "StromPulse"; it's **Strompulse**.
- Don't invent features that are not in this brief: no follow feature, no payments inside the app, no other countries yet.
- Don't add any API keys to the code.

## 9. Files included with this brief

| File | What it is |
|---|---|
| `strompulse-logo.png` | Main logo: green "S" with pulse line and arrow, 500×500, transparent |
| `strompulse-device.jpg` | Personal Strompulse plug-in device product shot (white with blue glow) |
| `app-icon.png` | App icon as used on phones |
| `notification-icon.png` | Small mono icon (can be the favicon base) |
| `welcome-bg.png` | App welcome-screen background (mood reference) |
| `grid-1.jpg`, `grid-2.jpg`, `grid-3.png` | Power-grid / city mood images from the app (optional hero or section backgrounds) |
| `ibadan.jpg` | Ibadan city image (optional, for "Live in Ibadan") |
| `Strompulse-app-tour.mp4` | 74 s vertical app tour (optional: use it muted in a phone frame in the hero, lazy-loaded, desktop only, with a poster image) |

## 10. When you're done

1. Run it locally (`npm run dev`) and make sure there are no errors or warnings in the build (`npm run build`).
2. Check it on a mobile width (375 px) and on desktop.
3. Give me a list of every **[FILL IN]** you left, so I can send you the real details.

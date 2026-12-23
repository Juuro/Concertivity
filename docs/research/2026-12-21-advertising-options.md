# Research: Advertising options beyond Google (web + native apps)

- **Issue:** #195 "Research advertising options?" (not modified by this research)
- **Date:** 2026-12-21 (all "accessed" dates below = 2026-12-21)
- **Status:** Research only. No code, issue, or privacy-policy changes made.
- **Owner answers:** native iOS + Android app planned; non-tracking / consent-free ads are *not* a hard requirement, but get as close as possible.

> **Interpretation.** The issue asks "other providers than Google Ads?". Google Ads is the *buy* side (paying to advertise Concertivity). The question most likely means the *sell/publisher* side: **showing ads inside Concertivity to earn money** (Google AdSense on web / AdMob in apps are the Google equivalents). This document focuses on monetization; buy-side is covered in one short section. If the owner actually meant buying ads, §9 is the relevant part.

Legend: **[F]** = fact with primary source. **[J]** = my judgment/inference. **[U]** = unverified or secondary.

---

## 1. TL;DR and recommendation

1. **There is no meaningful "consent-free" third-party ad network for a small music/concert audience.** The truly cookieless contextual networks (EthicalAds, Carbon) are developer/designer-focused, website-only, and need roughly 50k+ page views/month [F]. Everything app-side (AdMob, AppLovin, Unity/LevelPlay, Meta Audience Network) is built on device identifiers and in the EEA needs a consent flow [F].
2. **Closest-to-ideal for this product is first-party: house ads / direct sponsorship (venues, promoters, labels, festivals) served from our own stack plus ticketing affiliate links.** No third-party scripts, no device storage/access, no personal data → no consent banner needed for the ad itself [J, based on §3]. Revenue is small but proportionate to a niche app.
3. **Realistic revenue is low.** EthicalAds quotes ~**$2.50 CPM** (≈$250/month per 100k page views, my arithmetic) [F, §2]. Mediavine requires **$5,000 annual ad revenue** (or Journey: ≥5,000 sessions/month, DE/FR/NL etc. eligible) [F]. Raptive's floor is **25,000 monthly page views** with ≥50% traffic from US/CA/UK/AU/NZ for sites under 100k [F, secondary-ish: Raptive blog via search; see §11]. Concertivity's German/EU audience would fail Raptive's geography test unless the US/UK share is high [J].
4. **Higher-yield, higher-cost path (later, only if traffic justifies it):** managed/mediated network with a certified CMP (Google UMP / IAB TCF) in web + apps, **ads on free tier only, ad-free via Paddle subscription** [J].
5. **Before any ads: licence check.** Concertivity already uses Setlist.fm, Ticketmaster Discovery API, Last.fm, MusicBrainz. Setlist.fm's API is **non-commercial only** and "if the primary purpose of your application is to derive revenue, it is considered commercial" [F]; Ticketmaster's API terms bar deriving revenue from the API except as stated elsewhere [F]; Spotify bars passing data to ad networks [F]. Ads can put existing data integrations out of licence (§5.4). This is the biggest hidden blocker.

**Suggested stages** (details in §8):
- **Stage 0 (now, no ads):** resolve API licence issues; decide free-vs-paid scope; keep Paddle tier as the primary revenue path.
- **Stage 1:** curated house ads/sponsorship + ticketing affiliate links (web, later app), no third-party ad scripts.
- **Stage 2 (if >~50k monthly sessions and owner accepts a consent flow):** contextual/privacy-first network where audience fits (BuySellAds/Carbon only if accepted for music; otherwise skip), else Google AdSense/AdMob with a certified CMP, *free tier only*.
- **Stage 3 (apps):** ship apps ad-free for paid tier; on free tier use AdMob (UMP) or AppLovin MAX if/when scale warrants. Handle ATT + privacy labels.

---

## 2. Comparison table

"Consent-free in EU?" = my assessment under ePrivacy Art. 5(3)/§25 TDDDG (see §3), not a regulator's ruling. All rows [J] on that column unless noted.

| Option | Type / model | Eligibility (primary source) | Tracking / cookies (as stated) | Consent-free EU? | Web | iOS | Android |
|---|---|---|---|---|---|---|---|
| **House ads / direct sponsorship** (venues, promoters, labels) | Flat fee / CPM / sponsorship, self-managed | None | None if self-served & no 3rd-party scripts | **Yes**, if no unique IDs/storage | Yes | Yes | Yes |
| **Ticketing affiliates** (Ticketmaster via Impact, Eventim via Awin) | CPA / commission on sales | TM: apply via Impact, no listed criteria, "exceptions depending on audience and business category" [F]; Eventim DE: Awin, valid imprint required [F] | Click-tracking wrapped links via network (cookies set by network/target after click) [F re: tracking links; J on cookie timing] | **Grey zone** (§3.4); typically destination-side consent | Yes | Yes (links out) | Yes (links out) |
| **EthicalAds** | CPM, 70% publisher share [F] | Invite-only, developer-focused sites, "50k+ pageviews/month" [F]; $50 min payout [F]; website only (page doesn't address apps) | "no tracking required"; no identifying cookies for non-logged-in viewers; IP logs deleted ≤10 days; no local storage [F, own claims] | **Probably** (they claim; unverified by regulator) | Yes | No | No |
| **Carbon Ads (BuySellAds)** | Network, dev/design audience | Application; audience dev/design/founders; excludes 20+ non-English countries by default [F] | BuySellAds says "contextual, cookieless" [F]; but Carbon's own privacy policy says services "may employ cookies" for non-PII ad selection [F] → **contradictory** | **No/unclear** | Yes | No | No |
| **BuySellAds** (marketplace) | Direct buys / sponsorships | No minimum stated; form tiers start "<100k users" [F]; publication types: website, newsletter, podcast [F] | Marketplace; depends on ad | Depends | Yes | No | No |
| **Kevel** (ad-server API) | Build-your-own ad server; quote-based | Contact sales; no public price [F: site shows "Book a call"] | Processor for your first-party data [F] | Depends on how *you* configure | Yes | Yes (API) | Yes (API) |
| **Google AdSense** (web) | Rev share ~68% (Google Ads demand) / 80% (AdSense for Content) [F] | Original content, 18+, source access [F]; no stated traffic minimum [F] | Cookies/IDs; EEA/UK/CH needs Google-certified CMP w/ TCF for personalised ads [F] | **No** | Yes | – | – |
| **Google AdMob** (apps) | Rev share via AdMob/Google demand | App store listing | Ad ID; UMP SDK consent; "Limited Ads" only without consent in EEA/UK [F] | **No** | – | Yes | Yes |
| **Mediavine** | Managed network, rev share (not on fetched page) | $5,000 annual ad revenue; original content; clean human traffic [F]. Journey: ≥5,000 sessions/mo from US/UK/CA/AU/DE/FR/NL, domain ≥4 months [F] | Full programmatic stack; needs CMP | **No** | Yes | – | – |
| **Raptive** | Managed network | ≥25,000 monthly page views (Oct 2025 change); ≥50% traffic from US/CA/UK/AU/NZ under 100k PV [F via Raptive blog/help, fetched through search snippets: see §11] | Programmatic | **No** | Yes | – | – |
| **Ezoic** | Managed/AI optimization | **Not verified** (page 404) | Programmatic | No | Yes | – | – |
| **Meta Audience Network** | Mobile-app ads only (web removed 2020) [F] | Apps on Apple App Store/Google Play only; ownership verification; privacy policy required [F] | Meta/ATT-dependent; policy page doesn't discuss ATT/consent [F] | **No** | – | Yes | Yes |
| **AppLovin MAX** (mediation) | Mediation + bidding | SDK; docs cover UMP/ATT flow [F] | IDs; UMP/CMP or own consent flags required [F] | **No** | – | Yes | Yes |
| **Unity LevelPlay / ironSource** (mediation) | Mediation | SDK; docs: obtain consent *before* initializing SDK [F] | Device IDs; legit. interest claimed for some contextual uses [F] | **No** | – | Yes | Yes |
| **Amazon Associates DE** | Affiliate commission | Terms: imprint-like notice, compliance; thresholds not on fetched page [F] | Amazon monitors partner-link traffic; cookies [F] | Grey zone (as affiliate) | Yes | Link-out | Link-out |
| **Songkick / Bandsintown / Spotify** | Data APIs, *not* ad programmes (see §5.4) | Songkick: paid partnership licence, no hobbyist [F]; Bandsintown: app ID, written consent [U-secondary]; Spotify: private-use licence, bans ad-network transfers [F] | – | – | – | – | – |

**Providers I could not verify as currently open:** Ezoic requirements page returned 404 [no data]; Kevel pricing page 404 (no public pricing); Bandsintown API terms (403/404; only secondary snippets); Eventim partner page timed out (details taken from search snippet quoting the page: Awin, imprint requirement) → treat as **[U]**.

---

## 3. Legal / privacy framework

### 3.1 What triggers consent
- **ePrivacy Directive Art. 5(3)** (cited via EDPB footnote 4): storing/accessing information on a user's terminal equipment needs consent, except "technical storage or access for the sole purpose of carrying out the transmission of a communication… or as strictly necessary in order for the provider of an information society service explicitly requested by the subscriber or user to provide the service." [F] EDPB Guidelines 2/2023 v2.0 (16 Oct 2024), p.6 fn.4 — <https://www.edpb.europa.eu/system/files/2024-10/edpb_guidelines_202302_technical_scope_art_53_eprivacydirective_v2_en_0.pdf>. (EUR-Lex returned an empty/202 response to automated fetch, so the primary Directive text itself was not directly retrieved.)
- **Germany § 25 TDDDG** (formerly TTDSG, renamed 14 May 2024 [F: confirmed via search of DSK doc; see §11]): Abs. 1 consent required for storage/access on end device; Abs. 2 Nr. 2 exception only where "unbedingt erforderlich", so the provider can deliver a service the user expressly requested [F] — <https://www.gesetze-im-internet.de/ttdsg/__25.html>.
- **EDPB 2/2023 scope** [F]: tracking pixels/URLs (§3.1), IP-only tracking (§3.3, ¶54-55: Art. 5(3) applies when the IP originates from the terminal), and **unique identifiers on websites or mobile apps** (¶63: "a 'gaining of access' is taking place and Article 5(3) ePD applies") — same PDF. SDKs instructing a device to send data are expressly in scope (¶ around fn.21). Consequence: **mobile apps are covered by the same rule** [J, from ¶63 and SDK discussion].
- **GDPR** applies on top for any personal data (IP address, ad ID, profile). Consent for personalised ads (Art. 6(1)(a)).
- **DSA Art. 26** [secondary text: eu-digital-services-act.com, Art. 26(1),(3); EUR-Lex not fetchable]: "providers of online platforms that present advertisements" must label ads in real time per ad (who, on whose behalf, who paid, targeting parameters) and must not target using GDPR Art. 9 special categories. **Art. 19(1)** exempts micro/small enterprises from that Section (Art. 24(3) excepted) [F-secondary]. Whether Concertivity is an "online platform" (public user content) is a legal question; if it is, a micro/small operator is likely exempt [J]. Art. 26(3) is a good design rule regardless (no sensitive-data targeting; note music taste/religion/politics proxies).

### 3.2 What genuinely counts as consent-free? [J]
An ad can be shown without consent if **all** hold:
1. No cookie / localStorage / fingerprint / SDK-held ID is set or read on the device for the ad (Art. 5(3)/§25).
2. No personal data processed for ad purposes beyond what GDPR permits under legitimate interest (e.g. no cross-site profile; no IP→profile storage; IP only for transient geo-routing).
3. Ad served from your origin or a processor acting only for you; impression/click counting is aggregate and server-side.
4. Targeting is by page content/context (artist, city, venue), not user behaviour.
5. Outbound links carry no per-user identifier (EDPB treats tracking info added to URLs as Art. 5(3)-relevant when it enables tracking — §3.1 of the guideline).

Third-party ad scripts or SDKs fail (1) by default [J]; EthicalAds claims to pass (no cookies, no local storage, geo/content targeting only, IP logs ≤10 days) but this is the provider's own claim [F].

### 3.3 Google consent requirement (EEA/UK/CH)
- Publishers using AdSense/Ad Manager/AdMob must use a **Google-certified CMP integrated with IAB TCF** for personalised ads; only traffic from a certified CMP is eligible for personalised ads; non-certified CMP traffic may still get non-personalised/limited ads; effective 16 Jan 2024 (EEA/UK), 31 Jul 2024 (CH). Google says it "does not check CMPs for full compliance with the TCF or applicable privacy laws." [F] <https://support.google.com/adsense/answer/13554116>
- Google EU User Consent Policy: consent for cookies/local storage "where legally required" and for personal data used for ad personalisation; keep consent records; allow revocation [F] <https://www.google.com/about/company/user-consent-policy/>.
- AdMob/UMP: ad requests blocked until `requestConsentInfoUpdate()`; without consent "only Limited Ads will be eligible to serve on EEA and UK traffic" [F] <https://developers.google.com/admob/android/privacy>, <https://developers.google.com/admob/android/privacy/gdpr>.
- **Implication for this repo:** the existing custom banner (PostHog/Paddle `localStorage` consent) is **not** a certified TCF CMP [J]. Using Google ads means adding a certified CMP (or Google's own consent messaging), not extending the existing banner [J].

### 3.4 Affiliate links: grey zone [J]
A plain `<a href>` to a ticket page that the user clicks sets nothing on our site. Network tracking links (Impact/Awin) redirect through the network's domain, which sets its own cookie when the user clicks; the consent obligation then sits with the network/destination, not with a page-load on Concertivity. But EDPB 2/2023 §3.1 says tracking identifiers added to URLs/pixels can themselves be Art. 5(3)-relevant [F]. A publisher-level ID (same for every visitor) is not a per-user identifier [J]. **Recommend a German privacy-lawyer opinion before launch**; at minimum disclose affiliate links and mark them as ads ("Anzeige"/"Werbung") [J].

### 3.5 Apple
- **ATT**: "you need to receive the user's permission through the ATT framework in order to track them or access their device's advertising identifier" [F] <https://developer.apple.com/app-store/user-privacy-and-data-use/>. Not tracking: on-device-only linking, fraud/security data broker use [F].
- **Privacy labels**: data an ad SDK collects must be declared; "Third-Party Advertising" purpose covers displaying third-party ads; optional disclosure not available for such data [F] <https://developer.apple.com/app-store/app-privacy-details/>.
- **Guidelines** [F] <https://developer.apple.com/app-store/review/guidelines/>: 2.5.18 (ads only in main binary; user must see targeting info; no targeted ads from sensitive/kids data; interstitials must be dismissible; must provide a way to report inappropriate ads); 5.1.2 (explicit ATT permission to track; may not require tracking to use the app); Kids Category: no third-party ads/analytics except limited contextual cases.
- **Practical**: contextual-only/house ads in the app avoid ATT entirely [J].

### 3.6 Google Play
- Data safety form: ad SDK data must be declared; "Advertising or marketing" purpose; sharing with advertising partners counts as sharing; builds-profiles SDKs are not service providers [F] <https://support.google.com/googleplay/android-developer/answer/10787469>.
- Advertising ID: apps targeting Android 13+ must declare `AD_ID`; use ad ID for ads, App Set ID for analytics [F] <https://support.google.com/googleplay/android-developer/answer/6048248>. Apps with no ad SDK need not use it [J].
- Families policy: not verified (fetch returned wrong page). Only relevant if the app targets children, which it should not [J].

---

## 4. Technical impact on this repo

Grounded in `proxy.ts`, `src/lib/posthog-consent.ts`, `src/lib/paddle-consent.ts`, `src/components/PostHogConsentBanner/`, `app/privacy/page.tsx`.

### 4.1 Current state [F, from repo]
- CSP built in `proxy.ts` (`buildCsp`): `script-src 'self' 'nonce-…' 'strict-dynamic'` + Paddle CDN; `frame-src` Paddle checkout; `connect-src` Sentry/openfreemap/Paddle/PostHog; `img-src` includes wikimedia, github avatars, openfreemap, Paddle.
- Consent modules: `localStorage` keys `concerts_posthog_consent_v1` and `concertivity_paddle_consent_v1`, each with a custom event; single banner component `PostHogConsentBanner`.
- Privacy policy §9 states legal basis consent "(§ 25 TTDSG)" — **should be updated to "TDDDG"** whatever else changes (§3.1).

### 4.2 CSP changes by option [J]
| Option | script-src | frame-src | img-src | connect-src | Notes |
|---|---|---|---|---|---|
| House ads (self-hosted images/HTML) | none | none | `'self'` (+ CDN if used) | none | `next/image`; zero CSP work |
| Affiliate links | none | none | none (no pixels!) | none | Do **not** include network tracking pixels |
| EthicalAds / Carbon script | provider script origin (nonce'd loader, or rely on `strict-dynamic` from a nonce'd script) | none | provider image CDN | provider API origin | One ad slot; static height to avoid CLS |
| Google AdSense | `pagead2.googlesyndication.com`, `*.googlesyndication.com`, etc. (long, changing list) | `googleads.g.doubleclick.net`, `*.googlesyndication.com`, `tpc.googlesyndication.com` | `https:` wide | several | Google publishes the required CSP list; verify at implementation time; wide `https:` img-src weakens the CSP |
| Programmatic network | many dynamic origins | many | `https:` | many | Dynamic ads fight a strict CSP; an operational cost |

- **strict-dynamic**: a nonce'd bootstrap script may load further scripts without host allowlists (host entries are ignored under `strict-dynamic` in CSP3 browsers) [J]; ad iframes still need `frame-src`/`child-src`. The loader needs the per-request nonce passed through Next (`x-nonce` header already set in `proxy.ts`).
- **CLS/performance**: reserve ad slot with fixed aspect-ratio/min-height in SCSS modules (no inline styles per CLAUDE.md); lazy-load below the fold; ads must not load before consent when consent is required. Protected, session-dependent pages stay `force-dynamic`; avoid ads on auth/settings/billing pages.

### 4.3 Consent integration [J]
- **House ads / affiliate links:** no change to the banner; add privacy-policy text and "Anzeige/Werbung" labels.
- **Any third-party ad script:** add an **"advertising" consent purpose**, gated like PostHog (`localStorage` state + event), or better a certified CMP if Google. The existing `*-consent.ts` pattern (two near-identical modules) suggests extracting one generic consent store before adding a third [J, small refactor].
- CLAUDE.md rule: "If a change introduces tracking/marketing cookies… flag that a GDPR/DSGVO cookie banner may be required." → any network except house ads triggers this flag.
- Add a feature flag (e.g. `ENABLE_ADS`) following existing `ENABLE_*` conventions [J].

### 4.4 Interplay with the Paddle tier and public profiles [J]
- **Free tier ads / paid tier ad-free** is the standard model and fits `Subscription` (`planKey`, status) already in Prisma. The ad component must be a server-decided slot (no ad script shipped to paying users).
- **Public profiles (opt-in)**: do **not** place third-party ads or trackers on `/u/…`-style public profile pages, or at least not context-targeted from the profile owner's concert data; profile owners opted in to *visibility*, not to being an ad context; this would sharpen DSA Art. 26 and GDPR concerns. House sponsor slots with fixed (not profile-derived) content are safe [J].
- **Targeting from user data** (concert history → ads) = profiling under GDPR; keep out. Contextual-by-page (artist/venue/city) is acceptable and consent-free if no device access [J].

---

## 5. Option details

### 5.1 Terminology: buy vs. sell
- **Buy side (acquire users):** Google Ads, Apple Search Ads, Meta Ads, Reddit/Spotify/Bandsintown artist-audience advertising etc. Apple/Google ad-attribution (SKAdNetwork/Privacy Sandbox) matters later for the apps. Out of scope beyond a note: for a niche concert app, owned channels (SEO, setlist/artist pages, newsletters) are likely cheaper [J].
- **Sell side (monetize):** everything below.

### 5.2 Privacy-first / contextual networks
- **EthicalAds** (Read the Docs): invite-only; developer audience (frontend, backend/Python, data science, AI, DevOps, security/privacy; form has "Other (explain in notes)"); "50k+ pageviews per month"; ~$2.50 CPM typical; **70% publisher share**; $50 minimum payout; one ad/page above the fold, never inside content; min 0.1% CTR; website-only [F] <https://www.ethicalads.io/publishers/>, <https://www.ethicalads.io/publisher-policy/>. Privacy: no identifying cookies for non-logged-in viewers; IP not generally stored, logs ≤10 days; targeting only by geography and page content; no cookie-like functionality [F, own policy] <https://www.ethicalads.io/privacy-policy/>. **Fit: poor** (audience mismatch, no app SDK) unless accepted under "Other".
- **Carbon Ads** (BuySellAds): operating since 2010, footer ©2026; developer/designer/founder audience; excludes 20+ non-English countries by default [F] <https://www.carbonads.net/>. Privacy policy says services "may employ cookies" for non-PII ad selection [F] <https://www.carbonads.net/privacy>, while BuySellAds describes the Carbon Network as "contextual, cookieless" [F] <https://www.buysellads.com/publishers> → **contradiction; do not assume consent-free.**
- **BuySellAds marketplace**: no minimum stated; publisher form lists website, newsletter, podcast; no app support mentioned [F] <https://www.buysellads.com/publishers>. Could be used for direct, music-industry sponsors if a music category exists [U].
- **Kevel**: API-based ad server (display/native, "in-app" format), processor model; no public pricing [F] <https://www.kevel.com/>. Gives infrastructure for **our own direct-sold, first-party ads across web + iOS + Android** with one backend. Probably over-engineered vs. a static sponsor table at our scale [J]; cost unknown.
- **Not verified / not found:** no other privacy-first music-vertical network was verified. I did not find a primary-source programme matching "music fans, EU, cookieless, apps". Open-source self-hosted ad servers exist but were not evaluated.

### 5.3 Mainstream / managed networks
- **Google AdSense**: no stated traffic minimum; 18+, original content, source access [F] <https://support.google.com/adsense/answer/9724>; 80% for AdSense for Content, ~68% when advertisers buy via Google Ads display [F] <https://support.google.com/adsense/answer/180195>. EEA/UK/CH: certified CMP (§3.3).
- **Mediavine**: **$5,000 annual ad revenue**, original content, clean human traffic, AdSense good standing; Journey tier ≥5,000 sessions/mo from US/UK/CA/AU/DE/FR/NL, domain ≥4 months [F] <https://www.mediavine.com/?p=6458>. Older Mediavine posts cite 50,000 sessions/month for the main tier [F via search]; the newer revenue criterion supersedes? **unclear → check current page** [U].
- **Raptive**: 25,000 monthly PV minimum since Oct 2025; ≥50% from US/CA/UK/AU/NZ below 100k PV, 40% above [F via Raptive blog/help snippets; direct help page returned 403] <https://help.raptive.com/hc/en-us/articles/360032840891-How-do-I-apply-to-Raptive>. EU-heavy traffic likely ineligible [J].
- **Ezoic**: not verified (404).
- **Amazon (ads/Associates)**: Associates DE is affiliate, not display: partner notice "Als Amazon-Partner verdiene ich an qualifizierten Verkäufen"; Amazon monitors traffic arriving via partner links [F] <https://partnernet.amazon.de/help/operating/agreement>. Amazon Publisher Services (header bidding) not researched.
- **Meta Audience Network**: apps only on App Store/Google Play; web/in-stream removed April 2020; privacy policy and app ownership verification required [F] <https://developers.facebook.com/docs/audience-network/optimization/best-practices/an-policy>. Tied to Meta's identity graph and ATT in practice [J]. Mediation partner under AdMob/MAX.
- **AppLovin MAX**: mediation with UMP/ATT flow; if you don't use UMP, MAX shows its own ATT prompt; third-party SDKs must be initialized after consent flow [F] <https://support.applovin.com/en/max/ios/overview/terms-and-privacy-policy-flow>.
- **Unity LevelPlay (ironSource)**: publishers must obtain consent *before* initialising the SDK; GDPR API moving to per-network consent in v9.4+ [F] <https://docs.unity.com/en-us/grow/levelplay/platform/legal-resources/ironsource-gdpr-compliance>.
- **Mediation in general**: one SDK that auctions across networks; helps revenue but multiplies SDKs/data flows (and Apple/Play disclosures). Only worthwhile at scale [J].

### 5.4 Direct sponsorship and house ads [J]
- Venue/promoter/label/festival sponsorship slots ("Presented by …"), city-page sponsors, "Support the artist" house promos, newsletters. Flat monthly fee or per-campaign. Needs: simple admin entity (sponsor, placement, dates), labelled "Anzeige", no tracking (count impressions server-side, clicks via plain link with fixed UTM tags).
- Also internal "house ads" to push the Paddle Superfan plan and the native apps; no third-party involvement. Cheapest to start; zero consent impact.
- Revenue unknowable without a traffic number; sponsorship demand in a niche depends on engagement and local concentration (e.g. a few German cities) [J].

### 5.5 Ticketing / music affiliates
- **Ticketmaster**: Global Affiliate Program on **Impact**; markets include Germany, Austria, Switzerland, France, Netherlands, UK etc.; applicants accepted into all markets "with some exceptions depending on audience and business category"; rates only in the market contract in Impact [F] <https://developer.ticketmaster.com/partners/distribution-partners/affiliate-sign-up>. Third-party listings give 0.8–1.6% per sale / 30-day cookie: **[U-secondary, may be stale]**. Ticketmaster API general terms prohibit deriving revenue from the API except as set out elsewhere; affiliate exception not confirmed on the fetched page [F] <https://developer.ticketmaster.com/support/terms-of-use/> → clarify with Ticketmaster before combining Discovery API data and monetised links.
- **Eventim DE**: partner programme through **Awin**; valid imprint required; monthly payouts [F per Eventim page via search snippet; direct fetch timed out] <https://www.eventim.de/campaign/eventim-partner/> → **[U]**; rate not found.
- **Songkick**: API access needs partnership agreement + licence fee; not approving hobbyist/educational projects; no affiliate programme on that page [F] <https://www.songkick.com/developer>.
- **Bandsintown**: API needs app ID and approval; use beyond permitted circumstances needs approval; ticket-link responses carry tracking params (`utm_medium=api`, `came_from`) [U-secondary snippets]. A 2014-era affiliate programme existed; current status unverified. Treat as unknown.
- **Spotify**: Developer Terms bar transferring Spotify data to "any ad network, ad exchange, data broker, or other advertising or monetization-related toolset"; licence is for private personal use; no selling Spotify content [F] <https://developer.spotify.com/terms>. No affiliate programme found. **Avoid mixing Spotify data with ad monetisation.**
- **Amazon Associates DE** for physical merch/vinyl/books: viable but tracking-link/disclosure obligations as above.
- Disclosure: affiliate links must be marked; German practice is "Werbung/Anzeige" and "Affiliate-Link" notice [J, unverified legal norm].

### 5.6 Existing integrations vs. ad monetisation (licence check) — **important**
| API (already in repo) | Terms finding | Source |
|---|---|---|
| Setlist.fm | "solely for non-commercial purposes"; "If the primary purpose of your application is to derive revenue, it is considered commercial"; commercial use requires contacting them | <https://www.setlist.fm/help/api-terms> [F] |
| Ticketmaster Discovery | Bars deriving revenue from API use "except as set forth below" (affiliate carve-out not verified) | <https://developer.ticketmaster.com/support/terms-of-use/> [F] |
| Last.fm | Terms page returned HTTP 402; **not verified** | – |
| MusicBrainz | Licensing page 404; core data historically CC0, not verified here | – |
| Spotify (if used later) | See §5.5 | [F] |

Paid tier (Paddle) already monetises the app, so the Setlist.fm/Ticketmaster question exists today regardless of ads; ads make it more explicit [J]. Action: ask Setlist.fm for commercial terms; confirm Ticketmaster affiliate carve-out.

---

## 6. App ↔ Website angle

- **One network for both?** Google (AdSense on web, AdMob in apps — separate products and accounts, one Google payments profile); AppLovin/Unity/Meta are **apps-only**; EthicalAds/Carbon/BuySellAds/Mediavine/Raptive are **web-only**. The only single-backend cross-platform route is **first-party/direct ads (own table, or Kevel)** [F per §5; J on conclusion].
- **IDs:** web = cookies/localStorage; iOS = IDFA (needs ATT), IDFV; Android = Advertising ID (`AD_ID` permission, user-resettable). Consent given on the web does **not** carry over to apps; each surface needs its own consent state (UMP SDK in apps, CMP on web) [J; Google's UMP documentation per-app].
- **Consent:** one account can store a user-level preference server-side (opt-in/out of personalised ads) but legal consent must still be collected on each device/surface [J].
- **Paid ad-free bridging (Paddle ↔ stores):**
  - Apple: unlocking features/subscriptions in-app must use IAP (3.1.1); external purchase links only via specific entitlements/regions; apps may let users access content subscriptions bought elsewhere only for "reader" apps (3.1.3(a)); US storefront exempts the link ban [F] <https://developer.apple.com/app-store/review/guidelines/>. A concert tracker is probably **not** a reader app [J] → ads-off in the iOS app must be sold via **StoreKit IAP**, not Paddle, or accept ads on iOS.
  - Google Play: subscriptions/in-app features generally must use Play Billing; apps may not lead users to other payment methods; alternative billing / external offers exist in eligible regions via enrolment [F] <https://support.google.com/googleplay/android-developer/answer/9858738>. Check EEA programme specifics at launch time (page doesn't name EEA).
  - Apple's multiplatform-service rule (3.1.3(b): users may use content bought elsewhere if also offered via IAP) was **not in the fetched text; unverified here** → confirm in the guidelines before relying on it.
  - Practical: plan an entitlement layer (`Subscription.status` derived from Paddle webhooks **and** App Store/Play server notifications) so ad-free state is platform-agnostic; Paddle web purchase honoured in apps may need IAP parity [J].
- **App Store/Play ads policies:** Apple 2.5.18 and Kids rules; Play ad-ID policy; both require accurate privacy labels (§3.5–3.6).

---

## 7. Realistic revenue [J + cited inputs]

Facts: EthicalAds typical **$2.50 CPM** (their site; EU/North America traffic) [F]. AdSense pays 68–80% of what advertisers pay; no public RPM [F]. Mediavine's main tier needs $5,000/year ad revenue and Raptive 25,000 monthly page views [F].

Back-of-envelope (my arithmetic, **not** sourced): at $2.50 CPM, 25k page views ≈ $62/month; 100k ≈ $250/month; 500k ≈ $1,250/month. Programmatic RPMs differ and vary by niche/geo; a German-language niche app is often below US figures [J, unverified]. In-app AdMob revenue depends on sessions per DAU and format; no primary-source benchmark was found, so no number given.

Conclusion: until traffic is in the hundreds of thousands of monthly views, ads are unlikely to match Paddle subscription revenue; the marginal cost (UX, consent, CSP, legal review) is mostly fixed [J]. Ask the owner for current monthly sessions/MAU.

---

## 8. Ranked recommendation (closest to ideal first) [J]

| Rank | Option | Why | Trade-offs |
|---|---|---|---|
| 1 | **House ads + direct sponsorships** (venues/promoters/labels) | No third-party scripts, no consent, works on web+iOS+Android from one DB table, no ATT | Needs sales effort; tiny revenue until audience concentrates; admin UI needed |
| 2 | **Ticketing affiliate links** (Ticketmaster/Impact, Eventim/Awin) as contextual "get tickets" | Relevant to concerts; commission only on real sales; no ad SDK | Tracking-link grey zone (§3.4); API terms (§5.6); commissions are small [U] |
| 3 | **Privacy-first contextual network** (EthicalAds/Carbon/BuySellAds) | Best privacy story if accepted | Audience mismatch (developer/design); web only; Carbon cookie ambiguity |
| 4 | **Google AdSense (web) + AdMob (apps), free tier only, certified CMP** | Best coverage, low barriers, easiest rev | Consent banner (TCF), ATT, privacy labels, CSP weakening, "tracking-heavy" brand fit |
| 5 | **Mediation (MAX/LevelPlay) / managed (Mediavine/Raptive)** | Highest yield at scale | Eligibility (geo/traffic), many SDKs/vendors, privacy/DSA burden; premature now |

Staged plan:
1. **Now:** keep Paddle as primary revenue; fix API licence questions; update privacy text (TTDSG→TDDDG) [F].
2. **When MAU justifies sales effort:** launch house/sponsor slots, labelled "Anzeige"; keep them off public profiles (§4.4).
3. **Add ticket affiliate links** after legal opinion + Ticketmaster/Eventim approval.
4. **Only if owner accepts a consent flow:** add AdSense/AdMob on free tier with a certified CMP; keep ads out of paid tier, auth, settings, and public profiles.

### Open questions for the owner
1. Current monthly sessions/MAU and share of Germany/EU vs US/UK traffic (determines every eligibility threshold)?
2. Are ads meant to *supplement* the Paddle tier (free-tier ads) or replace it?
3. Willing to add a certified TCF consent banner, or hold the "no consent banner" line and accept house ads/affiliate only?
4. Public profiles: confirm "no third-party ads on public profiles" as policy?
5. Appetite for direct sales to venues/promoters/labels?
6. Are iOS/Android intended to be free with ads, or paid-only? (Apple IAP implications for ad-free.)
7. Commercial status of Setlist.fm/Ticketmaster/Last.fm usage: has anyone asked for commercial licences?
8. Is any GDPR-specific legal counsel available for affiliate-link and §25 TDDDG review?

---

## 9. Buying ads (Google Ads alternatives), brief
Not researched in depth. Candidates for acquiring users in a music niche: Apple Search Ads, Meta Ads, Spotify/Bandsintown artist-audience advertising, Reddit, music newsletters/podcasts (BuySellAds lists newsletter/podcast placements [F]), SEO/artist-page content. Attribution on apps involves SKAdNetwork/ATT on iOS. Needs separate research if the owner meant this.

---

## 10. Staleness / confidence notes
- Provider terms (traffic thresholds, revenue shares, Meta AN, Mediavine requirements) change frequently; re-verify before applying.
- Mediavine has two inconsistent thresholds in my sources (older 50,000 sessions vs newer $5,000 annual revenue + Journey 5,000 sessions); the former is from search-result summaries only.
- Raptive's threshold came from search snippets of Raptive's own blog/help; the help page returned 403 on direct fetch.
- EUR-Lex responded with empty/202 for automated fetches (Directive 2002/58/EC and DSA), so Art. 5(3) is quoted via EDPB's own footnote and DSA text via eu-digital-services-act.com (secondary).
- The DSK "OH Digitale Dienste" (v1.2) was not read; no claim in this document relies on it.

---

## 11. Sources (accessed 2026-12-21)

**Law / regulators**
- EDPB Guidelines 2/2023 on technical scope of Art. 5(3) ePrivacy Directive, v2.0, 16 Oct 2024: <https://www.edpb.europa.eu/system/files/2024-10/edpb_guidelines_202302_technical_scope_art_53_eprivacydirective_v2_en_0.pdf> (fetched, text extracted)
- § 25 TDDDG (gesetze-im-internet.de, under old TTDSG URL): <https://www.gesetze-im-internet.de/ttdsg/__25.html>
- DSK Orientierungshilfe Digitale Dienste (located, not read): <https://datenschutzkonferenz-online.de/media/oh/OH_Digitale_Dienste.pdf>
- DSA Art. 19 / Art. 26 (**secondary**, mirror site; EUR-Lex not fetchable): <https://www.eu-digital-services-act.com/Digital_Services_Act_Article_19.html>, <https://www.eu-digital-services-act.com/Digital_Services_Act_Article_26.html>

**Platform policies**
- Apple user privacy / ATT: <https://developer.apple.com/app-store/user-privacy-and-data-use/>
- Apple privacy details: <https://developer.apple.com/app-store/app-privacy-details/>
- Apple App Review Guidelines: <https://developer.apple.com/app-store/review/guidelines/>
- Google Play Data safety: <https://support.google.com/googleplay/android-developer/answer/10787469>
- Google Play Payments policy: <https://support.google.com/googleplay/android-developer/answer/9858738>
- Google Play advertising ID: <https://support.google.com/googleplay/android-developer/answer/6048248>

**Google**
- EU user consent policy: <https://www.google.com/about/company/user-consent-policy/>
- Certified CMP/TCF requirement: <https://support.google.com/adsense/answer/13554116>
- AdSense eligibility: <https://support.google.com/adsense/answer/9724>
- AdSense revenue share: <https://support.google.com/adsense/answer/180195>
- AdMob UMP: <https://developers.google.com/admob/android/privacy>, <https://developers.google.com/admob/android/privacy/gdpr>

**Ad providers**
- EthicalAds: <https://www.ethicalads.io/publishers/>, <https://www.ethicalads.io/publisher-policy/>, <https://www.ethicalads.io/privacy-policy/>
- Carbon: <https://www.carbonads.net/>, <https://www.carbonads.net/privacy>
- BuySellAds: <https://www.buysellads.com/publishers>
- Kevel: <https://www.kevel.com/>
- Mediavine: <https://www.mediavine.com/?p=6458>
- Raptive: <https://raptive.com/>, <https://help.raptive.com/hc/en-us/articles/360032840891-How-do-I-apply-to-Raptive> (403 on fetch; figures from search snippets of Raptive's own pages)
- Meta Audience Network policy: <https://developers.facebook.com/docs/audience-network/optimization/best-practices/an-policy>
- AppLovin MAX: <https://support.applovin.com/en/max/ios/overview/terms-and-privacy-policy-flow>
- Unity LevelPlay GDPR: <https://docs.unity.com/en-us/grow/levelplay/platform/legal-resources/ironsource-gdpr-compliance>

**Music/ticketing**
- Ticketmaster affiliate sign-up: <https://developer.ticketmaster.com/partners/distribution-partners/affiliate-sign-up>
- Ticketmaster API terms: <https://developer.ticketmaster.com/support/terms-of-use/>
- Eventim partner (via Awin; snippet only): <https://www.eventim.de/campaign/eventim-partner/>
- Songkick developer: <https://www.songkick.com/developer>
- Setlist.fm API terms: <https://www.setlist.fm/help/api-terms>
- Spotify Developer Terms: <https://developer.spotify.com/terms>
- Amazon PartnerNet DE: <https://partnernet.amazon.de/help/operating/agreement>

**Repo files consulted:** `proxy.ts`, `src/lib/posthog-consent.ts`, `src/lib/paddle-consent.ts`, `src/components/PostHogConsentBanner/`, `app/privacy/page.tsx`, `.env.example`, `prisma/schema.prisma` (Subscription model).

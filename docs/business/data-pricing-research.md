# Data Pricing Research (Step 0)

*Researched 2026-11-11. Prices come from public web pages and forum posts, and several were stale or second-hand. **Get written quotes before signing anything.***

Screenbuff needs four kinds of outside data. This page covers what each costs, the catch with each, and what I recommend.

## Update 2026-12-14: piece 8 research and decisions

Researched 2026-12-14 from vendor pages and TMDB staff forum posts. Treat every figure as a quote to confirm in writing.

**Decisions (Tyler, 2026-12-14):**

- **Where to watch = labels only**, from TMDB's free JustWatch-sourced data (JustWatch credit required). No "Watch on Netflix" buttons, so no Streaming Availability API (would be $59/mo).
- **No showtimes or ticket links at launch.** They become a feature-board idea for supporters.
- **Box office:** budget and total gross from TMDB (already shown). Weekend charts later, if ever.

**What things cost now:**

| Item | Price found | Change since November |
|---|---|---|
| TMDB commercial plan | **$149/mo** under $1M revenue (staff forum posts, Mar 2026); free key allowed until the app earns revenue (Sept 2026) | Confirmed twice by staff; still no official price page |
| Streaming Availability API (deep links) | Free (1,000 requests/mo), then **$59**, $99, $299/mo | Was $49/$99/$299; the "$29" figure is unconfirmed. Not used. |
| Watchmode | **$349/mo** (40k credits), $599 (100k) | Was about $249. Not used. |
| API Cinéma (showtimes, 3,327 US cinemas) | Starter **€49/mo**, Pro €179, Business €499 | Was €12–49. Not at launch. One-person business. |
| International Showtimes | €149 / €299 per month per market | Unchanged; ticket links may need the quoted Enterprise tier |
| Ticket affiliates (Fandango, Atom) | Fandango about $0.10/ticket, possibly paused; Atom terms private | Treat as about $0 income |
| Weekend box office charts | The Numbers via OpusData, **from about $150/mo** (start-ups); the $15 Pro plan forbids app use | New |

**Launch cost for outside data: about $0/mo** until the supporter tier charges anyone; then TMDB's $149/mo.

**Open questions for TMDB (email held until the business discussion):** the price, free-until-revenue, whether sending TMDB descriptions to OpenAI for recommendation fingerprints counts as restricted AI use (TMDB's 2023 terms say AI/ML training or validation needs a written agreement), the exact JustWatch credit, the six-month caching rule, and any startup grace period.

## Update 2026-12-12

- **No TMDB bill before revenue.** In a September 2026 forum reply, TMDB staff said an app earning no revenue can use the free developer key, and can upgrade to the commercial plan once it starts earning. So the commercial plan starts with the supporter tier, not on launch day. Staff gave no price; the $149/mo figure is still unconfirmed.
- **Where-to-stream may cost nothing extra.** The same reply says a commercial plan changes nothing about JustWatch data, and that using it requires crediting JustWatch (a separate JustWatch license is only needed to avoid the credit). Recommendations (piece 6) will use it with the credit. Still ask TMDB in writing.
- **Streaming Availability API** (Movie of the Night) now lists paid plans from about $29/mo, with a free plan (unverified, from a Product Hunt listing).
- **Embeddings for recommendations:** OpenAI `text-embedding-3-small` is about $0.02 per million tokens, so fingerprinting the candidate pool costs a few dollars once.
- **Showtimes:** no new public prices; MovieGlu still quotes on request only.

Sources: [TMDB forum, JustWatch under the commercial plan](https://www.themoviedb.org/talk/6abd0df8de4482c46644287e) · [Streaming Availability API on Product Hunt](https://www.producthunt.com/products/streaming-availability-api) · [OpenAI text-embedding-3-small](https://developers.openai.com/api/docs/models/text-embedding-3-small)

## Summary

| Data | Recommended source | Estimated cost | Confidence |
|---|---|---|---|
| Movie & TV info (titles, posters, cast, episodes) | **TMDB commercial plan** | **$149/mo** (companies under $1M revenue) | Medium: comes from TMDB staff posts on its forum, not a pricing page |
| Where to stream | **TMDB watch providers (JustWatch data)**, if the TMDB plan covers it. Fallback: **Watchmode** or **Movie of the Night** | $0 extra, or $49–$249/mo | Low: must confirm with TMDB |
| Showtimes (playing near you) | **International Showtimes** (established). Cheaper option: **API Cinéma** | ~€299/mo (~$320), or €12–49/mo | Medium |
| Box office (budget & total gross) | **TMDB's own `budget` and `revenue` fields** | $0 extra | High for totals; weekly charts not included |

**Rough total at launch: ~$170–$720/month**, depending on the streaming and showtimes choices. A realistic middle estimate is **about $500/month**.

## 1. Movie & TV info: TMDB

- TMDB's API terms **ban commercial use without a written agreement**. Screenbuff counts as commercial because of the Supporter tier. The free "developer" key is not enough.
- TMDB staff posts say the commercial plan is **$149/month for companies under $1M revenue**, with custom pricing above that.
- Attribution is required: a TMDB logo and credit inside the app.
- **Action:** once the LLC exists, apply for the commercial plan and get the terms in writing.

## 2. Where to stream

- TMDB already has "watch providers" data, which comes from **JustWatch**. JustWatch must be credited, and TMDB will revoke access for anyone who doesn't.
- **Open question:** does TMDB's commercial plan cover JustWatch's data in a commercial app? JustWatch is known to be strict about commercial use. Ask TMDB directly. If the answer is yes, streaming data costs nothing extra.
- Fallbacks:
  - **Watchmode:** about $249/mo for 1M requests on its Business plan. The free tier is non-commercial only.
  - **Movie of the Night (Streaming Availability API):** listed at $49 (25k requests), $99 (100k) and $299 (1M) per month. That page is about two years old, so verify it.
- Screenbuff can save its own copy of this data and refresh it daily, which keeps the number of requests (and the cost) low.

## 3. Showtimes

- **International Showtimes:** from €149/mo per country, and the Business tier is €299/mo. The US is one "market." There's a 7-day free trial. It's the established choice for startups.
- **API Cinéma:** much cheaper (€12–49/mo) and covers about 3,000 US theaters. It's newer and smaller, so there's more risk it shuts down or has gaps.
- **Gracenote (Nielsen):** the industry heavyweight. It publishes no prices and works sales-only, so it's likely overkill for launch.
- **MovieGlu:** I couldn't find pricing online; you'd have to contact them.
- **Ticket links:** none of these sell tickets. Ticket buttons would come from links to Fandango or Atom, or their affiliate programs, which can *earn* money. That's for a later step.
- **Recommendation:** start the International Showtimes free trial close to building this feature (piece 8), and compare it with API Cinéma's coverage in your own city.

## 4. Box office

- The spec only asks for **budget and total gross** on movie pages. **TMDB already includes both** (`budget`, `revenue`) at no extra cost. Some smaller films have them missing.
- Official box office sources are expensive:
  - **IMDb / Box Office Mojo** (via AWS) is priced by contract. One third-party source says around $150k/year for IMDb data overall.
  - **Comscore:** sales-only.
  - **The Numbers:** no official API.
- **Recommendation:** use TMDB's numbers at launch. Weekly box office charts can be a post-launch "nice to have."

## Next actions for Tyler

1. Form the LLC. TMDB's agreement should be signed by the company, not by you personally.
2. Email TMDB to apply for the commercial plan. **Ask:** (a) the price, (b) whether watch-provider (JustWatch) data is included for commercial use, and (c) the attribution rules. I can draft this email.
3. Showtimes trials can wait until we build piece 8, so there's no rush.

## Sources

- TMDB forum, pricing: https://www.themoviedb.org/talk/69cbf4f91b914f0e9542a772
- TMDB forum, commercial keys: https://www.themoviedb.org/talk/65e1a595f8595801634f40ab
- TMDB API terms: https://www.themoviedb.org/api-terms-of-use
- TMDB watch providers (JustWatch attribution): https://developer.themoviedb.org/reference/tv-season-watch-providers
- Watchmode: https://api.watchmode.com/ · terms https://api.watchmode.com/tc · summary https://apispine.com/watchmode/pricing
- Movie of the Night API: https://www.movieofthenight.com/about/api
- International Showtimes: https://www.internationalshowtimes.com/showtimes-api · https://internationalshowtimes.com/pricing
- API Cinéma: https://api-cinema.com/en/guides/fandango-api-alternative
- Gracenote: https://datarade.ai/data-providers/gracenote-a-nielsen-company/profile
- IMDb / Box Office Mojo on AWS: https://aws.amazon.com/marketplace/pp/prodview-nzspap6vaousm
- Movie API comparison: https://api.market/blog/sleeyax/entertainment/best-movie-apis

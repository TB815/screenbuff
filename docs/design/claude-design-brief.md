# Screenbuff — Design Brief for Claude Design

> **What this is:** a complete brief for designing the look, feel, and screens of a new movie & TV social app. The app is named **Screenbuff** (as in "film buff," for everything on screen). Users can be called "Screenbuffs." Keep the wordmark simple and separate from the rest of the identity, in case a final trademark search forces a change.
>
> **Platforms:** iPhone app, Android app, and a full-featured website (desktop + mobile web). One shared design system across all three.
>
> **Owner:** Tyler Brown · **Target launch:** March 2027 (around the Oscars) · **Market:** US, English only

---

## 1. The product in one paragraph

Screenbuff is a social app where film and TV buffs **log, rate, review, and share both movies and TV shows in one place.** Its signature feature: when you review a TV show as a whole, you also pick and rank **your Top 5 episodes**. Everyone's Top 5s add up into a **fan-ranked "Best Episodes" list** for every show. It's a full-featured app from day one (diary, lists, watchlist, following, stats, a yearly "Wrapped"), but it should **feel simple the moment you open it.**

## 2. The single most important design goal

The founder tried the leading competitor and bounced off it because **it was "a lot at first."** What he wanted was three things:

1. **Find a movie or show** quickly
2. **Rate it in my own words**
3. **See how other people rated it**

**Every design decision should protect that loop.** The first screens a new user sees must make those three actions obvious. Deeper features (lists, diary, stats, Top 5 details, social) should reveal themselves when they become relevant, never all at once. **Progressive disclosure is the core design principle.**

## 3. Who it's for

- **Primary:** film buffs: people who watch a lot, have opinions, write reviews, keep lists, and care about directors, cast, and craft. Many already use a movie-logging app and keep a separate one for TV (or none).
- **Secondary:** everyday movie and TV fans who just want to track what they watched and see what's good.
- **Emotional state:** some users are coming from a competitor they love but feel uneasy about (it's being acquired by a big media company). They value **independence, craft, and community**, and they're wary of ads, clutter, and corporate feel.

## 4. Brand personality

**Feels like:** a great independent movie theater at night: warm marquee lights, the anticipation before the film starts, a lobby full of people arguing about what they just saw. Cinephile, not corporate.

| We are | We are not |
|---|---|
| Warm, confident, cinematic | Corporate, sterile, "media company" |
| Clean and calm, with room to breathe | Cluttered, busy, dashboard-y |
| Opinionated and fun (rankings, hot takes) | Snarky or gatekeeping |
| Crafted, typographic, poster-forward | Generic SaaS, stock-UI |
| Built for both movies and TV equally | A movie app with TV bolted on |

**Must not look like Letterboxd.** Avoid its signature visual language: the three colored dots (green/orange/blue), its dark slate-gray-and-green palette, and its specific layouts. We also deliberately use **"Five Favorites"** (not four) on profiles. Screenbuff should be instantly distinguishable at a glance.

**Ideas to explore (designer's call):** marquee-light motifs used sparingly (e.g., a subtle bulb-dot pattern, warm glow on highlights), ticket-stub shapes for share cards, theater-curtain red or projector-amber as an accent, film-strip or numbered "reel" styling for the Top 5.

## 5. Visual direction

- **Dark mode is the hero** (movies are watched in the dark; posters pop on dark backgrounds). A full **light mode** is also required. Both must meet accessibility contrast.
- **Posters and stills are the main visual content.** The UI should frame them, not compete with them.
- **Typography:** a characterful display face for titles and headings (cinematic but readable), paired with a highly legible text face for reviews, which can be long. Reviews are the heart of the product; reading them should feel good.
- **Color:** one warm signature accent (for primary actions, ratings, and the brand), plus neutral surfaces. Keep the palette restrained so posters provide the color.
- **Ratings:** half-star ratings from 0.5 to 5. Design a rating input that's fast and satisfying by thumb (tap or drag), and a compact display version.
- **Motion:** subtle and purposeful, e.g., a satisfying moment when you log something, and when a Top 5 is ranked. No gratuitous animation.
- **Cross-platform:** components must work in React Native (iOS/Android) and on the web (built with a shared component library like Tamagui). Avoid effects that only work in a browser (heavy CSS-only tricks, complex blend modes) unless a simple fallback exists.

## 6. Design system deliverables

Please produce a design system including:

- **Color tokens** for dark and light mode (surfaces, text, accent, success/warning/danger, rating color, spoiler blur, overlays)
- **Typography scale** (display, headings, body, review text, captions, numerals for stats)
- **Spacing, radius, elevation, and grid**, for phone, tablet, and desktop web
- **Iconography** (consistent set: log, rate, like, list, watchlist, share, comment, follow, spoiler, report, streaming, showtimes, etc.)
- **Core components:**
  - Poster card (sizes: small grid, medium row, large hero); TV vs. movie distinction
  - Rating input + rating display (half stars)
  - Review card (with spoiler-blurred state, "imported" badge, like/comment counts)
  - **Top 5 Episodes component** (ranked 1–5, episode name, season/episode number, optional short note), in an edit version and a display version
  - **Fan-ranked Best Episodes list** component
  - Log sheet / composer (the bottom sheet or modal where you log, rate, and review)
  - Search bar + results (movies, shows, people, users, lists, grouped)
  - Buttons, chips/tags, tabs, segmented controls, toggles, inputs, text areas
  - Avatars, profile header, follow button, badges (Founding Member, Supporter, Verified Creator)
  - Feed item variants (logged, reviewed, ranked Top 5, made a list, liked)
  - Streaming-provider chips ("Streaming on …"), showtime rows, theater cards
  - Notification row, empty states, loading skeletons, error states
  - Toasts, bottom sheets, modals, menus, report/block sheet
  - **Feature-hint / coach-mark** component for progressive disclosure (introducing a feature the first time it's relevant)

## 7. Screens to design

Mobile first (iPhone), then Android adaptations and desktop web layouts for each. Show both dark and light mode for the key screens.

### A. First-time experience (top priority)
1. **Welcome**: one sentence of value ("Log every movie *and* show. See what everyone thought.") and sign in with Apple / Google / email.
2. **Pick a few favorites**: quick poster grid to tap a few movies and shows you love (seeds recommendations).
3. **Your streaming services**: tap logos of services you have.
4. **Bring your history (optional)**: one-tap import from Letterboxd, Serializd, Trakt, or IMDb, with a clearly visible "Skip."
5. **Land on Home**: the simple loop is obvious: search/find → rate → see what others think.

Total: under a minute. No walls of text, no tour of every feature.

### B. Core loop
6. **Home**: for a new user, extremely simple (search + trending + "rate something you've seen"). For an established user: friends' activity, recommendations, trending, new releases. Show both states.
7. **Search**: instant, typo-tolerant, results grouped by Movies / Shows / People / Lists / Users.
8. **Movie page**: poster/backdrop, title, year, runtime, director, synopsis, trailer, community rating + distribution, **Log/Rate button front and center**, popular and friends' reviews, cast & crew, **where to stream**, **playing near you** (showtimes + ticket links), box office (budget and total gross), similar titles. Must feel rich but scannable; the rate action and the community rating are the most prominent elements.
9. **TV show page**: everything above, plus seasons/episodes, the **fan-ranked Best Episodes** list (a highlight of this page), and where to stream by season.
10. **Log / rate / review composer (movie)**: date watched, half-star rating, review text, spoiler toggle, rewatch flag, like. Rating alone must be possible in one or two taps; the review is optional.
11. **Log / review composer (TV show)**: whole-show rating and review, "watched through Season X," and the **Top 5 Episodes picker**: search/browse episodes, drag to rank 1–5, add optional notes. Make this feel fun and quick.
12. **Review detail**: full review, spoiler blur, likes, comments with @mentions, share, report.

### C. Profile & personal
13. **Profile**: avatar, bio, **Five Favorite movies + Five Favorite shows**, stats summary, recent activity, reviews, lists, Top 5s, followers/following, badges. Public and private-account states.
14. **Diary**: calendar/timeline of everything watched, with rewatch indicators.
15. **Watchlist**: movies and shows, filter by "on my streaming services," movies vs. TV.
16. **Lists**: list index, list detail (ranked or unranked, with per-entry notes), list editor, collaborative list state.
17. **Stats**: hours watched, top genres/actors/directors, rating distribution, movies vs. TV split, over time.
18. **Person page** (actor/director): photo, bio, filmography, "you've seen X of Y," filter to unseen.

### D. Social
19. **Activity feed**: friends' logs, reviews, Top 5s, lists.
20. **Notifications**: with per-type settings screen.
21. **Comments thread**: with @mentions, hide-reply control for the author.

### E. Recommendations
22. **For You**: personalized recommendations with a short reason on each ("Because you ranked *Ozymandias* in your Top 5"), "Not interested" / "Already seen" actions, and filters (my services, movies/TV, runtime). This is a **flagship feature**: give it a premium, curated feel. (No AI chat interface; recommendations simply appear.)

### F. Sharing & yearly recap
23. **Share cards** (vertical 9:16 for Instagram/TikTok stories, plus square): review card, **Top 5 Episodes card**, list card, Five Favorites card. Branded, gorgeous, poster-forward; these are the main marketing engine.
24. **Year-in-review "Wrapped"**: a swipeable, story-style sequence of the user's year (most-watched, top-rated, hours, top genres, top Top 5 picks), with each slide shareable.

### G. Community & money
25. **Feature board**: users suggest features and upvote; statuses (Planned / In progress / Shipped).
26. **Supporter tier page**: what you get (advanced stats, profile themes, supporter badge, early features), price to be decided, **no ads ever**. Warm and community-minded, not a hard sell.
27. **Settings**: account, privacy (public/private account, who can comment), muted words, blocked users, streaming services, notifications, import/export data, appearance (dark/light), accessibility.

### H. Safety & moderation
28. **Report flow**: sheet with reasons, optional note, block/mute shortcuts.
29. **Moderator dashboard (admin, phone-first)**: used by one person (the founder) at launch. AI-presorted queue ranked by severity; each item shows the content, the reason flagged, the user's history and strikes, and one-tap actions (dismiss, remove, warn, limit, suspend, ban). A **review-bombing alert** view for titles with abnormal rating spikes. Must be fast to work through on a phone in a few minutes a day.

### I. Public web pages (Google-indexed; first impression for new visitors)
30. **Public movie and show pages**: same content as the app, with a clear "Join / Open in app" call to action.
31. **"The 5 best episodes of [Show], ranked by fans"** page: a key way new people find the app through search. Make it a great read on its own.
32. **Public profile, review, and list pages**: shareable links.
33. **Marketing home page** (simple): what it is, the movies + TV hook, Top 5 episodes, one-tap Letterboxd import, app store badges.

## 8. Key states to show

- Empty states (new user with no logs, empty watchlist, no friends yet), friendly and action-oriented
- Loading skeletons for poster grids and pages
- Spoiler-blurred review (before and after tap)
- Imported review badge
- Private account (as seen by a non-follower)
- Offline / error states
- First-time feature hints (progressive disclosure examples on at least 3 screens)

## 9. Accessibility (required)

- WCAG AA contrast in both dark and light mode
- Supports dynamic/large text without breaking layouts
- Screen-reader-friendly: ratings, posters, and icons need text equivalents
- Tap targets at least 44×44pt
- Don't rely on color alone (e.g., spoiler state, rating state)
- Respect reduced-motion settings

## 10. Copy tone

Short, warm, a little playful, never snarky. Talk like a friend who loves movies.
- ✅ "What did you think?" · "Your Top 5 episodes" · "Fans ranked these the best"
- ❌ "Submit rating" · "Engagement" · "Content"

## 11. Things to avoid

- Overwhelming first screens; showing every feature at once
- Ads or anything that looks like ad slots
- Corporate, sterile, or "media company" aesthetics
- Letterboxd's dots, colors, or layouts
- Treating TV as secondary to movies
- An AI chatbot or "ask AI" interface (AI works in the background only)

## 12. What we'd like back

1. Brand direction: 2–3 distinct visual directions to choose from (mood, palette, type pairing, wordmark treatment for the working name)
2. The design system (tokens + components above)
3. High-fidelity mockups of the screens in §7, prioritizing in this order: **A (first-time experience) → B (core loop) → F (share cards & Wrapped) → C → E → D → I → G → H**
4. A clickable prototype of the first-time experience and the log-a-TV-show-with-Top-5 flow

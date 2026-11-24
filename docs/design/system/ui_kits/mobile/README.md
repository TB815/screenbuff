# Marquee mobile app UI kit

Click-through of the core loop on a 390 x 844 phone. Open `index.html`.

Flow: Home → tap a poster → title page → **Log it** → rate (review optional) → Save. Logging a TV show reveals the **Pick your Top 5** coach mark → Top 5 editor → saved Top 5 appears on the show page and profile. The button under the phone switches light and dark.

| File | What it holds |
| --- | --- |
| `data.js` | Fictional titles, episodes, fan-ranked data (`window.MQ`) |
| `Shell.jsx` | StatusBar, TopBar, TabBar, SectionHead, PosterButton |
| `HomeScreen.jsx` | Wordmark, "Popular this week" row, friends feed |
| `TitleScreen.jsx` | Film and TV title page; TV adds Best Episodes + your Top 5 |
| `LogSheet.jsx` | "What did you think?" composer sheet |
| `Top5Screen.jsx` | Top 5 editor with episode picker sheet |
| `OtherScreens.jsx` | Search, Watchlist (empty state), Profile |

| `Onboarding.jsx` | Welcome, pick favorites, streaming services, optional import |
| `ProfileTabs.jsx` | Diary, Lists, list detail, Stats (reached from Profile tabs) |
| `Wrapped.jsx` | Story-style year in review; open from Stats |
| `ReportSheet.jsx` | Report reasons, optional note, mute / block; open from the flag on a review |

Screens compose the primitives in `components/` via `window.Marquee`; nothing is re-implemented here. Cast, Episodes and Details tabs are intentionally blank.

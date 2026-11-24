# Marquee web UI kit

Desktop web at 1120px content width, 32px gutters. Open `index.html`.

Flow: Home → click a poster → title page → **Log it** opens a centred Dialog → Save. Logging a show opens the Top 5 dialog. Top nav reaches Profile, Diary, Lists and Stats (with Wrapped panels). The sun/moon button under the nav switches modes.

| File | What it holds |
| --- | --- |
| `WebScreens.jsx` | WebHome, WebTitle, WebProfile (Profile / Diary / Lists / Stats), LogDialog, Top5Dialog, `useMarqueeApp` state hook |
| `data.js` | Same fictional data as the mobile kit |

All grids use `auto-fit, minmax(320px, 1fr)`, so the same screens reflow for tablet (see `ui_kits/tablet`). Search results, person pages, public SEO pages and the marketing page are not built.

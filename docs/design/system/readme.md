# Marquee Design System

Marquee (working name) is a social app where film and TV fans log, rate, review and share **movies and TV shows in one place**. Its signature feature: when you review a show, you rank **your Top 5 episodes**; everyone's Top 5s add up into a fan-ranked **Best Episodes** list. Platforms: iPhone, Android, and web, on one shared system. Owner: Tyler Brown. Target launch: March 2027. Market: US, English.

**The loop every screen protects:** find a title → rate it in your own words → see what others thought. Everything else is revealed when it becomes relevant (progressive disclosure).

**Sources:** `uploads/claude-design-brief.md` (the full brief). No codebase, Figma, logo or fonts were supplied; this system was designed from scratch. The chosen direction is 7a (light) / 7b (dark) in `Brand Directions.dc.html`, which keeps the exploration history.

## Brand in one line

The lobby argument after a great film: calm warm-charcoal UI, one fat bouncy display face for the wordmark and big numerals, and tilted marigold stickers for opinions and moments. Deliberately unlike Letterboxd: no three dots, no slate-and-green, **Five Favorites** (never four).

## Content fundamentals

- **Voice:** a friend who watches a lot, never a critic or a corporation. Warm, brief, a little playful. Never snarky or gatekeeping.
- **Person:** "you" and "your" for the user ("Your Top 5 episodes"). The app rarely says "we"; when it does it is plain ("We'll save this and try again").
- **Casing:** sentence case everywhere: buttons, headings, tabs. Stickers and the wordmark are lowercase. Mono labels (episode codes, media tags, overlines) are uppercase.
- **Buttons:** short verbs. "Log it", "Follow", "Save", "Pick your Top 5". Never "Submit" or "Continue".
- **Signature prompts:** "What did you think?" (composer), "Fans ranked these the best" (Best Episodes), "Logged. Nice one." (toast).
- **Empty states:** say what to do next in one sentence. "Nothing logged yet. Rate the last thing you watched. It takes two taps."
- **Stickers:** 1 to 3 lowercase words: "fan favorite", "hot take", "fan-ranked", "fight me".
- **Numbers:** ratings to one decimal ("4.5"); counts abbreviated ("12k ratings"); episodes as "S2 E7".
- **Movies and TV are equals:** always "movie or show", "movies + tv". Never treat TV as an add-on.
- **No emoji.** No exclamation marks in UI chrome (stickers may have attitude instead).

## Visual foundations

- **Color:** warm charcoal surfaces (`--bg #171615`), cream text, **periwinkle** (`--accent`) for actions, links, the wordmark and ranks 2 to 5, **marigold** (`--sticker`, `--rating`) for stickers, stars and the #1 rank. Marigold is never a button colour. Posters supply the rest of the colour. Light mode (`data-theme="light"`) is a toned paper ground with soft cream cards, no pure white; periwinkle deepens to #4458D6 and stars to #C98F0A for contrast, sticker fills stay bright marigold.
- **Type:** Bagel Fat One (wordmark, rank numerals, stat numbers, the rating value; never sentences), Gabarito (titles and headings, -0.02em), Figtree (UI and body), Newsreader (review text, 17/1.6), JetBrains Mono (episode codes, media tags, overlines).
- **Tilt:** the brand gesture. Wordmark -3deg; stickers and rank numerals between -6 and 6deg, alternating; hero posters -2deg. Controls, body text and grids never tilt.
- **Backgrounds:** flat colour only. No gradients, textures, patterns or illustration. Imagery is posters and stills.
- **Cards:** `--surface-1` fill, 14px radius, no border, no shadow. Elevation is a lighter surface step. Shadows exist only on floating layers (toast, coach mark, sheet).
- **Borders:** 1px `--border` hairlines for dividers and inputs; dashed `--border-strong` for empty slots, spoiler covers and mono tags.
- **Radius:** posters 8, controls 12, cards 14, sheets 20, stickers/chips/avatars pill.
- **Spacing:** 4pt scale. Gutters 16 phone / 24 tablet / 32 desktop; content max 1120. Minimum tap target 44.
- **Motion:** 120 / 200 / 360ms with `--ease-out`. `--ease-pop` (slight overshoot) is reserved for two moments: saving a log and placing a Top 5 pick. Reduced motion: fades only.
- **Hover / press:** primary buttons lighten on hover (`--accent-hover`) and darken on press (`--accent-press`); neutral controls step one surface lighter. No scale-down on press except the star being set.
- **Transparency and blur:** scrim behind sheets (`--scrim`). Spoilers use an opaque labelled cover with an icon, not blur, so the same component works in React Native. Posters with real art get a small opaque capsule behind the FILM / TV tag (`--poster-protect`), not a gradient.
- **Layout:** phone: bottom tab bar with a raised periwinkle Log button in the centre, sheets rise from the bottom. Tablet (600px+): NavRail on the left, 24px gutters, two-column pages, Dialog instead of Sheet. Desktop (900px+): TopNav, 1120px content, 32px gutters.
- **Accessibility:** text meets AA in both modes. Rating and TV-vs-film never rely on colour: stars pair with a number, posters carry a text tag.

## Iconography

[Lucide](https://lucide.dev) line icons, 2px stroke, rounded caps, loaded from CDN (`lucide-static`) through the `Icon` component and tinted with currentColor. No icon files are stored here. Sizes: 20 default, 22 in the tab bar, 15 in chips. Canonical names: log `plus`, rate `star`, like `heart`, list `list`, watchlist `bookmark-plus`, share `share`, comment `message-circle`, follow `user-plus`, spoiler `eye-off`, report `flag`, streaming `tv`, showtimes `ticket`, search `search`. Stars are the unicode ★ glyph so half-stars can be clipped. No emoji.

**Logo:** none was supplied and none has been drawn. The wordmark is plain type (Bagel Fat One, lowercase, -3deg) so the name can be swapped.

## Index

- `styles.css` → `tokens/` (`fonts.css`, `colors.css`, `typography.css`, `spacing.css`)
- `guidelines/`: foundation cards (Brand, Colors, Type, Spacing)
- `guidelines/icons.html`: the icon set (24 canonical Lucide glyphs)
- `components/core/`: Icon, Button, IconButton, Chip, Sticker, Tabs, SegmentedControl, Switch, RadioRow, Input, TextArea, Avatar, Badge
- `components/media/`: Poster, RatingDisplay, RatingInput, ReviewCard, ProviderChip
- `components/top5/`: Top5List, Top5Editor, BestEpisodesList
- `components/feedback/`: Sheet, Dialog, Toast, CoachMark, EmptyState, Skeleton
- `components/social/`: FollowButton, FeedItem, ProfileHeader
- `components/lists/`: ListCard, DiaryRow
- `components/stats/`: StatTile, RatingHistogram, BarList, WrappedCard
- `components/navigation/`: TopNav (web), NavRail (tablet)
- `ui_kits/mobile/`: click-through phone app (onboarding, home, search, title, log, Top 5, profile, diary, lists, stats, Wrapped, report)
- `ui_kits/web/`: desktop web app (home, title, profile, diary, lists, stats; log and Top 5 as dialogs)
- `ui_kits/tablet/`: 834 x 1112 tablet shell reusing the web screens with a nav rail
- `share_cards/`: 1080 x 1350 review and Top 5 share cards
- `preview/loader.js`: preview-only helper that lets cards and the UI kit load the components
- `Brand Directions.dc.html`: exploration history

## Caveats

- Fonts load from Google Fonts by `@import`; no font binaries are in the project.
- Posters are typographic placeholders with fictional titles; provider logos are monograms.
- Not built yet: search results grouped by type, review detail and comments, For You, notifications, person page, settings, supporter page, feature board, moderator dashboard, public SEO pages and marketing home, Android adaptations, list editor, 9:16 and square share-card sizes.

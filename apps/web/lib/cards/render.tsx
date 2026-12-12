import "server-only";
// The share-card layouts (docs/design/system/share_cards/), drawn with Satori (layout to SVG) and
// resvg (SVG to PNG). These are what next/og uses inside, called directly so emoji come from the
// bundled Twemoji files instead of being downloaded. Satori can't read CSS variables, so colours
// come from the design tokens directly.
import { Resvg } from "@resvg/resvg-js";
import type { CardShape } from "@screenbuff/db";
import { APP_NAME } from "@screenbuff/config";
import { themes } from "@screenbuff/ui/tokens";
import type { CSSProperties, ReactNode } from "react";
import satori from "satori";
import { emojiDataUrl } from "./emoji";
import { cardFonts } from "./fonts";
import {
  CARD_SIZES,
  cardHeaders,
  type CardPoster,
  type CardProps,
  type FavoritesCardProps,
  type ListCardProps,
  type ReviewCardProps,
  type Top5CardProps,
  type WrappedCardProps,
} from "./props";

const c = themes.dark;
// The coloured block drawn instead of a missing poster (from the design's review card).
const BLOCK = { bg: "#E8DCC2", fg: "#171615" };
const WORDMARK = APP_NAME.toLowerCase();

// Each family's latin-ext file is loaded under its own "… Ext" name (Satori only uses one file
// per name and weight), listed second so accented letters come from the same design.
const FONT = {
  fat: "Bagel Fat One, Bagel Fat One Ext",
  display: "Gabarito, Gabarito Ext",
  ui: "Figtree, Figtree Ext",
  review: "Newsreader, Newsreader Ext",
  mono: "JetBrains Mono, JetBrains Mono Ext",
} as const;

/** Text cut to `lines` lines with "…", and long words broken, so it never leaves its box. */
function clamp(lines: number): CSSProperties {
  return { display: "block", lineClamp: lines, overflow: "hidden", wordBreak: "break-word" };
}

function mono(size: number, color: string = c.textMuted): CSSProperties {
  return {
    fontFamily: FONT.mono,
    fontWeight: 500,
    fontSize: size,
    letterSpacing: size * 0.1,
    textTransform: "uppercase",
    color,
  };
}

/**
 * A mono overline such as "@dana watched": the fixed words in capitals as in the design, the
 * @username in its real case.
 */
function Overline({
  text,
  username,
  size,
  color = c.textMuted,
}: {
  text: string;
  username: string;
  size: number;
  color?: string;
}) {
  const at = `@${username}`;
  const handle = text.startsWith(`${at}'s`) ? `${at}'s` : at;
  const rest = text.startsWith(handle) ? text.slice(handle.length) : text;
  return (
    <div style={{ ...mono(size, color), display: "flex", flexWrap: "wrap" }}>
      {rest === text ? null : <span style={{ textTransform: "none" }}>{handle}</span>}
      <span style={{ whiteSpace: "pre" }}>{rest}</span>
    </div>
  );
}

/** Scale for each shape: story is the design's own size. */
const SCALE: Record<CardShape, number> = { story: 1, square: 0.85, link: 0.62 };

function Frame({
  shape,
  bg = c.bg,
  children,
}: {
  shape: CardShape;
  bg?: string;
  children: ReactNode;
}) {
  const { width, height } = CARD_SIZES[shape];
  const pad = Math.round(80 * SCALE[shape]);
  return (
    <div
      style={{
        width,
        height,
        display: "flex",
        flexDirection: "column",
        boxSizing: "border-box",
        padding: pad,
        backgroundColor: bg,
        color: c.text,
        fontFamily: FONT.ui,
        overflow: "hidden",
      }}
    >
      {children}
    </div>
  );
}

/** Wordmark bottom left; the person's @username and the site's host bottom right. */
function Footer({
  shape,
  username,
  host,
  color = c.accent,
  muted = c.textMuted,
}: {
  shape: CardShape;
  username: string;
  host: string;
  color?: string;
  muted?: string;
}) {
  const s = SCALE[shape];
  return (
    <div
      style={{
        marginTop: "auto",
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "space-between",
        gap: 24 * s,
      }}
    >
      <div
        style={{
          fontFamily: FONT.fat,
          fontSize: 72 * s,
          lineHeight: 1,
          color,
          transform: "rotate(-3deg)",
        }}
      >
        {WORDMARK}
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 * s }}>
        <div style={{ ...mono(24 * s, muted), textTransform: "none" }}>{`@${username}`}</div>
        <div style={{ ...mono(18 * s, muted), textTransform: "none", letterSpacing: 0 }}>
          {host}
        </div>
      </div>
    </div>
  );
}

/** The card's content, centred in the space above the footer. */
function Body({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        flexGrow: 1,
        minHeight: 0,
      }}
    >
      {children}
    </div>
  );
}

/** Big enough to read, small enough that the longest word fits across the block. */
function blockFontSize(name: string, width: number, pad: number): number {
  const longest = Math.max(1, ...name.split(" ").map((word) => Array.from(word).length));
  return Math.round(Math.min(width / 5.2, (width - 2 * pad) / (longest * 0.58)));
}

function Poster({
  poster,
  image,
  width,
  tilt = 0,
}: {
  poster: CardPoster;
  image: string | null;
  width: number;
  tilt?: number;
}) {
  const height = Math.round(width * 1.5);
  const radius = Math.round(width / 18);
  const frame: CSSProperties = {
    width,
    height,
    flexShrink: 0,
    borderRadius: radius,
    transform: `rotate(${tilt}deg)`,
    overflow: "hidden",
  };
  if (image) {
    // next/og draws a plain <img> (the poster is already a data URL).
    return (
      <img
        src={image}
        width={width}
        height={height}
        alt=""
        style={{ ...frame, objectFit: "cover" }}
      />
    );
  }
  const pad = Math.round(width / 10);
  return (
    <div
      style={{
        ...frame,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        boxSizing: "border-box",
        padding: pad,
        backgroundColor: BLOCK.bg,
        color: BLOCK.fg,
      }}
    >
      <div
        style={{
          ...clamp(5),
          fontFamily: FONT.display,
          fontWeight: 800,
          fontSize: blockFontSize(poster.name, width, pad),
          lineHeight: 0.98,
          letterSpacing: -width / 260,
          textTransform: "lowercase",
        }}
      >
        {poster.name}
      </div>
      <div style={{ ...mono(Math.round(width / 15), BLOCK.fg), letterSpacing: width / 180 }}>
        {poster.meta}
      </div>
    </div>
  );
}

const STAR_PATH = "M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3l-5.3-5 7.2-.9z";

/** Five stars, filled up to the rating (in halves). */
function Stars({ rating, size }: { rating: number; size: number }) {
  return (
    <div style={{ display: "flex", gap: size * 0.08 }}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, rating - i));
        const id = `star-${i}`;
        return (
          <svg key={i} width={size} height={size} viewBox="0 0 24 24">
            <defs>
              <linearGradient id={id} x1="0" x2="1" y1="0" y2="0">
                <stop offset={fill} stopColor={c.rating} />
                <stop offset={fill} stopColor={c.ratingEmpty} />
              </linearGradient>
            </defs>
            <path d={STAR_PATH} fill={`url(#${id})`} />
          </svg>
        );
      })}
    </div>
  );
}

function Sticker({ text, size, tilt = 4 }: { text: string; size: number; tilt?: number }) {
  return (
    <div
      style={{
        display: "flex",
        alignSelf: "flex-start",
        fontFamily: FONT.ui,
        fontWeight: 700,
        fontSize: size,
        backgroundColor: c.sticker,
        color: c.onSticker,
        boxSizing: "border-box",
        padding: `${size * 0.45}px ${size * 0.85}px`,
        borderRadius: 999,
        transform: `rotate(${tilt}deg)`,
        whiteSpace: "nowrap",
      }}
    >
      {text}
    </div>
  );
}

type Images = Map<string, string>;
const imageFor = (images: Images, poster: CardPoster) =>
  (poster.path && images.get(poster.path)) || null;

function ReviewCard({
  p,
  shape,
  images,
}: {
  p: ReviewCardProps;
  shape: CardShape;
  images: Images;
}) {
  const s = SCALE[shape];
  const link = shape === "link";
  const rating =
    p.rating === null ? null : (
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          columnGap: 28 * s,
          rowGap: 12 * s,
        }}
      >
        <div
          style={{
            fontFamily: FONT.fat,
            fontSize: (link ? 120 : 150) * s,
            lineHeight: 1,
            color: c.sticker,
            transform: "rotate(-5deg)",
          }}
        >
          {p.rating.toFixed(1)}
        </div>
        <Stars rating={p.rating} size={52 * s} />
      </div>
    );
  const words = p.text ? (
    <div
      style={{
        display: "flex",
        marginTop: (link ? 32 : 72) * s,
        backgroundColor: c.surface1,
        borderRadius: 28 * s,
        boxSizing: "border-box",
        padding: 48 * s,
      }}
    >
      <div
        style={{
          ...clamp(link ? 3 : shape === "square" ? 5 : 10),
          fontFamily: FONT.review,
          fontSize: (link ? 40 : 46) * s,
          lineHeight: 1.5,
          color: c.textSoft,
        }}
      >
        {`“${p.text}”`}
      </div>
    </div>
  ) : null;
  const spoiler = p.spoiler ? (
    <div style={{ display: "flex", marginTop: (link ? 32 : 72) * s }}>
      <Sticker text="Contains spoilers" size={34 * s} />
    </div>
  ) : null;
  const heading = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 28 * s,
        boxSizing: "border-box",
        paddingTop: link ? 0 : 24 * s,
        flexGrow: link ? 0 : 1,
        flexShrink: 1,
        minWidth: 0,
      }}
    >
      <Overline text={p.heading} username={p.username} size={24 * s} />
      <div
        style={{
          ...clamp(link ? 2 : 3),
          fontFamily: FONT.display,
          fontWeight: 800,
          fontSize: (link ? 64 : 76) * s,
          lineHeight: 1.05,
          letterSpacing: -1.5 * s,
        }}
      >
        {p.title}
      </div>
      {rating}
    </div>
  );
  const poster = (
    <Poster
      poster={p.poster}
      image={imageFor(images, p.poster)}
      width={link ? 300 : 360 * s}
      tilt={-3}
    />
  );

  if (link) {
    return (
      <Frame shape={shape}>
        <div style={{ display: "flex", gap: 48, flex: 1, minHeight: 0 }}>
          {poster}
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
            {heading}
            {words}
            {spoiler}
            <Footer shape={shape} username={p.username} host={p.host} />
          </div>
        </div>
      </Frame>
    );
  }
  return (
    <Frame shape={shape}>
      <Body>
        <div style={{ display: "flex", gap: 56 * s, alignItems: "flex-start" }}>
          {poster}
          {heading}
        </div>
        {words}
        {spoiler}
      </Body>
      <Footer shape={shape} username={p.username} host={p.host} />
    </Frame>
  );
}

function Top5Card({ p, shape }: { p: Top5CardProps; shape: CardShape }) {
  const s = SCALE[shape];
  const link = shape === "link";
  const rowHeight = link ? 96 : shape === "square" ? 124 : 150 * s;
  const tilts = [-6, 4, -3, 5, -4];
  const rows = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        backgroundColor: c.surface1,
        borderRadius: 28 * s,
        boxSizing: "border-box",
        padding: `${(link ? 8 : 28) * s}px ${48 * s}px`,
        marginTop: link ? 0 : 56 * s,
        flexGrow: link ? 1 : 0,
      }}
    >
      {p.picks.map((pick, i) => (
        <div
          key={pick.rank}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 44 * s,
            height: rowHeight,
            boxSizing: "border-box",
            borderTop: `${Math.max(1, 2 * s)}px solid ${i === 0 ? "transparent" : c.border}`,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              width: (link ? 120 : 96) * s,
              fontFamily: FONT.fat,
              fontSize: rowHeight * 0.75,
              lineHeight: 1,
              color: i === 0 ? c.sticker : c.accent,
              transform: `rotate(${tilts[i] ?? 0}deg)`,
            }}
          >
            {String(pick.rank)}
          </div>
          <div
            style={{
              ...clamp(2),
              flex: 1,
              fontSize: (link ? 52 : 44) * s,
              fontWeight: i === 0 ? 700 : 500,
              lineHeight: 1.15,
            }}
          >
            {pick.name}
          </div>
          <div style={{ ...mono((link ? 30 : 26) * s), letterSpacing: 0, textTransform: "none" }}>
            {pick.code}
          </div>
        </div>
      ))}
    </div>
  );
  const title = (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 * s }}>
      <Overline text={p.heading} username={p.username} size={24 * s} />
      <div
        style={{
          ...clamp(link ? 3 : 2),
          fontFamily: FONT.display,
          fontWeight: 800,
          fontSize: (link ? 120 : 104) * s,
          lineHeight: 1,
          letterSpacing: -3 * s,
        }}
      >
        {p.title}
      </div>
    </div>
  );
  if (link) {
    return (
      <Frame shape={shape}>
        <div style={{ display: "flex", gap: 48, flex: 1 }}>
          <div style={{ display: "flex", flexDirection: "column", width: 380 }}>
            {title}
            <Footer shape={shape} username={p.username} host={p.host} />
          </div>
          {rows}
        </div>
      </Frame>
    );
  }
  return (
    <Frame shape={shape}>
      <Body>
        {title}
        {rows}
      </Body>
      <Footer shape={shape} username={p.username} host={p.host} />
    </Frame>
  );
}

function PosterRow({
  posters,
  images,
  width,
  gap,
}: {
  posters: CardPoster[];
  images: Images;
  width: number;
  gap: number;
}) {
  const tilts = [-3, 2, -2, 3, -1];
  return (
    <div style={{ display: "flex", gap, flexWrap: "wrap", justifyContent: "center" }}>
      {posters.map((poster, i) => (
        <Poster
          key={i}
          poster={poster}
          image={imageFor(images, poster)}
          width={width}
          tilt={tilts[i] ?? 0}
        />
      ))}
    </div>
  );
}

function ListCard({ p, shape, images }: { p: ListCardProps; shape: CardShape; images: Images }) {
  const s = SCALE[shape];
  const link = shape === "link";
  const posterWidth = shape === "story" ? 420 : shape === "square" ? 196 : 150;
  const gap = shape === "story" ? 56 : shape === "square" ? 28 : 20;
  const name = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 20 * s,
        minWidth: 0,
        flexGrow: link ? 1 : 0,
      }}
    >
      <Overline
        text={`@${p.username}'s list · ${p.countLabel}`}
        username={p.username}
        size={24 * s}
      />
      <div
        style={{
          ...clamp(link ? 4 : 3),
          fontFamily: FONT.display,
          fontWeight: 800,
          fontSize: (link ? 96 : 96) * s,
          lineHeight: 1,
          letterSpacing: -2 * s,
        }}
      >
        {p.name}
      </div>
    </div>
  );
  const posters = <PosterRow posters={p.posters} images={images} width={posterWidth} gap={gap} />;
  if (link) {
    return (
      <Frame shape={shape}>
        <div style={{ display: "flex", gap: 40, flex: 1, minHeight: 0 }}>
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
            {name}
            <Footer shape={shape} username={p.username} host={p.host} />
          </div>
          <div style={{ display: "flex", width: posterWidth * 2 + gap, alignItems: "center" }}>
            {posters}
          </div>
        </div>
      </Frame>
    );
  }
  return (
    <Frame shape={shape}>
      <Body>
        {name}
        <div style={{ display: "flex", marginTop: 64 * s, justifyContent: "center" }}>
          {posters}
        </div>
      </Body>
      <Footer shape={shape} username={p.username} host={p.host} />
    </Frame>
  );
}

function FavoritesCard({
  p,
  shape,
  images,
}: {
  p: FavoritesCardProps;
  shape: CardShape;
  images: Images;
}) {
  const s = SCALE[shape];
  const link = shape === "link";
  // Fewer than five posters grow to fill the row (up to a size that still fits the height).
  const gap = 20;
  const inner = CARD_SIZES[shape].width - 2 * Math.round(80 * s);
  const count = Math.max(1, p.posters.length);
  const largest = shape === "story" ? 300 : shape === "square" ? 220 : 196;
  const posterWidth = Math.min(largest, Math.floor((inner - gap * (count - 1)) / count));
  return (
    <Frame shape={shape}>
      <div
        style={{
          ...clamp(link ? 2 : 4),
          fontFamily: FONT.display,
          fontWeight: 800,
          fontSize: (link ? 88 : shape === "square" ? 104 : 120) * s,
          lineHeight: 1,
          letterSpacing: -2 * s,
        }}
      >
        {p.heading}
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "center",
          marginTop: "auto",
          marginBottom: link ? 24 : 72 * s,
        }}
      >
        <PosterRow posters={p.posters} images={images} width={posterWidth} gap={gap} />
      </div>
      <Footer shape={shape} username={p.username} host={p.host} />
    </Frame>
  );
}

const TONES = {
  accent: { bg: c.accent, fg: c.onAccent },
  sticker: { bg: c.sticker, fg: c.onSticker },
  surface: { bg: c.surface1, fg: c.text },
} as const;

function WrappedSlideCard({ p, shape }: { p: WrappedCardProps; shape: CardShape }) {
  const s = shape === "story" ? 1 : shape === "square" ? 0.8 : 0.55;
  const t = TONES[p.tone];
  const len = Array.from(p.value).length + (p.star ? 1 : 0);
  const size = (len > 16 ? 96 : len > 8 ? 140 : len > 5 ? 200 : len > 3 ? 260 : 360) * s;
  return (
    <Frame shape={shape} bg={t.bg}>
      {p.sticker ? (
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <div
            style={{
              display: "flex",
              fontWeight: 700,
              fontSize: 40 * s,
              boxSizing: "border-box",
              padding: `${18 * s}px ${34 * s}px`,
              borderRadius: 999,
              backgroundColor: p.tone === "sticker" ? c.accent : c.sticker,
              color: p.tone === "sticker" ? c.onAccent : c.onSticker,
              transform: "rotate(5deg)",
            }}
          >
            {p.sticker}
          </div>
        </div>
      ) : null}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          flex: 1,
          gap: 36 * s,
        }}
      >
        <div style={mono(30 * s, t.fg)}>{p.overline}</div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16 * s,
            fontFamily: FONT.fat,
            fontSize: size,
            lineHeight: 0.95,
            color: t.fg,
            transform: "rotate(-4deg)",
          }}
        >
          <div style={clamp(2)}>{p.value}</div>
          {p.star ? (
            <svg width={size * 0.8} height={size * 0.8} viewBox="0 0 24 24">
              <path d={STAR_PATH} fill={t.fg} />
            </svg>
          ) : null}
        </div>
        <div
          style={{
            ...clamp(3),
            fontFamily: FONT.display,
            fontWeight: 800,
            fontSize: 64 * s,
            lineHeight: 1.1,
            color: t.fg,
          }}
        >
          {p.label}
        </div>
      </div>
      <Footer
        shape={shape}
        username={p.username}
        host={p.host}
        color={p.tone === "surface" ? c.accent : t.fg}
        muted={p.tone === "surface" ? c.textMuted : t.fg}
      />
    </Frame>
  );
}

function Card({ p, shape, images }: { p: CardProps; shape: CardShape; images: Images }) {
  switch (p.kind) {
    case "review":
      return <ReviewCard p={p} shape={shape} images={images} />;
    case "top5":
      return <Top5Card p={p} shape={shape} />;
    case "list":
      return <ListCard p={p} shape={shape} images={images} />;
    case "favorites":
      return <FavoritesCard p={p} shape={shape} images={images} />;
    case "wrapped":
      return <WrappedSlideCard p={p} shape={shape} />;
  }
}

const POSTER_TIMEOUT_MS = 3000;
const POSTER_MAX_BYTES = 2_000_000;

/** A poster as a data URL, or null (then the coloured block is drawn) if it's slow or odd. */
async function fetchPoster(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(POSTER_TIMEOUT_MS) });
    const type = response.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
    if (!response.ok || !["image/jpeg", "image/png"].includes(type)) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > POSTER_MAX_BYTES) return null;
    return `data:${type};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

function postersOf(p: CardProps): CardPoster[] {
  if (p.kind === "review") return [p.poster];
  if (p.kind === "list" || p.kind === "favorites") return p.posters;
  return [];
}

/**
 * Satori asks for anything its fonts can't draw. Emoji come from the bundled Twemoji files;
 * nothing else is ever looked up (props.ts has already left out characters the fonts lack), so
 * drawing a card makes no network call.
 */
async function localAsset(code: string, segment: string): Promise<string | []> {
  if (code !== "emoji") return [];
  return emojiDataUrl(segment) ?? [];
}

/** Draws the card as a PNG. */
export async function drawCard(p: CardProps, shape: CardShape): Promise<Uint8Array> {
  const urls = [...new Set(postersOf(p).flatMap((poster) => (poster.path ? [poster.path] : [])))];
  const [fonts, fetched] = await Promise.all([
    cardFonts(),
    Promise.all(urls.map(async (url) => [url, await fetchPoster(url)] as const)),
  ]);
  const images: Images = new Map(fetched.flatMap(([url, data]) => (data ? [[url, data]] : [])));
  const { width, height } = CARD_SIZES[shape];
  const svg = await satori(<Card p={p} shape={shape} images={images} />, {
    width,
    height,
    fonts,
    loadAdditionalAsset: localAsset,
  });
  return new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng();
}

/** The card as a response. Cached only when drawn without anyone's sign-in. */
export async function cardResponse(
  p: CardProps,
  shape: CardShape,
  signedIn: boolean,
): Promise<Response> {
  // Drawn in full before answering, so a drawing error is a clean 500, not half an image.
  const png = await drawCard(p, shape);
  return new Response(new Uint8Array(png), {
    status: 200,
    headers: cardHeaders(p.kind, signedIn),
  });
}

const NO_STORE = { "Cache-Control": "private, no-store" };

/** Missing and hidden look the same: 404 with no body. */
export function hiddenCard(): Response {
  return new Response(null, { status: 404, headers: NO_STORE });
}

export function signInNeeded(): Response {
  return new Response(null, { status: 401, headers: NO_STORE });
}

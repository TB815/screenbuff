import type { CSSProperties, ReactNode } from "react";

// The design's desktop frame: 1120px wide at most, 32px side gutters (16px on phones).
// The nav bar and footer use it too, so everything lines up.
export const frame: CSSProperties = {
  boxSizing: "border-box",
  width: "100%",
  maxWidth: 1120 + 2 * 32,
  marginLeft: "auto",
  marginRight: "auto",
  paddingLeft: "clamp(16px, 4vw, 32px)",
  paddingRight: "clamp(16px, 4vw, 32px)",
};

/** The main column for the catalog pages (Home, search, titles, people). */
export function Content({ children }: { children: ReactNode }) {
  return <main style={{ ...frame, paddingTop: 40, paddingBottom: 80 }}>{children}</main>;
}

/** The design's two-up grid: as many 320px-or-wider columns as fit, so it reflows on smaller screens. */
export function Grid({ children, min = 320 }: { children: ReactNode; min?: number }) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(auto-fit, minmax(min(${min}px, 100%), 1fr))`,
        gap: 24,
        alignItems: "start",
      }}
    >
      {children}
    </div>
  );
}

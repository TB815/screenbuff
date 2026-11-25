"use client";

import { Body } from "@screenbuff/ui";
import Link from "next/link";
import type { ReactNode } from "react";

/** A real link (so it can be opened in a new tab and crawled), styled as body text. */
export function TextLink({
  href,
  children,
  color = "$accent",
  external,
}: {
  href: string;
  children: ReactNode;
  color?: "$accent" | "$text" | "$textMuted";
  external?: boolean;
}) {
  const text = (
    <Body
      color={color}
      fontWeight="600"
      textDecorationLine={{ default: "none", hover: "underline" }}
    >
      {children}
    </Body>
  );
  if (external) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
        {text}
      </a>
    );
  }
  return (
    <Link href={href} style={{ textDecoration: "none" }}>
      {text}
    </Link>
  );
}

/** Wraps any block (a poster, a result row) in a link without underlining it. */
export function BlockLink({
  href,
  label,
  children,
}: {
  href: string;
  label?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-label={label}
      style={{ textDecoration: "none", color: "inherit", display: "block" }}
    >
      {children}
    </Link>
  );
}

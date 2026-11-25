"use client";

import { resetAnalytics, track } from "@screenbuff/analytics";
import { signOut } from "@screenbuff/db";
import { Body, Button, Icon, SearchField, Wordmark } from "@screenbuff/ui";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button as TamaguiButton, XStack, YStack } from "tamagui";
import { createClient } from "../../lib/supabase/browser";
import { frame } from "./Content";

// The sign-in and first-run screens are full-screen and have no navigation bar.
const BARE_PATHS = ["/", "/sign-in", "/welcome", "/auth"];
function isBare(path: string): boolean {
  return BARE_PATHS.some((p) => path === p || (p !== "/" && path.startsWith(`${p}/`)));
}

function NavLink({ href, label, current }: { href: string; label: string; current: boolean }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      style={{ textDecoration: "none", display: "flex", alignItems: "center", height: 44 }}
    >
      <Body fontWeight="600" color={current ? "$text" : { default: "$textMuted", hover: "$text" }}>
        {label}
      </Body>
    </Link>
  );
}

/** The signed-in person's menu: Account settings and Sign out. */
function AccountMenu({ username }: { username: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  async function handleSignOut() {
    setSigningOut(true);
    track("signed_out");
    resetAnalytics();
    // Falls back to this browser only when the server can't be reached, so the session
    // cookie is always gone and "/" doesn't bounce back to Home.
    await signOut(createClient());
    window.location.assign("/");
  }

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <TamaguiButton
        aria-label="Your account"
        aria-expanded={open}
        aria-haspopup="true"
        onPress={() => setOpen((v) => !v)}
        height={44}
        paddingHorizontal={8}
        borderWidth={0}
        backgroundColor="transparent"
        cursor="pointer"
        flexDirection="row"
        alignItems="center"
        gap={6}
      >
        <Body fontWeight="600">@{username}</Body>
        <Icon name="chevron-down" size={16} color="$textMuted" />
      </TamaguiButton>
      {open ? (
        <YStack
          position="absolute"
          top={48}
          right={0}
          zIndex={10}
          width={220}
          gap={4}
          padding={8}
          borderRadius={14}
          borderWidth={1}
          borderColor="$border"
          backgroundColor="$surface1"
        >
          <Button
            label="Account settings"
            variant="ghost"
            onPress={() => {
              setOpen(false);
              router.push("/settings/account");
            }}
          />
          <Button
            label="Sign out"
            variant="ghost"
            loading={signingOut}
            onPress={() => void handleSignOut()}
          />
        </YStack>
      ) : null}
    </div>
  );
}

/** The bar across the top of every catalog page: wordmark, Home, Profile, search, account. */
export function TopNav({ username }: { username: string | null }) {
  const path = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState("");
  if (isBare(path)) return null;

  const profilePath = username ? `/u/${username}` : null;
  return (
    <YStack render="header" borderBottomWidth={1} borderBottomColor="$border">
      <div style={frame}>
        <XStack
          render="nav"
          aria-label="Main"
          alignItems="center"
          flexWrap="wrap"
          columnGap={24}
          rowGap={8}
          minHeight={72}
          paddingVertical={12}
        >
          <Link
            href={username ? "/home" : "/"}
            aria-label="Screenbuff home"
            style={{ textDecoration: "none" }}
          >
            <Wordmark size={32} />
          </Link>
          {username ? (
            <XStack gap={20}>
              <NavLink href="/home" label="Home" current={path === "/home"} />
              {profilePath ? (
                <NavLink
                  href={profilePath}
                  label="Profile"
                  current={path.startsWith(profilePath)}
                />
              ) : null}
            </XStack>
          ) : null}
          <XStack flex={1} />
          {path === "/search" ? null : (
            <YStack width={280} maxWidth="100%">
              <SearchField
                value={query}
                onChangeText={setQuery}
                placeholder="Find a movie or show"
                onSubmit={() => {
                  const q = query.trim();
                  if (q) router.push(`/search?q=${encodeURIComponent(q)}`);
                }}
              />
            </YStack>
          )}
          {username ? (
            <AccountMenu username={username} />
          ) : (
            <Button label="Sign in" variant="secondary" onPress={() => router.push("/sign-in")} />
          )}
        </XStack>
      </div>
    </YStack>
  );
}

import { getWrapped, WrappedError, wrappedSlides } from "@screenbuff/db";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { loadViewer } from "../../../lib/loaders";
import { createClient } from "../../../lib/supabase/server";
import { WrappedScreen } from "./WrappedScreen";

type Props = { params: Promise<{ year: string }> };

export function generateMetadata(): Metadata {
  // Yours alone: never indexed.
  return { title: "Your Wrapped", robots: { index: false, follow: false } };
}

/** /wrapped/{year}: your year in review, signed in only. Not open yet, or nothing logged: back to Stats. */
export default async function WrappedPage({ params }: Props) {
  const { year: param } = await params;
  const profile = await loadViewer();
  // proxy.ts already does this; checking here too means the page never renders without a person.
  if (!profile) redirect("/sign-in");
  if (!profile.username) redirect("/welcome/username");
  if (!/^\d{4}$/.test(param)) notFound();
  const year = Number(param);
  const toStats = `/u/${encodeURIComponent(profile.username)}?tab=stats`;

  let slides;
  try {
    slides = wrappedSlides(await getWrapped(await createClient(), year));
  } catch (error) {
    if (error instanceof WrappedError) redirect(toStats);
    throw error;
  }
  if (slides.length === 0) redirect(toStats);
  return <WrappedScreen year={year} slides={slides} backTo={toStats} />;
}

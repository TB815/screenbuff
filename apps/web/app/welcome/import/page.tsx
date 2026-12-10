import type { Metadata } from "next";
import { ImportStep } from "./ImportStep";

export function generateMetadata(): Metadata {
  return { title: "Coming from Letterboxd?" };
}

export default async function WelcomeImportPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  const { new: isNew } = await searchParams;
  // Set by the services step when this person has just finished setup (not someone revisiting).
  return <ImportStep completedNow={isNew === "1"} />;
}

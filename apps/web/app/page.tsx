import type { Metadata } from "next";
import { pageRobots } from "../lib/seo";
import { Landing } from "./components/Landing";

// The signed-out home page is public, so it opts in to indexing (the layout default is noindex).
export function generateMetadata(): Metadata {
  return { robots: pageRobots() };
}

// Signed-in visitors never see this page: proxy.ts sends them on to Home or onboarding.
export default function LandingPage() {
  return <Landing />;
}

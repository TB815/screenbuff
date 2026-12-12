import { APP_NAME, SUPPORT_EMAIL } from "@screenbuff/config";
import type { Metadata } from "next";
import { pageRobots } from "../../lib/seo";
import { Content } from "../components/Content";
import { GuidelinesView } from "./GuidelinesView";

export function generateMetadata(): Metadata {
  return {
    title: "Community guidelines",
    // Public on purpose, so it opts in to indexing (the layout default is noindex).
    robots: pageRobots(),
    description: `How to be a good neighbour on ${APP_NAME}, and what happens when someone isn't.`,
  };
}

/** /guidelines: public, so anyone (and the App Store review) can read it without signing in. */
export default function GuidelinesPage() {
  return (
    <Content>
      <GuidelinesView appName={APP_NAME} email={SUPPORT_EMAIL} />
    </Content>
  );
}

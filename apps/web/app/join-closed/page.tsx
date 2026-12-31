import { SUPPORT_EMAIL } from "@screenbuff/config";
import type { Metadata } from "next";
import { JoinClosed } from "./JoinClosed";

export function generateMetadata(): Metadata {
  return { title: "Sorry" };
}

/** Where the join step sends someone who can't use Screenbuff. The same page whatever the reason. */
export default function JoinClosedPage() {
  return <JoinClosed email={SUPPORT_EMAIL} />;
}

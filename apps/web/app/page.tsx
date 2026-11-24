import { Landing } from "./components/Landing";

// Signed-in visitors never see this page: proxy.ts sends them on to Home or onboarding.
export default function LandingPage() {
  return <Landing />;
}

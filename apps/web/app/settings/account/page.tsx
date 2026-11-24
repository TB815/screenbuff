import type { Metadata } from "next";
import { AccountSettings } from "./AccountSettings";

export function generateMetadata(): Metadata {
  return { title: "Your account" };
}

export default function AccountPage() {
  return <AccountSettings />;
}

import type { Metadata } from "next";
import { UsernameForm } from "./UsernameForm";

export function generateMetadata(): Metadata {
  return { title: "Pick your username" };
}

export default function UsernamePage() {
  return <UsernameForm />;
}

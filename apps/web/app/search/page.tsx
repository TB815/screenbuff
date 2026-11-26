import type { Metadata } from "next";
import { SearchView } from "./SearchView";

export function generateMetadata(): Metadata {
  return { title: "Search" };
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { q } = await searchParams;
  return <SearchView initialQuery={typeof q === "string" ? q : ""} />;
}

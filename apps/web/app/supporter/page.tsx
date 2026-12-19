import { hasBillingAccount } from "@screenbuff/db";
import type { Metadata } from "next";
import { loadViewer } from "../../lib/loaders";
import { previewMetadata } from "../../lib/seo";
import { checkoutResult, salesOpen } from "../../lib/supporter";
import { createClient } from "../../lib/supabase/server";
import { SupporterView } from "./SupporterView";

type Props = { searchParams: Promise<{ checkout?: string | string[] }> };

export function generateMetadata(): Metadata {
  return previewMetadata({
    title: "Become a supporter",
    description: "Screenbuff is free, with no ads. Supporters help keep it that way.",
    path: "/supporter",
  });
}

/** /supporter: what supporters get, and joining or managing a membership. Anyone can read it. */
export default async function SupporterPage({ searchParams }: Props) {
  const [{ checkout }, viewer] = await Promise.all([searchParams, loadViewer().catch(() => null)]);
  const billingAccount = !!viewer && (await hasBillingAccount(await createClient()));
  return (
    <SupporterView
      signedIn={!!viewer}
      supporter={viewer?.supporter ?? false}
      billingAccount={billingAccount}
      checkout={checkoutResult(checkout)}
      salesOpen={salesOpen()}
    />
  );
}

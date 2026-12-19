import { hasBillingAccount } from "@screenbuff/db";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loadStaffOpenCount, loadViewer } from "../../../lib/loaders";
import { salesOpen } from "../../../lib/supporter";
import { createClient } from "../../../lib/supabase/server";
import { AccountSettings } from "./AccountSettings";

export function generateMetadata(): Metadata {
  return { title: "Your account" };
}

export default async function AccountPage() {
  const viewer = await loadViewer();
  // proxy.ts already sends signed-out visitors to sign-in; this keeps the page safe on its own.
  if (!viewer) redirect("/sign-in");
  return (
    <AccountSettings
      isPrivate={viewer.is_private}
      moderation={await loadStaffOpenCount()}
      supporter={viewer.supporter ?? false}
      billingAccount={await hasBillingAccount(await createClient())}
      earlyAccess={viewer.early_access ?? false}
      salesOpen={salesOpen()}
    />
  );
}

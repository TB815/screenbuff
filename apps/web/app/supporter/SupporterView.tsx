"use client";

import { track } from "@screenbuff/analytics";
import {
  billingErrorCopy,
  isStripeUrl,
  offeredSupporterPlans,
  openBillingPortal,
  startCheckout,
  type BillingError,
  type BillingPage,
} from "@screenbuff/db";
import { Body, Button, Heading, RadioRow, SupporterPerks } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { XStack, YStack } from "tamagui";
import { supporterPage, type CheckoutResult } from "../../lib/supporter";
import { createClient } from "../../lib/supabase/browser";
import { Content } from "../components/Content";

/** What supporters get, then (by state) joining, managing a membership, or "open soon". */
export function SupporterView({
  signedIn,
  supporter,
  billingAccount,
  checkout,
  salesOpen,
}: {
  signedIn: boolean;
  supporter: boolean;
  billingAccount: boolean;
  checkout: CheckoutResult;
  salesOpen: boolean;
}) {
  const router = useRouter();
  const plans = offeredSupporterPlans();
  const [plan, setPlan] = useState(plans[0]?.id ?? "monthly");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<BillingError | null>(null);
  const [hasOne, setHasOne] = useState(false);
  const { message, note, manage, offer } = supporterPage({
    salesOpen,
    signedIn,
    supporter,
    checkout,
    hasOne,
    billingAccount,
  });

  useEffect(() => {
    track("supporter_page_viewed");
  }, []);

  // Pressing Back on Stripe's page can bring this one back just as it was left: ready it again.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setBusy(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  /** Asks billing for a Stripe page and goes there. It stays busy while the browser leaves. */
  async function go(ask: () => Promise<BillingPage>, leaving: () => void) {
    setBusy(true);
    setError(null);
    const page = await ask();
    if ("error" in page || !isStripeUrl(page.url)) {
      const reason = "error" in page ? page.error : "internal";
      setError(reason);
      if (reason === "already_supporter") setHasOne(true);
      setBusy(false);
      return;
    }
    leaving();
    window.location.assign(page.url);
  }

  return (
    <Content>
      <YStack gap={28} maxWidth={560}>
        <Heading render="h1" fontSize={32}>
          Become a supporter
        </Heading>
        {message ? (
          <YStack
            role="status"
            gap={4}
            padding={16}
            borderRadius={14}
            borderWidth={1}
            borderColor="$border"
            backgroundColor="$surface1"
          >
            <Body fontWeight="600">{message}</Body>
            {note ? <Body color="$textSoft">{note}</Body> : null}
          </YStack>
        ) : null}
        <SupporterPerks />
        {error ? (
          <Body role="alert" color="$danger">
            {billingErrorCopy(error)}
          </Body>
        ) : null}
        {manage ? (
          <XStack>
            <Button
              label="Manage membership"
              variant="secondary"
              loading={busy}
              onPress={() =>
                void go(
                  () => openBillingPortal(createClient()),
                  () => track("supporter_portal_opened"),
                )
              }
            />
          </XStack>
        ) : null}
        {offer === "buy" ? (
          <YStack gap={20}>
            <YStack role="radiogroup" aria-label="Membership">
              {plans.map((p) => (
                <RadioRow
                  key={p.id}
                  label={p.name}
                  description={p.label}
                  checked={p.id === plan}
                  onChange={() => setPlan(p.id)}
                />
              ))}
            </YStack>
            <XStack>
              <Button
                label="Become a supporter"
                loading={busy}
                onPress={() => {
                  if (!signedIn) return router.push("/sign-in");
                  void go(
                    () => startCheckout(createClient(), plan),
                    () => track("supporter_checkout_started", { plan }),
                  );
                }}
              />
            </XStack>
          </YStack>
        ) : offer === "soon" ? (
          <Body color="$textSoft">Supporter memberships open soon.</Body>
        ) : null}
      </YStack>
    </Content>
  );
}

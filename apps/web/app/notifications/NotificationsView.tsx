"use client";

import {
  getNotifications,
  markNotificationsRead,
  notificationText,
  type NotificationItem,
} from "@screenbuff/db";
import { Body, Button, EmptyState, Heading, NotificationRow } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../lib/supabase/browser";
import { Content } from "../components/Content";
import { RelativeTime } from "../components/RelativeTime";

const PAGE_SIZE = 30; // getNotifications' default

/** Your notifications, newest first. Opening the page marks them all read. */
export function NotificationsView({ initial }: { initial: NotificationItem[] }) {
  const router = useRouter();
  // Kept as first loaded, so what was new stays highlighted after it's marked read.
  const [items, setItems] = useState(initial);
  const [hasMore, setHasMore] = useState(initial.length === PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    markNotificationsRead(createClient())
      .then(() => router.refresh()) // clears the bell's badge
      .catch(() => undefined); // they stay unread until next time
  }, [router]);

  async function showMore() {
    const last = items[items.length - 1];
    if (!last) return;
    setLoading(true);
    setFailed(false);
    try {
      const next = await getNotifications(createClient(), {
        before: { at: last.createdAt, id: last.id },
        limit: PAGE_SIZE,
      });
      setItems((current) => [...current, ...next]);
      setHasMore(next.length === PAGE_SIZE);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Content>
      <YStack gap={24} maxWidth={640}>
        <Heading render="h1" fontSize={32}>
          Notifications
        </Heading>
        {items.length === 0 ? <EmptyState title="Nothing here yet" /> : null}
        <YStack gap={4}>
          {items.map((n) => (
            <NotificationRow
              key={n.id}
              text={notificationText(n)}
              time={<RelativeTime iso={n.createdAt} />}
              unread={n.readAt === null}
              href={n.href}
            />
          ))}
        </YStack>
        {failed ? (
          <Body role="alert" color="$danger">
            We couldn&apos;t load more. Try again.
          </Body>
        ) : null}
        {hasMore ? (
          <YStack alignSelf="flex-start">
            <Button
              label="Show more"
              variant="secondary"
              loading={loading}
              onPress={() => void showMore()}
            />
          </YStack>
        ) : null}
      </YStack>
    </Content>
  );
}

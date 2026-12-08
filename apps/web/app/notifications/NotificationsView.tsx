"use client";

import {
  firstPage,
  getNotifications,
  markNotificationsRead,
  nextPage,
  NOTIFICATIONS_PAGE_SIZE,
  notificationText,
  type NotificationItem,
} from "@screenbuff/db";
import { Body, Button, EmptyState, Heading, NotificationRow } from "@screenbuff/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { YStack } from "tamagui";
import { createClient } from "../../lib/supabase/browser";
import { Content } from "../components/Content";
import { useRelativeTime } from "../components/RelativeTime";

function Row({ item }: { item: NotificationItem }) {
  return (
    <NotificationRow
      text={notificationText(item)}
      time={useRelativeTime(item.createdAt)}
      unread={item.readAt === null}
      href={item.href}
    />
  );
}

/** Your notifications, newest first. Opening the page marks the ones it loaded read. */
export function NotificationsView({ initial }: { initial: NotificationItem[] }) {
  const router = useRouter();
  // The newest one loaded, exactly as the database wrote it: marking stops there, so anything
  // that arrives later stays unread.
  const [cutoff] = useState(initial[0]?.createdAt);
  // Rows stay as first loaded, so what was new stays highlighted after it's marked read.
  const [list, setList] = useState(() => firstPage(initial, NOTIFICATIONS_PAGE_SIZE));
  const { items, hasMore } = list;
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (cutoff === undefined) return;
    markNotificationsRead(createClient(), cutoff)
      .then(() => router.refresh()) // clears the bell's badge
      .catch(() => undefined); // they stay unread until next time
  }, [router, cutoff]);

  // A refresh brings anything new (ids go up, so the newest has the highest). When everything on
  // it is new, there may be more in between, so the list starts over.
  useEffect(() => {
    setList((current) => {
      const known = new Set(current.items.map((n) => n.id));
      const added = initial.filter((n) => !known.has(n.id));
      if (added.length === 0) return current;
      if (added.length === initial.length) return firstPage(initial, NOTIFICATIONS_PAGE_SIZE);
      return { ...current, items: [...current.items, ...added].sort((a, b) => b.id - a.id) };
    });
  }, [initial]);

  async function showMore() {
    const last = list.last;
    if (!last) return;
    setLoading(true);
    setFailed(false);
    try {
      const next = await getNotifications(createClient(), {
        before: { at: last.createdAt, id: last.id },
        limit: NOTIFICATIONS_PAGE_SIZE,
      });
      setList((current) => nextPage(current, last, next, NOTIFICATIONS_PAGE_SIZE, (n) => n.id));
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
        {items.length === 0 ? <EmptyState title="No notifications yet." /> : null}
        <YStack gap={4}>
          {items.map((n) => (
            <Row key={n.id} item={n} />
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

import {
  getNotifications,
  NOTIFICATIONS_PAGE_SIZE,
  notificationText,
  timeAgo,
  type Loaded,
  type NotificationItem,
} from "@screenbuff/db";
import { EmptyState, Heading, NotificationRow } from "@screenbuff/ui";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { YStack } from "tamagui";
import { Loading, NotFound, Unavailable } from "../components/LoadStates";
import { Scroller } from "../components/Scroller";
import { ShowMore } from "../components/ShowMore";
import { TopBar } from "../components/TopBar";
import { supabase } from "../lib/supabase";
import { markReadUpTo } from "../lib/unread";
import { useLoaded } from "../lib/useLoaded";
import { usePaged } from "../lib/usePaged";

const page = (last?: NotificationItem) =>
  getNotifications(supabase(), {
    before: last && { at: last.createdAt, id: last.id },
    limit: NOTIFICATIONS_PAGE_SIZE,
  });

async function loadNotifications(): Promise<Loaded<NotificationItem[]>> {
  return { status: "ok", data: await page() };
}

/** Your notifications, newest first. (Signed out, the gate sends you to sign in.) */
export default function Notifications() {
  const { loaded, retry } = useLoaded(loadNotifications);
  return (
    <Scroller top={<TopBar />} edges={["top", "bottom"]}>
      <Heading fontSize={28}>Notifications</Heading>
      {loaded === null ? <Loading /> : null}
      {loaded?.status === "not_found" ? <NotFound /> : null}
      {loaded?.status === "unavailable" ? <Unavailable onRetry={retry} /> : null}
      {loaded?.status === "ok" ? <NotificationList initial={loaded.data} /> : null}
    </Scroller>
  );
}

/** Each load marks what it brought as read; the new ones stay highlighted until the next load. */
function NotificationList({ initial }: { initial: NotificationItem[] }) {
  const router = useRouter();
  const list = usePaged(initial, NOTIFICATIONS_PAGE_SIZE, page);

  useEffect(() => {
    const newest = initial[0];
    if (newest) void markReadUpTo(newest.createdAt);
  }, [initial]);

  if (list.items.length === 0) return <EmptyState title="No notifications yet." />;
  return (
    <YStack gap={16}>
      <YStack gap={4}>
        {list.items.map((n) => (
          <NotificationRow
            key={n.id}
            text={notificationText(n)}
            time={timeAgo(n.createdAt)}
            unread={n.readAt === null}
            onPress={() => router.push(n.href)}
          />
        ))}
      </YStack>
      <ShowMore list={list} />
    </YStack>
  );
}

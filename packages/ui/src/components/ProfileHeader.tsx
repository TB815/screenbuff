import { Button as TamaguiButton, Text, XStack, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout } from "../tokens";
import { Avatar } from "./Avatar";
import { Badge, type BadgeKind } from "./Badge";
import { Button } from "./Button";
import { focusRing } from "./focus";
import { FollowButton, type FollowButtonProps } from "./FollowButton";
import { Icon } from "./Icon";

export interface ProfileHeaderProps {
  name: string;
  /** Without the @. */
  handle?: string;
  avatarUrl?: string | null;
  bio?: string | null;
  badges?: BadgeKind[];
  /** Headline numbers such as Films, Shows, Top 5s. Values are already formatted. */
  stats?: { value: string; label: string }[];
  /** Your own profile: no follow button. */
  isSelf?: boolean;
  isPrivate?: boolean;
  followState: FollowButtonProps["state"];
  onFollow(): void;
  followLoading?: boolean;
  followers: number;
  following: number;
  onOpenFollowers(): void;
  onOpenFollowing(): void;
  /** A private profile you can't see (or counts that couldn't load): no follower numbers. */
  hideCounts?: boolean;
  /**
   * "blocked_by_me": you blocked them, so only their name and Unblock show.
   * "unavailable": blocked you, suspended or gone: just "This account isn't available.".
   */
  state?: "blocked_by_me" | "unavailable";
  onUnblock?(): void;
}

const count = (n: number) => n.toLocaleString("en-US");

function Stat({
  value,
  label,
  spoken,
  onPress,
}: {
  value: string;
  label: string;
  spoken?: string;
  onPress?: () => void;
}) {
  const body = (
    <>
      <Text
        color="$text"
        fontFamily={fontFamilies.fat}
        fontSize={28}
        lineHeight={textLineHeight(28)}
      >
        {value}
      </Text>
      <Text
        color="$textMuted"
        fontFamily={fontFamilies.mono}
        fontSize={fontSize.label}
        lineHeight={textLineHeight(14)}
        letterSpacing={1}
        textTransform="uppercase"
        marginTop={4}
      >
        {label}
      </Text>
    </>
  );
  if (!onPress) return <YStack>{body}</YStack>;
  return (
    <TamaguiButton
      role="button"
      aria-label={spoken}
      onPress={onPress}
      flexDirection="column"
      alignItems="flex-start"
      justifyContent="center"
      minHeight={layout.tapMin}
      height="auto"
      padding={0}
      borderWidth={0}
      backgroundColor="transparent"
      cursor="pointer"
      {...focusRing}
    >
      {body}
    </TamaguiButton>
  );
}

/** Top of a profile: avatar, name, badges, bio, headline numbers, followers and following, follow button. */
export function ProfileHeader({
  name,
  handle,
  avatarUrl,
  bio,
  badges = [],
  stats = [],
  isSelf = false,
  isPrivate = false,
  followState,
  onFollow,
  followLoading,
  followers,
  following,
  onOpenFollowers,
  onOpenFollowing,
  hideCounts = false,
  state,
  onUnblock,
}: ProfileHeaderProps) {
  if (state === "unavailable") {
    return (
      <YStack role="banner" paddingVertical={24}>
        <Text
          color="$textMuted"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.body}
          lineHeight={textLineHeight(22)}
        >
          This account isn't available.
        </Text>
      </YStack>
    );
  }
  if (state === "blocked_by_me") {
    return (
      <YStack role="banner" gap={14}>
        <XStack alignItems="center" gap={14}>
          <Avatar name={name} url={avatarUrl} size={72} />
          <YStack flex={1} minWidth={0}>
            <Text
              color="$text"
              fontFamily={fontFamilies.display}
              fontWeight={fontWeight.bold}
              fontSize={24}
              lineHeight={textLineHeight(27)}
            >
              {name}
            </Text>
            <Text
              color="$textMuted"
              fontFamily={fontFamilies.ui}
              fontSize={14}
              lineHeight={textLineHeight(18)}
              marginTop={2}
            >
              {handle ? `You blocked @${handle}` : "You blocked this account"}
            </Text>
          </YStack>
        </XStack>
        {onUnblock ? <Button label="Unblock" variant="secondary" onPress={onUnblock} /> : null}
      </YStack>
    );
  }
  return (
    <YStack role="banner" gap={14}>
      <XStack alignItems="center" gap={14}>
        <Avatar name={name} url={avatarUrl} size={72} />
        <YStack flex={1} minWidth={0}>
          <XStack alignItems="center" gap={6}>
            <Text
              flexShrink={1}
              color="$text"
              fontFamily={fontFamilies.display}
              fontWeight={fontWeight.bold}
              fontSize={24}
              lineHeight={textLineHeight(27)}
            >
              {name}
            </Text>
            {isPrivate ? (
              <Icon name="lock" size={16} color="$textMuted" label="Private account" />
            ) : null}
          </XStack>
          {handle ? (
            <Text
              color="$textMuted"
              fontFamily={fontFamilies.ui}
              fontSize={14}
              lineHeight={textLineHeight(18)}
              marginTop={2}
            >
              {`@${handle}`}
            </Text>
          ) : null}
        </YStack>
        {isSelf ? null : (
          <FollowButton state={followState} onPress={onFollow} loading={followLoading} />
        )}
      </XStack>
      {badges.length ? (
        <XStack flexWrap="wrap" gap={6}>
          {badges.map((b) => (
            <Badge key={b} kind={b} />
          ))}
        </XStack>
      ) : null}
      {bio ? (
        <Text
          color="$textSoft"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.body}
          lineHeight={textLineHeight(22)}
        >
          {bio}
        </Text>
      ) : null}
      <XStack flexWrap="wrap" columnGap={24} rowGap={8}>
        {stats.map((s) => (
          <Stat key={s.label} value={s.value} label={s.label} />
        ))}
        {hideCounts ? null : (
          <>
            <Stat
              value={count(followers)}
              label="Followers"
              spoken={`${count(followers)} followers`}
              onPress={onOpenFollowers}
            />
            <Stat
              value={count(following)}
              label="Following"
              spoken={`${count(following)} following`}
              onPress={onOpenFollowing}
            />
          </>
        )}
      </XStack>
    </YStack>
  );
}

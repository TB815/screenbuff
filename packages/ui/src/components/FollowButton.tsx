import { Button } from "./Button";

export interface FollowButtonProps {
  /** none: not following. pending: asked a private account, waiting. accepted: following. */
  state: "none" | "pending" | "accepted";
  /** Follow when none; take back the request when pending; unfollow when accepted. */
  onPress(): void;
  loading?: boolean;
}

const labels = { none: "Follow", pending: "Requested", accepted: "Following" } as const;

/** Follow, Requested and Following in one button (design: components/social/FollowButton). */
export function FollowButton({ state, onPress, loading = false }: FollowButtonProps) {
  return (
    <Button
      label={labels[state]}
      // The Following count on a profile has the same words.
      testID="follow-button"
      variant={state === "none" ? "primary" : "secondary"}
      onPress={onPress}
      loading={loading}
    />
  );
}

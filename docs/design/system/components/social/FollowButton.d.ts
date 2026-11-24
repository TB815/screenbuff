import * as React from 'react';
export interface FollowButtonProps {
  following?: boolean;
  /** Private account, request pending. */
  requested?: boolean;
  size?: 'sm' | 'md';
  onChange?: (following: boolean) => void;
  style?: React.CSSProperties;
}
export function FollowButton(props: FollowButtonProps): JSX.Element;

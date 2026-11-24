import * as React from 'react';
export interface ProfileStat { value: string; label: string; }
export interface ProfileHeaderProps {
  name: string;
  handle?: string;
  bio?: string;
  badges?: Array<'founding' | 'supporter' | 'verified'>;
  /** 3 to 4 headline numbers, e.g. { value: "412", label: "Films" }. */
  stats?: ProfileStat[];
  /** Hides the follow button on your own profile. */
  isSelf?: boolean;
  /** Shows the lock icon. For non-followers, render a private EmptyState below instead of content. */
  isPrivate?: boolean;
  following?: boolean;
  onFollow?: (following: boolean) => void;
  style?: React.CSSProperties;
}
export function ProfileHeader(props: ProfileHeaderProps): JSX.Element;

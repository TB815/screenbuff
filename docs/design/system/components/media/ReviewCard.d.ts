import * as React from 'react';
export interface ReviewCardProps {
  /** Reviewer's display name. */
  author: string;
  /** e.g. "Watched Mar 2". */
  date?: string;
  /** Title being reviewed; omit on a title page where it is implied. */
  title?: string;
  rating?: number;
  text?: string;
  /** Hides the text behind a labelled cover until tapped. */
  spoiler?: boolean;
  /** Shows the dashed "Imported" badge. */
  imported?: boolean;
  likes?: number | string;
  comments?: number | string;
  liked?: boolean;
  /** Optional sticker text on the top-right corner, e.g. "fan favorite". */
  sticker?: string;
  /** Shows a flag button that opens the report flow. */
  onReport?: () => void;
  style?: React.CSSProperties;
}
export function ReviewCard(props: ReviewCardProps): JSX.Element;

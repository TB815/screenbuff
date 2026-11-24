import * as React from 'react';
export interface TextAreaProps {
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  rows?: number;
  /** Sets the review serif (Newsreader 17/1.6). Use for review text. */
  review?: boolean;
  style?: React.CSSProperties;
}
export function TextArea(props: TextAreaProps): JSX.Element;

import { TextArea as TamaguiTextArea } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, radius } from "../tokens";

export interface TextAreaProps {
  /** Spoken name of the field, e.g. "Review". */
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** The most characters it takes. */
  maxLength?: number;
  /** Visible lines. */
  rows?: number;
  /** Set it when the user is writing a review, so the text is in the reading serif. */
  review?: boolean;
  /** Lets on-device tests (Maestro) find the field itself. */
  testID?: string;
}

/** A multi-line text field. */
export function TextArea({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  rows = 4,
  review = false,
  testID,
}: TextAreaProps) {
  const size = review ? fontSize.review : fontSize.body;
  const leading = Math.round(size * (review ? 1.6 : 1.5));
  return (
    <TamaguiTextArea
      role="textbox"
      aria-label={label}
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor="$textMuted"
      testID={testID}
      maxLength={maxLength}
      numberOfLines={rows}
      minHeight={rows * leading + 28}
      padding={14}
      borderRadius={radius.md}
      borderWidth={1}
      borderColor={{ default: "$border", focus: "$accent" }}
      backgroundColor="$surface1"
      color="$text"
      fontFamily={review ? fontFamilies.review : fontFamilies.ui}
      fontSize={size}
      lineHeight={textLineHeight(leading)}
    />
  );
}

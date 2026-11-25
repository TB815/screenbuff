import { Input, XStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { fontSize, radius } from "../tokens";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";

export interface SearchFieldProps {
  value: string;
  onChangeText(v: string): void;
  placeholder?: string;
  onSubmit?(): void;
  /** Spoken name of the field. */
  label?: string;
  /** For the phone tests (Maestro) to find the field. */
  testID?: string;
}

/** A search box with a magnifier, and a clear button once there is text. */
export function SearchField({
  value,
  onChangeText,
  placeholder = "Search",
  onSubmit,
  label = "Search movies, shows and people",
  testID,
}: SearchFieldProps) {
  return (
    <XStack
      alignItems="center"
      gap={10}
      height={48}
      paddingLeft={14}
      paddingRight={value ? 2 : 14}
      borderRadius={radius.md}
      borderWidth={1}
      borderColor="$border"
      backgroundColor="$surface1"
    >
      <Icon name="search" size={18} color="$textMuted" />
      <Input
        role="searchbox"
        aria-label={label}
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        returnKeyType="search"
        placeholder={placeholder}
        placeholderTextColor="$textMuted"
        autoCapitalize="none"
        autoCorrect={false}
        flex={1}
        minWidth={0}
        height={46}
        paddingHorizontal={0}
        borderWidth={0}
        backgroundColor="transparent"
        color="$text"
        fontFamily={fontFamilies.ui}
        fontSize={fontSize.body}
      />
      {value ? <IconButton icon="x" label="Clear search" onPress={() => onChangeText("")} /> : null}
    </XStack>
  );
}

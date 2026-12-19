import { Button as TamaguiButton, Text, View, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight } from "../tokens";
import { focusRing } from "./focus";

export interface RadioRowProps {
  label: string;
  /** A second, smaller line under the label. */
  description?: string;
  checked: boolean;
  onChange: () => void;
}

/** A full-width single-choice row for sheets and settings (report reasons). Wrap a set in role="radiogroup". */
export function RadioRow({ label, description, checked, onChange }: RadioRowProps) {
  return (
    <TamaguiButton
      role="radio"
      // This name replaces the text inside, so it has to say both lines.
      aria-label={description ? `${label}, ${description}` : label}
      aria-checked={checked}
      onPress={onChange}
      width="100%"
      minHeight={52}
      height="auto"
      paddingHorizontal={0}
      paddingVertical={8}
      flexDirection="row"
      alignItems="center"
      justifyContent="flex-start"
      gap={12}
      borderWidth={0}
      borderBottomWidth={1}
      borderBottomColor="$border"
      borderRadius={0}
      backgroundColor="transparent"
      cursor="pointer"
      {...focusRing}
    >
      <YStack flex={1}>
        <Text
          color="$text"
          fontFamily={fontFamilies.ui}
          fontSize={fontSize.body}
          lineHeight={textLineHeight(20)}
          fontWeight={fontWeight.medium}
          // A button centers its text on the web.
          textAlign="left"
        >
          {label}
        </Text>
        {description ? (
          <Text
            color="$textMuted"
            fontFamily={fontFamilies.ui}
            fontSize={fontSize.bodySm}
            lineHeight={textLineHeight(18)}
            marginTop={2}
            textAlign="left"
          >
            {description}
          </Text>
        ) : null}
      </YStack>
      <View
        width={22}
        height={22}
        flexShrink={0}
        borderRadius={11}
        borderWidth={2}
        borderColor={checked ? "$accent" : "$borderStrong"}
        alignItems="center"
        justifyContent="center"
      >
        {checked ? (
          <View width={10} height={10} borderRadius={5} backgroundColor="$accent" />
        ) : null}
      </View>
    </TamaguiButton>
  );
}

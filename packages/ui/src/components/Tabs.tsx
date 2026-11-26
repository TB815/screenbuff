import { Button as TamaguiButton, Text, XStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout } from "../tokens";
import { focusRing } from "./focus";

export interface TabsProps {
  items: string[];
  value?: string;
  onChange?: (item: string) => void;
}

/** Underlined text tabs for switching sections of a page (Reviews / Episodes / Cast). */
export function Tabs({ items, value, onChange }: TabsProps) {
  return (
    <XStack role="tablist" gap={20} borderBottomWidth={1} borderBottomColor="$border">
      {items.map((item) => {
        const on = item === value;
        return (
          <TamaguiButton
            key={item}
            role="tab"
            aria-selected={on}
            onPress={() => onChange?.(item)}
            height={layout.tapMin}
            marginBottom={-1}
            paddingHorizontal={0}
            borderWidth={0}
            borderBottomWidth={2}
            borderBottomColor={on ? "$accent" : "transparent"}
            backgroundColor="transparent"
            cursor="pointer"
            {...focusRing}
          >
            <Text
              color={on ? "$text" : "$textMuted"}
              fontFamily={fontFamilies.ui}
              fontSize={fontSize.body}
              lineHeight={textLineHeight(22)}
              fontWeight={fontWeight.semibold}
            >
              {item}
            </Text>
          </TamaguiButton>
        );
      })}
    </XStack>
  );
}

import { useState } from "react";
import { Button as TamaguiButton, Text, YStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout, radius } from "../tokens";
import { focusRing } from "./focus";
import { Icon, type IconName } from "./Icon";
import { IconButton } from "./IconButton";
import { Sheet } from "./Sheet";

export interface ActionMenuItem {
  id: string;
  label: string;
  icon?: IconName;
  /** Tints the row red (Block, Remove). */
  destructive?: boolean;
  onPress: () => void;
}

export interface ActionMenuProps {
  /** Spoken name of the "⋯" button, e.g. "More actions for Dana". */
  label: string;
  items: ActionMenuItem[];
  /** The list's title when it opens. */
  title?: string;
}

/** The "⋯" button on a review, comment or profile. It opens the list of things you can do. */
export function ActionMenu({ label, items, title = "More actions" }: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  return (
    <>
      <IconButton icon="ellipsis" label={label} onPress={() => setOpen(true)} />
      <Sheet open={open} title={title} onClose={() => setOpen(false)}>
        <YStack paddingTop={4}>
          {items.map((item) => {
            const color = item.destructive ? "$danger" : "$text";
            return (
              <TamaguiButton
                key={item.id}
                role="button"
                aria-label={item.label}
                onPress={() => {
                  setOpen(false);
                  item.onPress();
                }}
                minHeight={layout.tapMin}
                height="auto"
                paddingHorizontal={0}
                flexDirection="row"
                alignItems="center"
                justifyContent="flex-start"
                gap={12}
                borderWidth={0}
                borderRadius={radius.sm}
                backgroundColor="transparent"
                cursor="pointer"
                {...focusRing}
              >
                {item.icon ? <Icon name={item.icon} size={20} color={color} /> : null}
                <Text
                  color={color}
                  fontFamily={fontFamilies.ui}
                  fontSize={fontSize.body}
                  lineHeight={textLineHeight(20)}
                  fontWeight={fontWeight.medium}
                >
                  {item.label}
                </Text>
              </TamaguiButton>
            );
          })}
        </YStack>
      </Sheet>
    </>
  );
}

import type { ComponentProps } from "react";
import { Text } from "tamagui";
import { focusRing } from "./focus";

export type TextLinkProps = Omit<ComponentProps<typeof Text>, "href" | "tag" | "role"> & {
  /** Where it goes on the web: a real link, so it can open in a new tab and search engines follow it. */
  href: string;
  /** Phones have no address bar, so the app decides what a press does. On the web the link works without it. */
  onPress?: () => void;
};

/** Inline text that is a link. Renders an <a> on the web. */
export function TextLink({ href, onPress, children, ...rest }: TextLinkProps) {
  return (
    <Text
      // render="a" makes the web element a real <a>; native ignores both props.
      {...({ href, render: "a" } as object)}
      role="link"
      cursor="pointer"
      onPress={onPress}
      {...focusRing}
      {...rest}
    >
      {children}
    </Text>
  );
}

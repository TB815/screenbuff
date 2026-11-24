import type { ComponentProps } from "react";
import { View } from "tamagui";

export type ScreenProps = ComponentProps<typeof View>;

/** Full-height page container on the theme background. */
export function Screen(props: ScreenProps) {
  return <View flex={1} backgroundColor="$bg" {...props} />;
}

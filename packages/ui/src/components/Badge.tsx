import type { ReactNode } from "react";
import { Text, XStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontWeight, radius } from "../tokens";
import { Icon, type IconName } from "./Icon";

export type BadgeKind = "founding" | "supporter" | "verified" | "imported" | "film" | "tv";

export interface BadgeProps {
  kind?: BadgeKind;
  /** Replaces the kind's default text. */
  children?: ReactNode;
}

interface Look {
  icon?: IconName;
  text: string;
  background: string;
  color: string;
  dashed?: boolean;
  mono?: boolean;
}

const looks: Record<BadgeKind, Look> = {
  founding: {
    icon: "ticket",
    text: "Founding member",
    background: "$sticker",
    color: "$onSticker",
  },
  supporter: { icon: "heart", text: "Supporter", background: "$accentSoft", color: "$accent" },
  verified: {
    icon: "badge-check",
    text: "Verified creator",
    background: "$accent",
    color: "$onAccent",
  },
  imported: {
    icon: "download",
    text: "Imported",
    background: "transparent",
    color: "$textMuted",
    dashed: true,
  },
  film: { text: "FILM", background: "transparent", color: "$text", dashed: true, mono: true },
  tv: { text: "TV", background: "transparent", color: "$text", dashed: true, mono: true },
};

/** Small status label: profile badges, the "Imported" review marker, and the FILM / TV tags. */
export function Badge({ kind = "supporter", children }: BadgeProps) {
  const look = looks[kind];
  return (
    <XStack
      alignItems="center"
      alignSelf="flex-start"
      gap={5}
      height={24}
      paddingHorizontal={8}
      borderRadius={look.mono ? radius.xs : radius.pill}
      backgroundColor={look.background}
      borderWidth={look.dashed ? 1 : 0}
      borderStyle={look.dashed ? "dashed" : undefined}
      borderColor="$borderStrong"
    >
      {look.icon ? <Icon name={look.icon} size={13} color={look.color} /> : null}
      <Text
        color={look.color}
        fontFamily={look.mono ? fontFamilies.mono : fontFamilies.ui}
        fontSize={look.mono ? 10 : 12}
        lineHeight={textLineHeight(look.mono ? 14 : 16)}
        fontWeight={look.mono ? fontWeight.medium : fontWeight.semibold}
        letterSpacing={look.mono ? 1 : 0}
      >
        {children ?? look.text}
      </Text>
    </XStack>
  );
}

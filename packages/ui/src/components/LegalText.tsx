import { Text, XStack, YStack } from "tamagui";
import { parseLegal, type LegalInline } from "../legalMarkdown";
import { fontSize, fontWeight } from "../tokens";
import { Body } from "./Body";
import { Heading } from "./Heading";
import { TextLink } from "./TextLink";

export interface LegalTextProps {
  /** Markdown, as published. */
  body: string;
  /** The pages that exist. A link to any other of our pages is drawn as plain text. */
  published: readonly string[];
  /** Phones: open this path or address. The web's links work by themselves. */
  onLink?: (href: string) => void;
}

/** Where a link in a legal page goes, or null when it goes nowhere we allow. */
function hrefFor(target: string, published: readonly string[]): string | null {
  if (/^(https:\/\/|mailto:)/.test(target)) return target;
  if (target === "guidelines") return "/guidelines";
  return published.includes(target) ? `/legal/${target}` : null;
}

/** A published legal page. Tables become one block per row, so they also fit a phone. */
export function LegalText({ body, published, onLink }: LegalTextProps) {
  const inline = (parts: LegalInline[]) =>
    parts.map((part, i) => {
      const href = part.href ? hrefFor(part.href, published) : null;
      const weight = part.bold ? { fontWeight: fontWeight.semibold } : {};
      return href ? (
        <TextLink
          key={i}
          href={href}
          color="$accent"
          {...weight}
          {...(onLink ? { onPress: () => onLink(href) } : {})}
        >
          {part.text}
        </TextLink>
      ) : (
        <Text key={i} {...weight}>
          {part.text}
        </Text>
      );
    });

  return (
    <YStack gap={16} maxWidth={680}>
      {parseLegal(body).map((block, i) => {
        if (block.kind === "heading") {
          const top = block.level === 2;
          return (
            <Heading
              key={i}
              render={top ? "h2" : "h3"}
              fontSize={top ? 22 : 18}
              paddingTop={top ? 12 : 4}
            >
              {block.inline.map((part) => part.text).join("")}
            </Heading>
          );
        }
        if (block.kind === "text") {
          return (
            <Body key={i} color="$textSoft" whiteSpace="pre-wrap">
              {inline(block.inline)}
            </Body>
          );
        }
        if (block.kind === "list") {
          return (
            <YStack key={i} role="list" gap={8}>
              {block.items.map((item, n) => (
                <XStack key={n} role="listitem" gap={10}>
                  <Body color="$textMuted" minWidth={block.ordered ? 22 : 10}>
                    {block.ordered ? `${n + 1}.` : "•"}
                  </Body>
                  <Body color="$textSoft" flex={1} minWidth={0}>
                    {inline(item)}
                  </Body>
                </XStack>
              ))}
            </YStack>
          );
        }
        return (
          <YStack key={i} role="list" borderTopWidth={1} borderTopColor="$border">
            {block.rows.map((row, n) => (
              <YStack
                key={n}
                role="listitem"
                gap={4}
                paddingVertical={12}
                borderBottomWidth={1}
                borderBottomColor="$border"
              >
                {row.map((cell, c) =>
                  c === 0 ? (
                    <Body key={c}>{inline(cell)}</Body>
                  ) : (
                    <YStack key={c}>
                      {row.length > 2 ? (
                        <Body color="$textMuted" fontSize={fontSize.bodySm}>
                          {block.head[c]}
                        </Body>
                      ) : null}
                      <Body color="$textSoft">{inline(cell)}</Body>
                    </YStack>
                  ),
                )}
              </YStack>
            ))}
          </YStack>
        );
      })}
    </YStack>
  );
}

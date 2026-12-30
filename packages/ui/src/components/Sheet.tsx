import { type ReactNode, type Ref, useEffect, useRef } from "react";
import { KeyboardAvoidingView, Modal, Platform, ScrollView } from "react-native";
import { Button as TamaguiButton, Text, type TamaguiTextElement, View, XStack } from "tamagui";
import { fontFamilies } from "../fonts";
import { textLineHeight } from "../textLineHeight";
import { fontSize, fontWeight, layout, radius } from "../tokens";
import { focusRing } from "./focus";
import { Icon } from "./Icon";

export interface SheetProps {
  open: boolean;
  /** Also the dialog's spoken name. */
  title: string;
  onClose: () => void;
  children: ReactNode;
}

const FOCUSABLE =
  'button, [href], input, textarea, select, [role="slider"], [tabindex]:not([tabindex="-1"])';

/**
 * On a phone: a bottom sheet over a scrim. On the web: the same content as a centred dialog
 * (the web kit's "Log it" opens a Dialog, max 480 wide). It closes with the Close button, the
 * backdrop or, on the web, the Escape key.
 */
export function Sheet({ open, title, onClose, children }: SheetProps) {
  if (!open) return null;
  return Platform.OS === "web" ? (
    <WebDialog title={title} onClose={onClose}>
      {children}
    </WebDialog>
  ) : (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <NativeSheet title={title} onClose={onClose}>
        {children}
      </NativeSheet>
    </Modal>
  );
}

type Body = Omit<SheetProps, "open">;

export interface SheetHeaderProps {
  title: string;
  onClose: () => void;
  size?: number;
  /** To move a screen reader to the title. */
  titleRef?: Ref<TamaguiTextElement>;
}

/** A sheet's title and Close button, for the one sheet that can't use `Sheet` (the bot check). */
export function SheetHeader({
  title,
  onClose,
  size = fontSize.heading,
  titleRef,
}: SheetHeaderProps) {
  return (
    <XStack alignItems="center" minHeight={layout.tapMin}>
      <Text
        ref={titleRef}
        role="heading"
        flex={1}
        color="$text"
        fontFamily={fontFamilies.display}
        fontSize={size}
        lineHeight={textLineHeight(Math.round(size * 1.2))}
        fontWeight={fontWeight.bold}
      >
        {title}
      </Text>
      <TamaguiButton
        role="button"
        aria-label="Close"
        onPress={onClose}
        width={layout.tapMin}
        height={layout.tapMin}
        marginRight={-10}
        alignItems="center"
        justifyContent="center"
        borderWidth={0}
        backgroundColor="transparent"
        cursor="pointer"
        {...focusRing}
      >
        <Icon name="x" size={20} color="$textMuted" />
      </TamaguiButton>
    </XStack>
  );
}

function NativeSheet({ title, onClose, children }: Body) {
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, justifyContent: "flex-end" }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View
        testID="sheet-backdrop"
        position="absolute"
        top={0}
        left={0}
        right={0}
        bottom={0}
        backgroundColor="$scrim"
        onPress={onClose}
      />
      <View
        role="dialog"
        aria-label={title}
        aria-modal
        maxHeight="92%"
        backgroundColor="$surface1"
        borderTopLeftRadius={radius.xl}
        borderTopRightRadius={radius.xl}
        paddingTop={8}
        paddingHorizontal={16}
        // Room for the home indicator; this package has no safe-area dependency.
        paddingBottom={32}
        shadowColor="#000"
        shadowOpacity={0.4}
        shadowRadius={32}
        shadowOffset={{ width: 0, height: -8 }}
        style={{ elevation: 24 }}
      >
        <View
          width={36}
          height={4}
          borderRadius={2}
          backgroundColor="$borderStrong"
          alignSelf="center"
          marginBottom={8}
        />
        <SheetHeader title={title} onClose={onClose} />
        <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

function WebDialog({ title, onClose, children }: Body) {
  const panel = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    // Move focus into the dialog, and put it back where it was when the dialog closes.
    const first = panel.current?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? panel.current)?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !panel.current) return;
      // Keep Tab inside the dialog.
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const firstItem = items[0]!;
      const lastItem = items[items.length - 1]!;
      if (e.shiftKey && document.activeElement === firstItem) {
        e.preventDefault();
        lastItem.focus();
      } else if (!e.shiftKey && document.activeElement === lastItem) {
        e.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      before?.focus?.();
    };
  }, []);

  return (
    <View
      // "fixed" is web-only; the type only lists absolute and relative.
      position={"fixed" as "absolute"}
      top={0}
      left={0}
      right={0}
      bottom={0}
      // Above the Wrapped player (250), which opens the share sheet.
      zIndex={300}
      alignItems="center"
      justifyContent="center"
      padding={24}
    >
      <View
        testID="sheet-backdrop"
        position="absolute"
        top={0}
        left={0}
        right={0}
        bottom={0}
        backgroundColor="$scrim"
        onPress={onClose}
      />
      <View
        ref={panel as never}
        role="dialog"
        aria-label={title}
        aria-modal
        tabIndex={-1}
        // Positioned, so it paints above the (absolutely positioned) scrim instead of under it.
        position="relative"
        width="100%"
        maxWidth={480}
        maxHeight="100%"
        // "auto": a scrollbar only when the content is taller than the window.
        overflow={"auto" as "scroll"}
        backgroundColor="$surface1"
        borderRadius={radius.xl}
        paddingTop={16}
        paddingHorizontal={24}
        paddingBottom={24}
        boxShadow="0 8px 24px rgba(0, 0, 0, 0.32)"
        outlineWidth={0}
      >
        <SheetHeader title={title} onClose={onClose} size={fontSize.title} />
        {children}
      </View>
    </View>
  );
}

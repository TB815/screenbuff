import { useRef, useState } from "react";
import { XStack, YStack } from "tamagui";
import { Body } from "./Body";
import { Button } from "./Button";
import { CheckboxRow } from "./CheckboxRow";
import { Heading } from "./Heading";
import { TextField } from "./TextField";
import { TextLink } from "./TextLink";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** The month and year someone typed, or null when it isn't one up to `now`. */
export function parseBirth(
  month: string,
  year: string,
  now: Date,
): { month: number; year: number } | null {
  if (!/^\s*\d{1,2}\s*$/.test(month) || !/^\s*\d{4}\s*$/.test(year)) return null;
  const m = Number(month);
  const y = Number(year);
  if (m < 1 || m > 12 || y < 1900) return null;
  if (y * 12 + m > now.getFullYear() * 12 + now.getMonth() + 1) return null;
  return { month: m, year: y };
}

export interface JoinFormProps {
  /** Has an account from before this step existed: they get links to their data instead of "No thanks". */
  existing: boolean;
  /** Sends the answers. False when it didn't work; the page moves on by itself when it did. */
  onJoin: (birth: { month: number; year: number }) => Promise<boolean>;
  /** Phones: open this path. The web's links work by themselves. */
  onLink?: (href: string) => void;
  /** A new person changed their mind: delete the account that signing in made. */
  onLeave: () => void;
  leaving?: boolean;
  /** Why leaving didn't work. */
  leaveError?: string | undefined;
}

/**
 * The join step: when someone was born, and what they agree to. It never says why it asks for the date or
 * what the limit is, and everyone confirms it, so nobody is told the right answer and a slip can't cost
 * someone their account.
 */
export function JoinForm({
  existing,
  onJoin,
  onLink,
  onLeave,
  leaving = false,
  leaveError,
}: JoinFormProps) {
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [terms, setTerms] = useState(false);
  const [checks, setChecks] = useState(false);
  const [birth, setBirth] = useState<{ month: number; year: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  // On the web, reading opens a new tab, so what was typed here isn't lost.
  const link = (href: string, label: string, reading = false) => (
    <TextLink
      href={href}
      color="$accent"
      {...(onLink
        ? { onPress: () => onLink(href) }
        : reading
          ? { target: "_blank", rel: "noopener" }
          : {})}
    >
      {label}
    </TextLink>
  );
  const problem = error ? (
    <Body role="alert" color="$danger">
      {error}
    </Body>
  ) : null;

  function next() {
    const parsed = parseBirth(month, year, new Date());
    if (!parsed) return setError("Enter a month from 1 to 12 and a 4-digit year, like 4 and 1990.");
    if (!terms || !checks) return setError("Tick both boxes to use Screenbuff.");
    setError(null);
    setBirth(parsed);
  }

  async function send() {
    if (!birth || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    const worked = await onJoin(birth).catch(() => false);
    sending.current = false;
    // When it worked the page is on its way out: stay busy.
    if (worked) return;
    setBusy(false);
    setError("That didn't go through. Try again in a moment.");
  }

  if (birth) {
    return (
      <YStack gap={20}>
        <Heading render="h1">{`${MONTHS[birth.month - 1]} ${birth.year}. Is that right?`}</Heading>
        <Body color="$textSoft">Check the month and year you were born before you go on.</Body>
        {problem}
        <Button label="Yes, that's right" loading={busy} onPress={() => void send()} />
        <Button
          label="Change it"
          variant="secondary"
          disabled={busy}
          onPress={() => {
            setBirth(null);
            setError(null);
          }}
        />
      </YStack>
    );
  }

  return (
    <YStack gap={20}>
      <Heading render="h1">Before you start</Heading>
      <YStack gap={8} role="group" aria-label="When were you born?">
        <Body>When were you born?</Body>
        <XStack gap={12}>
          <YStack flex={1}>
            <TextField
              label="Month (1 to 12)"
              value={month}
              onChangeText={setMonth}
              keyboardType="number-pad"
              maxLength={2}
              testID="birth-month"
            />
          </YStack>
          <YStack flex={1}>
            <TextField
              label="Year"
              value={year}
              onChangeText={setYear}
              keyboardType="number-pad"
              maxLength={4}
              testID="birth-year"
            />
          </YStack>
        </XStack>
        <Body color="$textMuted">We don&apos;t save or show the date.</Body>
      </YStack>
      <YStack gap={8}>
        <CheckboxRow
          label="I agree to the Terms and Community Guidelines, and I've read the Privacy Policy."
          checked={terms}
          onChange={setTerms}
        />
        <Body color="$textSoft">
          Read them: {link("/legal/terms", "Terms", true)},{" "}
          {link("/guidelines", "Community Guidelines", true)},{" "}
          {link("/legal/privacy", "Privacy Policy", true)}
        </Body>
      </YStack>
      <CheckboxRow
        label="I agree that what I post may be sent to OpenAI and Anthropic to check it for rule-breaking and spoilers."
        checked={checks}
        onChange={setChecks}
      />
      {problem}
      <Button label="Continue" disabled={leaving} onPress={next} />
      {existing ? (
        <Body color="$textSoft">
          Don&apos;t agree? Your options: {link("/settings/export", "Download your data")} or{" "}
          {link("/settings/account", "Delete my account")}.
        </Body>
      ) : (
        <Button
          label="No thanks, delete my account"
          variant="ghost"
          loading={leaving}
          onPress={onLeave}
        />
      )}
      {leaveError ? (
        <Body role="alert" color="$danger">
          {leaveError}
        </Body>
      ) : null}
    </YStack>
  );
}

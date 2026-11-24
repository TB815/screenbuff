// Reads sign-in codes from Mailpit, the local Supabase stack's fake inbox.
const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";

interface MailpitSummary {
  ID: string;
}

async function messageIds(email: string): Promise<string[]> {
  const query = encodeURIComponent(`to:"${email}"`);
  const response = await fetch(`${MAILPIT_URL}/api/v1/search?query=${query}`);
  if (!response.ok) throw new Error(`Mailpit search failed: ${response.status}`);
  const body = (await response.json()) as { messages: MailpitSummary[] | null };
  return (body.messages ?? []).map((message) => message.ID);
}

/** Every message ID already in the inbox for this address, so a later wait can skip them. */
export async function seenMessages(email: string): Promise<Set<string>> {
  return new Set(await messageIds(email));
}

/** Waits for a new email to this address and returns the 6-digit code in it. */
export async function waitForCode(email: string, seen: Set<string>): Promise<string> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const fresh = (await messageIds(email)).find((id) => !seen.has(id));
    if (fresh) {
      const response = await fetch(`${MAILPIT_URL}/api/v1/message/${fresh}`);
      const message = (await response.json()) as { Text: string; HTML: string };
      const code = /\b(\d{6})\b/.exec(`${message.Text}\n${message.HTML}`)?.[1];
      if (!code) throw new Error("The sign-in email had no 6-digit code in it.");
      return code;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No sign-in email reached ${email} within 15 seconds.`);
}

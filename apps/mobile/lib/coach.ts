import * as SecureStore from "expo-secure-store";

// The "Pick your Top 5" tip shows once per phone (the web keeps the same flag in localStorage).
// Secure storage is the only on-device store the app already has; this flag isn't secret.
const COACH_KEY = "screenbuff.coach.top5";

export async function coachSeen(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(COACH_KEY)) === "1";
  } catch {
    return false;
  }
}

export function markCoachSeen(): void {
  // If it can't be saved, the tip may show once more, which is fine.
  SecureStore.setItemAsync(COACH_KEY, "1").catch(() => undefined);
}

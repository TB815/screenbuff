import { JOIN_PAUSE_KEY, joinPaused } from "@screenbuff/db";
import * as SecureStore from "expo-secure-store";

// The join question stays closed on this phone for a day after someone was too young (the web keeps the
// same time in localStorage). Secure storage is the only on-device store the app already has.

export async function isJoinPaused(): Promise<boolean> {
  try {
    return joinPaused(await SecureStore.getItemAsync(JOIN_PAUSE_KEY), Date.now());
  } catch {
    return false;
  }
}

export async function pauseJoin(): Promise<void> {
  // If it can't be saved, the account is gone either way.
  await SecureStore.setItemAsync(JOIN_PAUSE_KEY, String(Date.now())).catch(() => undefined);
}

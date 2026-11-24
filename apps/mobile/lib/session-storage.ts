import type { SupportedStorage } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";

// The phone's secure store (Keychain on iOS, Keystore-encrypted storage on Android) is meant
// for values up to 2048 bytes, and a Supabase session is bigger than that. So each value is
// split into chunks that fit: "<key>.0", "<key>.1", ... plus "<key>.count" saying how many.
const MAX_BYTES = 2048;

function utf8Bytes(codePoint: number): number {
  if (codePoint < 0x80) return 1;
  if (codePoint < 0x800) return 2;
  if (codePoint < 0x10000) return 3;
  return 4;
}

/** Splits a value into pieces of at most MAX_BYTES each, never cutting a character in half. */
function chunk(value: string): string[] {
  const chunks: string[] = [];
  let current = "";
  let size = 0;
  for (const character of value) {
    const characterBytes = utf8Bytes(character.codePointAt(0) ?? 0);
    if (size + characterBytes > MAX_BYTES) {
      chunks.push(current);
      current = "";
      size = 0;
    }
    current += character;
    size += characterBytes;
  }
  chunks.push(current);
  return chunks;
}

const countKey = (key: string) => `${key}.count`;
const chunkKey = (key: string, index: number) => `${key}.${index}`;

async function storedCount(key: string): Promise<number> {
  const count = Number(await SecureStore.getItemAsync(countKey(key)));
  return Number.isInteger(count) && count > 0 ? count : 0;
}

async function deleteChunks(key: string, from: number, to: number): Promise<void> {
  for (let index = from; index < to; index++) {
    await SecureStore.deleteItemAsync(chunkKey(key, index));
  }
}

/** Supabase session storage backed by expo-secure-store. */
export const sessionStorage: SupportedStorage = {
  async getItem(key) {
    const count = await storedCount(key);
    if (count === 0) return null;
    const parts: string[] = [];
    for (let index = 0; index < count; index++) {
      const part = await SecureStore.getItemAsync(chunkKey(key, index));
      // A missing piece means the value is damaged; treat it as signed out.
      if (part === null) return null;
      parts.push(part);
    }
    return parts.join("");
  },

  async setItem(key, value) {
    const previous = await storedCount(key);
    const chunks = chunk(value);
    for (const [index, part] of chunks.entries()) {
      await SecureStore.setItemAsync(chunkKey(key, index), part);
    }
    await SecureStore.setItemAsync(countKey(key), String(chunks.length));
    await deleteChunks(key, chunks.length, previous);
  },

  async removeItem(key) {
    const count = await storedCount(key);
    await SecureStore.deleteItemAsync(countKey(key));
    await deleteChunks(key, 0, count);
  },
};

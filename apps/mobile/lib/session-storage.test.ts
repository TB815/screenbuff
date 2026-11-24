import { beforeEach, describe, expect, it, vi } from "vitest";

// A fake secure store: a plain map, with the same 2048-byte limit the real one warns about.
const store = new Map<string, string>();
vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async (key: string) => store.get(key) ?? null),
  setItemAsync: vi.fn(async (key: string, value: string) => {
    store.set(key, value);
  }),
  deleteItemAsync: vi.fn(async (key: string) => {
    store.delete(key);
  }),
}));

const { sessionStorage } = await import("./session-storage");

const bytes = (value: string) => new TextEncoder().encode(value).length;

beforeEach(() => store.clear());

describe("sessionStorage", () => {
  it("round-trips a 5,000-character value intact", async () => {
    const value = Array.from({ length: 5000 }, (_, i) => "abcdefghij"[i % 10]).join("");
    await sessionStorage.setItem("sb-auth-token", value);
    expect(await sessionStorage.getItem("sb-auth-token")).toBe(value);
    // It really was split: no single stored entry is over the secure store's limit.
    expect(store.size).toBeGreaterThan(2);
    for (const stored of store.values()) expect(bytes(stored)).toBeLessThanOrEqual(2048);
  });

  it("keeps multi-byte characters whole across chunk boundaries", async () => {
    const value = "é🎬".repeat(1500);
    await sessionStorage.setItem("sb-auth-token", value);
    expect(await sessionStorage.getItem("sb-auth-token")).toBe(value);
    for (const stored of store.values()) expect(bytes(stored)).toBeLessThanOrEqual(2048);
  });

  it("removeItem deletes every chunk", async () => {
    await sessionStorage.setItem("sb-auth-token", "x".repeat(5000));
    await sessionStorage.removeItem("sb-auth-token");
    expect(store.size).toBe(0);
    expect(await sessionStorage.getItem("sb-auth-token")).toBeNull();
  });

  it("drops leftover chunks when a shorter value replaces a longer one", async () => {
    await sessionStorage.setItem("sb-auth-token", "x".repeat(5000));
    await sessionStorage.setItem("sb-auth-token", "short");
    expect(await sessionStorage.getItem("sb-auth-token")).toBe("short");
    expect(store.size).toBe(2);
  });

  it("returns null for a key that was never set", async () => {
    expect(await sessionStorage.getItem("missing")).toBeNull();
  });
});

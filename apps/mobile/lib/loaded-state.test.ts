import type { Loaded, ScreenbuffClient } from "@screenbuff/db";
import { describe, expect, it, vi } from "vitest";
import { changed, createLoader, loadAs, shown, withAnswer } from "./loaded-state";

const load = () => {};
const other = () => {};
const ok = (data: string): Loaded<string> => ({ status: "ok", data });
const offline: Loaded<string> = { status: "unavailable" };

describe("what a screen shows", () => {
  it("keeps what is showing when a refresh fails", () => {
    const first = withAnswer(null, { load, userId: "ann", value: ok("Ann's words") });
    const after = withAnswer(first, { load, userId: "ann", value: offline });
    expect(shown(after, load, "ann")).toEqual(ok("Ann's words"));
  });

  it("never shows one person's answer to the next, even when theirs can't load", () => {
    const anns = withAnswer(null, { load, userId: "ann", value: ok("Ann's words") });
    expect(shown(anns, load, null)).toBeNull();
    expect(shown(anns, load, "bob")).toBeNull();
    const bobs = withAnswer(anns, { load, userId: "bob", value: offline });
    expect(shown(bobs, load, "bob")).toEqual(offline);
  });

  it("starts over when it is asked for something else", () => {
    const first = withAnswer(null, { load, userId: "ann", value: ok("One") });
    expect(shown(first, other, "ann")).toBeNull();
    expect(withAnswer(first, { load: other, userId: "ann", value: offline }).value).toEqual(
      offline,
    );
  });

  it("puts something just saved on screen, only where it belongs", () => {
    const first = withAnswer(null, { load, userId: "ann", value: ok("Old") });
    const edit = () => "New";
    expect(shown(changed(first, load, "ann", edit), load, "ann")).toEqual(ok("New"));
    expect(changed(first, load, "bob", edit)).toBe(first);
    expect(changed(null, load, "ann", edit)).toBeNull();
    const failed = withAnswer(null, { load, userId: "ann", value: offline });
    expect(changed(failed, load, "ann", edit)).toBe(failed);
  });
});

describe("loadAs", () => {
  const clientWith = (session: object | null, error: Error | null = null) => {
    const getSession = vi.fn(async () => ({ data: { session }, error }));
    return { client: { auth: { getSession } } as unknown as ScreenbuffClient, getSession };
  };

  it("doesn't load as a visitor when the sign-in can't be read: your held words would be missing", async () => {
    for (const { client } of [clientWith(null, new Error("fetch failed")), clientWith(null)]) {
      const read = vi.fn(async () => ok("Without your words"));
      expect(await loadAs(client, "ann", read)).toEqual(offline);
      expect(read).not.toHaveBeenCalled();
    }
  });

  it("loads with a sign-in, and for a visitor without looking for one", async () => {
    expect(await loadAs(clientWith({}).client, "ann", async () => ok("Yours"))).toEqual(
      ok("Yours"),
    );
    const visitor = clientWith(null);
    expect(await loadAs(visitor.client, null, async () => ok("Public"))).toEqual(ok("Public"));
    expect(visitor.getSession).not.toHaveBeenCalled();
  });

  it("turns a failed load into 'unavailable'", async () => {
    const fails = () => Promise.reject(new Error("no connection"));
    expect(await loadAs(clientWith({}).client, "ann", fails)).toEqual(offline);
  });
});

describe("createLoader", () => {
  const ann = { load, userId: "ann" };
  /** A load that answers when told to. */
  const slow = () => {
    let answer: (value: Loaded<string>) => void = () => {};
    const promise = new Promise<Loaded<string>>((resolve) => (answer = resolve));
    return { read: () => promise, answer };
  };
  const ready = async () => {
    const loader = createLoader<string>();
    await loader.load(ann, async () => ok("Version 1"));
    return loader;
  };

  it("keeps a change when a load that began before it answers late, and that load still ends", async () => {
    const loader = await ready();
    const late = slow();
    const reloading = loader.load(ann, late.read);
    loader.change(ann, () => "Version 2");
    late.answer(ok("Version 1"));
    await reloading;
    expect(shown(loader.get(), load, "ann")).toEqual(ok("Version 2"));
  });

  it("shows what a load started after the change brings, and the older one waits for it", async () => {
    const loader = await ready();
    const [before, after] = [slow(), slow()];
    const first = loader.load(ann, before.read);
    loader.change(ann, () => "Saved");
    const second = loader.load(ann, after.read);
    before.answer(ok("Old"));
    let ended = false;
    void first.then(() => (ended = true));
    await Promise.resolve();
    expect(ended).toBe(false);
    after.answer(ok("Fresh"));
    await Promise.all([first, second]);
    expect(shown(loader.get(), load, "ann")).toEqual(ok("Fresh"));
  });

  it("never drops a load when there is nothing on screen to change, or it is for someone else", async () => {
    const empty = createLoader<string>();
    const first = slow();
    const loading = empty.load(ann, first.read);
    empty.change(ann, () => "Nothing to change");
    first.answer(ok("First"));
    await loading;
    expect(shown(empty.get(), load, "ann")).toEqual(ok("First"));

    const loader = await ready();
    const bobs = slow();
    const loadingBob = loader.load({ load, userId: "bob" }, bobs.read);
    loader.change(ann, () => "Ann's late save");
    bobs.answer(ok("Bob's"));
    await loadingBob;
    expect(shown(loader.get(), load, "bob")).toEqual(ok("Bob's"));
  });

  it("tells the screen, and starts over when cleared", async () => {
    const loader = await ready();
    const heard = vi.fn();
    const stop = loader.subscribe(heard);
    loader.clear();
    expect(loader.get()).toBeNull();
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    loader.clear();
    expect(heard).toHaveBeenCalledTimes(1);
  });
});

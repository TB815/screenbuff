import { describe, expect, it } from "vitest";
import { inviteChoices, inviteErrorCopy } from "./list-invites";
import { ListError } from "./lists";

const person = (username: string, display_name: string | null = null) => ({
  id: username,
  username,
  display_name,
  avatar_url: null,
});
const dana = person("dana", "Dana Okafor");
const leo = person("leo_99");
const base = { friends: [dana, leo], members: [], ownerUsername: "Me_Owner" };

describe("inviteChoices", () => {
  it("suggests every friend until something is typed", () => {
    expect(inviteChoices({ ...base, text: "" })).toEqual({
      query: "",
      shown: [dana, leo],
      isMember: false,
      typed: null,
    });
  });

  it("matches usernames and names, ignoring case and a leading @", () => {
    expect(inviteChoices({ ...base, text: " @LEO " }).shown).toEqual([leo]);
    expect(inviteChoices({ ...base, text: "okafor" }).shown).toEqual([dana]);
  });

  it("offers a full username that isn't suggested", () => {
    expect(inviteChoices({ ...base, text: "@Stranger" }).typed).toBe("stranger");
    expect(inviteChoices({ ...base, text: "dana" }).typed).toBeNull();
    expect(inviteChoices({ ...base, text: "no" }).typed).toBeNull();
    expect(inviteChoices({ ...base, text: "me_owner" }).typed).toBeNull();
  });

  it("leaves out people already on the list", () => {
    const choices = inviteChoices({ ...base, members: [dana], text: "dana" });
    expect(choices).toMatchObject({ shown: [], isMember: true, typed: null });
  });

  it("waits for the friends to load before offering a typed name", () => {
    expect(inviteChoices({ ...base, friends: null, text: "stranger" }).typed).toBeNull();
  });
});

describe("inviteErrorCopy", () => {
  it("treats an unknown username as a typing mistake", () => {
    expect(inviteErrorCopy(new ListError("user_not_found"))).toBe(
      "There's no account with that username.",
    );
    expect(inviteErrorCopy(new ListError("not_a_friend"))).toBe(
      "You can only invite people who follow you back.",
    );
  });
});

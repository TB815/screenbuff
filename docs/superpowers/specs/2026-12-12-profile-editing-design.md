# Edit profile and change username: short design

_Approved by Tyler on 2026-12-12. A small gap from the original plan (main spec §4: public
profiles)._

**Intent.** People can't change their name or bio after sign-up, or change their username at all.
This adds both, on the website and the phone app.

**Goals.** An Edit profile screen (display name, bio, username). Safe username changes: old links
keep working for a while, and nobody can grab the old name to pretend to be someone.

**Non-goals.** Profile pictures. **Tyler's decision (option A):** pictures come with piece 5
part 2's automatic image checks. Until then everyone keeps the coloured circle with their initial.

**Anti-goals.** Someone taking a person's just-released name to impersonate them. The website
and phone applying different rules. Limited or suspended accounts getting a way around their limits.

**Approaches.** One sensible way: the database enforces every rule in the existing
`claim_username` function, so the website, phone and any direct call behave the same. Doing the
checks only in the apps was rejected, because anyone can call the database directly.

## What was decided

- **Where:** Settings gets **Edit profile** (website `/settings/profile`, phone `settings/profile`).
  Your own profile page gets an **Edit profile** button that opens it.
- **Fields:** display name (up to 50 characters), bio (up to 300), username. Empty name or bio
  means none.
- **Existing rules still apply:** limited and suspended accounts can't change their name, bio or
  username ("Your account is limited right now, so you can't post this."), and new accounts can't
  put links in their bio ("Links unlock after you've been here a few days.").
- **Username changes (Tyler agreed):**
  - Once every 30 days. The screen says when you can next change it.
  - The username picked at sign-up doesn't start the 30 days. Neither does picking a new one after
    a moderator removed your profile.
  - Your old name is **held for you for 30 days**: nobody else can take it, and `/u/oldname`
    forwards to your new profile on the website and the phone app.
  - _(Claude's call, Tyler agreed)_ Within those 30 days you can switch back to your old name, even
    though the 30-day limit hasn't passed.
  - After 30 days the old link stops working and the name is free.
  - A name a moderator removed stays blocked forever, as today.
  - The forward never points to a suspended or banned account.

## Claude's calls

- Switching back to your held name also counts as a change, so it starts a new 30 days.
- Deleting an account frees its held names at once, the same as its current username.
- Only the main profile address forwards (`/u/oldname`), not its followers and following pages.
- The forward is temporary (a 307 redirect on the website), since the name will be freed.

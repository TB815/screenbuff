# Screenbuff launch test checklist

The full hands-on test of the app before launch. Tyler and Claude go down it together, one line
at a time, once the app is close to finished. Tick each box when it passes. When something fails,
write what you saw next to it (a screenshot helps) and Claude fixes it before you move on.

Each check says **where** to do it, **what to do**, and **what should happen**. "Both phones"
means a real iPhone and a real Android phone. "Website" means the live site in a desktop browser
unless it says otherwise.

The automated tests already run most of these on every change. This pass is for what only a
person can judge: does it look right, does it feel right, does it work on a real phone, a real
email inbox and real link previews.

---

## 0. Get ready

- [ ] **Devices:** a computer (Chrome, plus Safari or Firefox), a real iPhone, a real Android
      phone. Install the latest phone build on both (Claude makes it).
- [ ] **Test accounts.** Make these with real email addresses you can open (step 1 must be done
      first). Write their usernames here so we both know which is which:
  - **A** (public, normal user): `__________`
  - **B** (public, normal user): `__________`
  - **C** (private account): `__________`
  - **Staff:** `tylerb` (already staff)
- [ ] **Brand-new account:** keep one more email address unused, for the first-time sign-up test
      in section 2.
- [ ] **Clean-up plan:** at the end, delete the test accounts (section 14) so they don't show up
      for real people.

---

## 1. Sign up and sign in

- [ ] **Email code arrives (website).** Sign up with a new email. The email arrives within a
      minute, says "Your sign-in code", shows a 6-digit code, and isn't in spam.
- [ ] **Code works.** Typing the code signs you in.
- [ ] **Join step (website and both phones; it must be switched on).** After the code you see "Before you
      start". Continue doesn't work until the month, the year and both boxes are filled in. The links open
      the real terms, guidelines and privacy policy. After "Yes, that's right" you pick a username.
- [ ] **Too young.** With a new email address, say you were born five years ago: "Sorry, you can't use
      Screenbuff right now". Signing in again on that device shows the same. Use a phone or browser you
      don't need for new accounts that day.
- [ ] **Wrong code.** Type a wrong code: a clear error, no crash, you can try again.
- [ ] **Expired code.** Wait more than 10 minutes, then use the code: it's refused with a clear
      message, and you can ask for a new one.
- [ ] **Same on both phones.** Sign in with email on the iPhone and the Android phone.
- [ ] **Sign in with Apple** (once set up): on the iPhone and the website.
- [ ] **Sign in with Google** (once set up): on both phones and the website.
- [ ] **Sign out and back in** on each device. You come back to the same account and data.
- [ ] **Opening the app without a connection** (both phones). Signed in, close the app for over an
      hour, turn on airplane mode and open it: after about 15 seconds it says "We can't connect right
      now", not the sign-in screen. "Try again" is busy for a moment, then can be pressed again.
- [ ] **The connection comes back.** Turn airplane mode off. "Try again" takes you straight in. If you
      press nothing, it gets in by itself within a minute or two. On a very slow connection that
      screen may show, then goes away by itself.
- [ ] **A link straight to a Top 5 editor** (phone, app closed): it opens the editor with your picks.
- [ ] **Looking around signed out** (website and both phones, also right after signing out): search, title
      pages, reviews and public profiles open normally, without an endless loading screen or "We can't
      connect right now".
- [ ] **Signed out, private pages send you to sign-in:** open `/home`, `/settings/account` and
      `/notifications` while signed out.

## 2. First-time experience (new account)

Use the unused email from step 0.

- [ ] **Pick a username.** Taken names, too-long names and odd characters give clear messages.
- [ ] **Losing the connection during setup** (phone). Turn on airplane mode right after "Save
      username". Press "Try again" once offline and once online: you go on to favorites, never back
      to "Pick your username".
- [ ] **Pick favorites.** Choose a few favorite movies and shows.
- [ ] **Streaming services.** Choose a few; skipping works too.
- [ ] **Optional import.** The import step can be skipped.
- [ ] **Lands on Home.** After setup you land on a simple Home screen that makes the next step
      obvious (find something, rate it).
- [ ] **Nothing overwhelming.** Deeper features (lists, Top 5, stats) aren't all pushed at a
      new person at once.
- [ ] **Leaving halfway.** Close the app mid-setup and reopen it: you return to where you were,
      and you can't skip the username step.

## 3. Search, title and person pages

- [ ] **Search** finds movies, shows, people, users and lists. Try a typo ("brekaing bad") and
      a partial name. Results come back quickly.
- [ ] **Movie page:** poster, synopsis, cast and crew, community rating with its spread, popular
      reviews. A wrong address (wrong name after the number) jumps to the right page.
- [ ] **Show page:** the same, plus the Best Episodes section.
- [ ] **Best Episodes page** (`/tv/{show}/best-episodes`): a show with fewer than 3 people's Top
      5s says "Not enough fan picks yet. Be one of the first." A show with 3 or more lists up to
      10 episodes with their share and number of fans. Signed out, the button says "Join
      Screenbuff…"; signed in, it says "Pick your Top 5" and opens the show.
- [ ] **Person page:** full filmography, "you've seen X of Y", the filter to unseen titles.
- [ ] **TMDB credit** shows in the footer (and the official TMDB logo, once swapped in).
- [ ] **Where to watch** (piece 8) on several movie and TV pages: the lines match what the real
      services show today; your own services say "· one of your services"; something not streaming
      says "Not streaming right now."; the JustWatch credit shows. Same on the phone.
- [ ] **Budget and box office** show in a movie's Details tab when TMDB knows them, and are hidden
      when it doesn't. (No showtimes or ticket links at launch: Tyler's decision, 2026-12-14.)

## 4. Logging, rating and reviewing

Do these with account A on the website, then repeat the starred ones (★) on both phones.

- [ ] ★ **Log a movie:** date watched, a half-star rating (try 0.5 and 4.5), a short review, the
      like heart. It appears in the diary and on the movie page.
- [ ] ★ **Rewatch:** log the same movie again with the rewatch flag. The diary shows both, marked
      as a rewatch.
- [ ] **Edit and delete a log.** Changes show everywhere; a deleted log disappears everywhere.
- [ ] ★ **Spoiler review:** tick "contains spoilers". Other people see it blurred until they tap.
- [ ] ★ **Log a TV show with a Top 5:** rank 5 episodes, add a short note to one. They show on
      the review as a highlight reel, in order.
- [ ] **Reorder the Top 5** by dragging (iPhone especially: this can't be fully tested on a
      computer).
- [ ] **Episode check-offs and season reviews** are there for people who want them, and never
      required.
- [ ] **Five Favorites:** set five favorite movies and five favorite shows; they show on the
      profile.
- [ ] **Diary:** shows everything you watched by date, rewatches included.
- [ ] **Watchlist:** add and remove movies and shows. (Filter by "on my services" once piece 8 is
      built.)
- [ ] **Links in a review from a brand-new account** are refused with "Links unlock after you've
      been here a few days."

## 5. Lists

- [ ] **Make a list** (ranked and unranked), with notes on entries. Rename it, reorder it, delete
      an entry.
- [ ] **Drag to reorder** on the iPhone and the Android phone.
- [ ] **Like and comment** on someone else's list.
- [ ] **Collaborative lists.** Invite another account to a list; they can add entries, and the
      list shows both people.

## 6. Following, private accounts and the feed

Accounts A, B and C. Two browsers (or a browser and a phone) make this easier.

- [ ] **Follow a public account.** A follows B: it takes effect at once. When B logs something,
      it appears in A's Home feed.
- [ ] **Private account hides things.** Signed out, and as A (not following), open C's profile:
      only name, picture and @username show. Reviews, diary, lists, watchlist, Top 5s, likes,
      Stats and follower lists are all hidden, and follower counts show zero.
- [ ] **Follow request.** A follows C: the button reads "Requested". C sees the request in
      Settings, Requests. A can cancel it.
- [ ] **Approve.** C approves A. A can now see all of C's activity, including Stats.
- [ ] **Remove a follower.** C removes A: A loses access again.
- [ ] **Private to public.** C turns public: any waiting requests are approved automatically.
- [ ] **Public to private.** C turns private again: people already following stay approved.
- [ ] **Followers and following pages** show the right people, and hide them on a private account
      you can't see.

## 7. Comments, likes, @mentions and notifications

- [ ] **Comment on a review** and like it, from a second account.
- [ ] **@mention** another account in a comment: they get a notification in the bell.
- [ ] **A mention can't reveal a private account:** mentioning someone on C's review when they
      can't see C sends them nothing.
- [ ] **Notification settings:** turn one notification type off; the next one of that type doesn't
      arrive. Turn it back on.
- [ ] **You always see comments on your own reviews**, even from private accounts you haven't
      approved, and you can remove them.
- [ ] **Bell count** goes up with new notifications and clears when you open them.

## 8. Safety tools

Accounts A and B, plus `tylerb` for the moderator side.

- [ ] **Block.** A blocks B. Each sees "This account isn't available." on the other's profile, and
      B's activity is gone from A's feed. Unblock works.
- [ ] **Mute.** A mutes B: B's activity disappears from A's feed, but B can still see A. Unmute
      works.
- [ ] **Muted words.** A adds a muted word: comments containing it are hidden for A.
- [ ] **Report.** B reports A's review with a reason and a note. The reporter stays anonymous.
- [ ] **Moderator queue.** As `tylerb`, open Moderation (`/admin` on the website; Settings,
      Moderation on the phone). The report is in the Queue with the author's history.
- [ ] **Remove.** Press Remove: A's review text disappears (the rating stays), and A sees a
      notice across the top of Home the next time they open the app.
- [ ] **Undo.** In Recent actions, press Undo: the review comes back.
- [ ] **Limit, suspend, ban.** On a spare test account: Limit stops posting text ("Your account
      is limited right now…"); Suspend stops sign-in with the support email message and hides
      the profile; Undo lifts each one.
- [ ] **Daily limits:** a new account can't post more than 10 comments a day.
- [ ] **Community guidelines** page opens from the footer and from Settings.

### 8b. Automatic checks

Do this once the checks are switched on ("Switching everything on, in order" in `docs/runbook.md`).

- [ ] **First:** the privacy policy is published (section 14), or only you and your test accounts use
      the app. If neither is true, the checks must be off.

Use A and B, not `tylerb`: staff posts are never held. Repeat the starred ones (★) on both phones.

**An easy way to get a post held for longer:** as A, write the same harmless review ("Such a good
evening at the movies.") on three different movies. With Claude off, the third one needs a person. (With
Claude on, Claude reads it first and may simply approve it.) For cases that
are hard to cause by hand (someone at risk, a wave of ratings, a note from Claude), Claude sets up
pretend ones on a test copy.

*What the writer and others see*

- [ ] ★ **A normal post appears.** A writes a friendly review. A sees it at once; B sees it within a
      minute. The star rating shows straight away.
- [ ] ★ **A held review.** A sees "Only you can see this while we check it." B sees the rating but
      not the words. While it is held there is no Comments link and no comment box.
- [ ] ★ **Saving never erases held words.** Reopen the held review, change only the rating and save:
      the words are still there. Do the same with a held bio, a held list note and a held Top 5 note.
- [ ] ★ **The same in airplane mode,** and after the app has been in the background for over an hour.
      The form keeps your words or says it couldn't load. It never opens empty.
- [ ] ★ **A removed post.** `tylerb` removes a held review: A gets a notice on Home. When A opens the
      form again, the words are still there to change. Do the same with a removed bio (Edit profile), a
      removed list note and a removed Top 5 note.
- [ ] **Notifications wait.** A held comment on B's review doesn't notify B. After Approve, B gets one
      notification, not two.
- [ ] ★ **Switching accounts.** Sign out and in as someone else: nothing of the first person's held
      words shows. Do it again on a slow connection (weak mobile data), where the first person's words
      could arrive late.
- [ ] **Someone at risk** (test copy): the writer privately sees the line about calling or texting
      988. Nobody else sees it, and there is no removal notice.
- [ ] ★ **Someone at risk, removed** (test copy): the case offers only **Approve** and **Remove**. After
      **Remove** the writer's notice on Home starts "We removed your review of" and "we hope you're
      okay", gives the 988 line and says nothing about the guidelines. The 988 line also still shows in
      the form with their words.
- [ ] ★ **The notes fit.** On a small phone with large text, the note under a post is easy to read,
      and VoiceOver and TalkBack read it out.

*Spoilers (only if Claude is switched on; otherwise on a test copy)*

- [ ] ★ **A forgotten spoiler is blurred.** B sees the review blurred until tapping, on the title page,
      A's profile, the review page and the feed. A sees "We blurred this because it may give something
      away." with **Not a spoiler**.
- [ ] ★ **Not a spoiler** unblurs it for everyone, and it stays unblurred. The button works with large
      text and with a screen reader.
- [ ] **Without a connection,** Not a spoiler says "We couldn't save that just now. Try again in a
      moment." and the review stays blurred.

*Moderation, as `tylerb`*

- [ ] ★ **Automatic check.** The held review is in the Queue with that label. **Approve** makes it
      visible to B. **Remove** (try it with and without a strike) hides it and tells A.
- [ ] ★ **It changed while you were looking.** Open a case on the phone, have A change the words, then
      press Approve: you are told it changed, and nothing is approved unread.
- [ ] ★ **No connection.** In airplane mode a case shows a "try again" message, not "not found".
- [ ] **Status lines.** The top of Moderation shows whether Claude is on and how many calls were used.
      With Claude on, a reported post shows "Claude thinks: …".
- [ ] ★ **Unusual ratings** (test copy): the case shows the title, the numbers and the right local
      time, and no username. **Count them** and **Keep them out** go back to the queue and change the
      title's score. Undo works, and then you can decide the other way. Check it with large text and a
      screen reader too.
- [ ] ★ **Already decided.** Decide that case on the website while it is open on the phone: the phone
      says "This was already decided, so nothing was changed." and has no buttons.

### 8c. The bot check at sign-in

Do this with a phone build that has the bot check on, and again right after the last switch
(Supabase's CAPTCHA) goes on.

**Before that last switch, getting a code doesn't prove that the check works:** codes are sent even when
it is broken. These four do. How to do them is in steps 9 and 10 of "Switching everything on, in order" in
`docs/runbook.md`. All four must pass before the switch goes on.

- [ ] **Proof, website.** With Claude: the request for a code holds a `captcha_token`. (Look only, never
      copy it.) Also with "Send a new code".
- [ ] **Proof, `/app-check`** in a normal browser: "Checking you're human…", then Cloudflare's box says it
      succeeded. Not "This check isn't in use right now." or "We couldn't check you're human."
- [ ] **Proof, Android phone.** On the test copy with CAPTCHA on, a code arrives. With the real build,
      Cloudflare's "Challenges solved" goes up after asking for one code.
- [ ] **Proof, iPhone.** The same two.

And these, before and after the switch:

- [ ] **Website.** Asking for a code works in Chrome, Safari and Firefox. Most people see "Checking
      you're human…" for a moment, or a box to tick. "Send a new code" works too.
- [ ] **Both phones, normal case.** A small bar shows briefly at the bottom, then you get your code.
      "Send a new code" works too.
- [ ] **Both phones, with a box to tick** (Claude sets up a test copy that always asks): the bar grows
      into a sheet without starting over, and looks like the app's other sheets. You can tick the box
      and the code is sent.
- [ ] **Large text on a small phone.** With the largest text size, the sheet's title and Close stay on
      screen, the rest scrolls, and you can reach and tick the box.
- [ ] **Closing it.** Close, a tap outside the sheet, and Back on Android each return to the form with
      your email still there. Trying again works, also with the keyboard open.
- [ ] **Bad connection.** Turn on airplane mode before the check, and during it. Leave the app for a
      minute during the check, and while the box is showing. The button never stays stuck: you get a
      code, a clear message, or the box again.
- [ ] **Android permission request.** Have one appear during the check (Claude can help). The check may
      start over, at most twice, and still ends.
- [ ] **Screen reader, phones.** VoiceOver and TalkBack read the title when the check opens and when it
      grows. After closing you are back on the form.
- [ ] **Screen reader, website.** With VoiceOver on a Mac or Narrator on Windows: "Checking you're human…"
      and "Finish the check below" are read out by themselves, you can reach and tick the box with the
      keyboard, and a failed check is read out too.
- [ ] **A site address that redirects.** Claude makes a test build with such an address: the bar goes
      away within a few seconds, on both phones, instead of staying for 25.
- [ ] **Old Android phone,** if one is available: you still get a code.
- [ ] **Google sign-in** (if it is on): sign in with a real Google account right after the CAPTCHA
      switch goes on.
- [ ] **Already signed in.** Phones that were signed in before the switch stay signed in.

## 9. Stats, Wrapped and share cards

- [ ] **Your own Stats tab.** Open your profile, then Stats: films, shows, hours watched, how you
      rate, top genres, actors and directors, movies vs TV. Check the numbers match what you
      logged.
- [ ] **Year picker.** Switch between "All time" and a year; the numbers change to match.
- [ ] **Someone else's Stats.** As A, open B's Stats (public): it shows. Open C's Stats while not
      approved: hidden.
- [ ] **Wrapped** (from 1 December, or any time as `tylerb`): open it from the Stats tab. Tap
      through the slides, use the arrow keys and Escape on the website, Back on Android. The
      numbers make sense, nothing overlaps, and "1 movie or show logged" reads right.
- [ ] **Share a card, website.** On a review, press Share. Switch Story and Square; the picture
      updates. Download image saves a PNG; Copy link copies the page address.
- [ ] **Share a card, phone browsers.** On iPhone Safari and Android Chrome, press Share on the
      website: the phone's share sheet opens. (If the phone refuses, the card downloads and the
      link is copied instead.)
- [ ] **Share a card, phone app.** On both phones, press Share: the system share sheet opens with
      the picture, and Save Image works from it. On Android, Back closes the share sheet first,
      then Wrapped.
- [ ] **Every card type:** review, Top 5, list, Five Favorites, a Wrapped slide. Each looks right,
      with the poster, the Screenbuff logo, your @username and the site address.
- [ ] **Spoiler review card** shows the rating and "Contains spoilers", never the text.
- [ ] **Emoji and accents.** Write a review with emoji (😍👍🏽🇺🇸) and accented letters ("Tōkyō",
      "Łódź"), then share it: they draw properly on the card, not as "?".
- [ ] **Link previews.** Paste a public review link into iMessage, WhatsApp, Slack and X: the card
      shows as the preview. A private account's link shows no card.
- [ ] **Phone Copy link.** In the app's share panel, Copy link says "Link copied.". Paste it into
      a note or message: it's the page's web address (a review, list, profile, or the show for a
      Top 5; Wrapped copies the home page), not the picture's.

## 9b. Recommendations

- [ ] **Personal picks.** On a fresh account, Home shows "Popular right now" with the line about
      rating a few titles. Rate and log several titles you like (and one you dislike). Open Home
      again: "Picked for you" appears, and the picks fit your taste. Try it with two or three very
      different tastes; each gets different picks.
- [ ] **The reasons are honest.** "Because you loved …" names a title you really rated high. "Same
      … as …" and "Like …, but …" read sensibly.
- [ ] **Not interested and Already seen.** Press each on a pick: the card disappears and a gap
      fills in. Both show up under Settings, "Hidden from picks", with Undo. Undo brings the title
      back as eligible.
- [ ] **Something different.** "Want something bolder?" opens the bold page (`/for-you` on the
      website). The picks are further from your usual taste but still interesting. It is hidden
      while Home shows the popular fallback.
- [ ] **More like this.** On a title page, signed out and signed in: the row appears and the
      titles are related. Signed in, it leaves out titles you logged or marked "Already seen".
- [ ] **Nothing you've done shows up.** Picks never include a title you logged, put on your
      watchlist, marked, or one that isn't released yet. A favorite counts as already seen.
- [ ] **Where to watch.** The labels ("On …", "Rent on …", "Buy on …", "Not streaming") match what
      the real services show today. "Where to watch: data from JustWatch." appears under every
      picks row and on the bold page.
- [ ] **Staff panel.** As `tylerb`, the Moderation "Recommendations" tab shows totals only (Safe
      picks and Bold picks, last 30 and 90 days), never names or who picked what. A win rate with
      nothing decided yet shows a dash.
- [ ] **After an import,** picks turn personal within about a minute of opening Home (the app asks
      for a fresh build).
- [ ] **Phones.** The same checks pass on both phones (picks, the two buttons, Hidden from picks,
      the bold page).

## 10. Import and export

- [ ] **A big import finishes on its own.** Import a file with a few thousand entries, including
      TV shows (Claude makes a pretend file), and leave it. It finishes without you touching
      anything. Claude watches the server logs for time-limit errors while it runs.
- [ ] **Real files from each site.** Import a real export from Letterboxd, IMDb and Trakt (from
      beta testers, or free accounts with a few movies logged). Ratings, dates,
      reviews and Letterboxd's Favorite Films come across correctly.
- [ ] **Download your data** from Settings, open `diary.csv`, and check it looks right.
      Optionally, import that zip into Letterboxd's own importer.
- [ ] **On a phone:** pick a file to import, and share the download.
- [ ] **Serializd import** (in the original plan, not built yet).

## 11. Settings and account

- [ ] **Edit profile** (Settings, Edit profile, or the button on your own profile): change your
      name and bio; they show on your profile on the website and both phones. A link in a brand-new
      account's bio is refused. (Profile pictures come with the automatic image checks.)
- [ ] **Change username.** Change it once: the screen then says when you can change it again,
      and your old address (`/u/oldname`) opens your new profile. A second change the same month
      is refused with the date. Another account can't take your old name. You can switch back to
      your old name within the 30 days.
- [ ] **Private account switch** works from Settings (covered in section 6).
- [ ] **Delete account.** On a spare test account: everything is gone afterwards, the username
      can't be signed into, and their reviews no longer show anywhere.

## 12. Looks, accessibility and quality

- [ ] **Dark mode** looks right everywhere, on both phones and the website.
- [ ] **Bigger text.** Turn the phone's text size up: screens still fit, nothing is cut off.
- [ ] **Screen reader.** With VoiceOver (iPhone) and TalkBack (Android), go through: sign in, log
      a movie, open Stats, open Wrapped, open Share. Every button is read out with a sensible
      name, and you never get stuck.
- [ ] **Keyboard only** on the website: you can reach and use every button with Tab and Enter,
      and you can always see where you are.
- [ ] **Small phone and large screen:** the website looks right on a narrow phone and a wide
      monitor.
- [ ] **Slow connection:** on weak mobile data, screens show loading states instead of freezing,
      and nothing is lost if a save fails.
- [ ] **Look and feel pass:** go screen by screen and note anything that looks basic or off. (The
      search box focus outline was flagged earlier.)

## 13. Behind the scenes

- [ ] **Error tracking.** Sentry shows errors from the website and both phones, with no email
      addresses or IP addresses in them.
- [ ] **Usage tracking.** PostHog shows page views like `/u/[username]`, never a real username,
      and no IP addresses.
- [ ] **Search engines** (after going-live step 9): `https://screenbuff.app/robots.txt` and
      `/sitemap-index.xml` load; Google Search Console accepts the sitemap; a private account's
      pages are not in it.
- [ ] **Support email:** a message to `support@screenbuff.app` reaches your inbox.
- [ ] **Rollback drill (optional):** Claude walks you through rolling the website back to the
      previous version in Vercel, then forward again, so you've done it once before you need it.

## 14. Pieces still to be built

Add their checks here as each piece is finished:

- [ ] **Where to watch (piece 8):** Settings > "My streaming services" changes your services (web
      and phone), and title pages update to match; the watchlist's "On my services" filter shows
      only what streams on your services, and points you to pick services if you have none.
- [ ] **Ideas board (piece 9):** on the website and phone, suggest an idea, vote and take the vote
      back; report someone else's idea and handle it in Moderation; with your staff account on the
      website, set a status, merge a duplicate, remove an idea and undo it.
- [ ] **Supporter page while sales are off (piece 9):** `/supporter` says "Supporter memberships
      open soon." with no way to pay, and Settings has no "Become a supporter" link.
- [ ] **Deleting an account (piece 9 changed how this works):** delete a test account with no
      membership, once on the website and once on the phone. Both should work normally.
- [ ] **Memberships (only when you're ready to open sales):** follow "Before you turn sales on" in
      `docs/runbook.md`, starting with Stripe's fake cards.
- [ ] **Founding Member badge** shows for early sign-ups.
- [ ] **Privacy policy (piece 10).** It is published, and it matches the table "What is sent to outside
      services" in `docs/runbook.md`:
      - **OpenAI** gets every text people write: reviews, comments, lists, notes, ideas, display names,
        bios and usernames.
      - **Anthropic** (if Claude is used) gets some of the same texts, with the title they are about, the
        review or list name a comment answers, and for reported posts the reasons and number of reports.
      - **Cloudflare Turnstile** (the bot check) gets the visitor's IP address and technical details
        about the browser, device and connection.
      - Names are sent only as text to be checked, never attached to someone's posts.

      It also says how long we keep things. **Required before the automatic checks or the bot check are on
      for real people.** Your own test posts before that are fine.
- [ ] **Launch prep (piece 10):** anything else that piece adds.

## 15. Clean up

- [ ] Delete test accounts A, B, C and any spare ones (or ask Claude to).
- [ ] Delete test lists, reviews and reports that real people could see.
- [ ] Tell Claude the run is finished, so the results and fixes go into the notes.

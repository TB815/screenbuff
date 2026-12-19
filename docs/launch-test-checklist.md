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
- [ ] **Wrong code.** Type a wrong code: a clear error, no crash, you can try again.
- [ ] **Expired code.** Wait more than 10 minutes, then use the code: it's refused with a clear
      message, and you can ask for a new one.
- [ ] **Same on both phones.** Sign in with email on the iPhone and the Android phone.
- [ ] **Sign in with Apple** (once set up): on the iPhone and the website.
- [ ] **Sign in with Google** (once set up): on both phones and the website.
- [ ] **Sign out and back in** on each device. You come back to the same account and data.
- [ ] **Signed out, private pages send you to sign-in:** open `/home`, `/settings/account` and
      `/notifications` while signed out.

## 2. First-time experience (new account)

Use the unused email from step 0.

- [ ] **Pick a username.** Taken names, too-long names and odd characters give clear messages.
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
- [ ] **Automatic AI checks** (once piece 5 part 2 is built): spoiler detection, harmful-text
      screening, review-bomb alerts, the bot check on sign-up.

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
- [ ] **Search engines** (after going-live step 8): `https://screenbuff.app/robots.txt` and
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
- [ ] **Launch prep (piece 10):** anything that piece adds.

## 15. Clean up

- [ ] Delete test accounts A, B, C and any spare ones (or ask Claude to).
- [ ] Delete test lists, reviews and reports that real people could see.
- [ ] Tell Claude the run is finished, so the results and fixes go into the notes.

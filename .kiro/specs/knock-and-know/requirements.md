# Requirements: Knock & Know

Knock & Know is a mobile-first, offline PWA that resurrects the printed encyclopedia and the door-to-door salesman as a five-minute daily learning game. A ghost salesman host knocks once a day and brings one short, sourced lesson from the **World Foundations** course. Names come from `src/config/brand.ts`.

Acceptance criteria use EARS form: "WHEN/WHILE/IF ... THE SYSTEM SHALL ...".

## 1. Ghost-salesman host

**User story:** As a learner, I want a funny, warm host so that the daily habit feels like a visit, not a chore.

1. THE SYSTEM SHALL draw host lines from an original bank of at least 180 lines across the categories greeting (morning, afternoon, evening), lessonIntro, correct, incorrect, levelComplete, reviewIntro, streakMilestone, freezeUsed, welcomeBack (day2, day3, day7, day30), knock (day1, day2, day3, day7, day30), knock.doneToday, knockNow, and onboarding, each meeting its minimum count.
2. THE SYSTEM SHALL keep every host line at 140 characters or fewer, use only the `{host}` and `{level}` placeholders, and contain no shaming words or promises of intelligence.
3. WHEN a line is picked, THE SYSTEM SHALL pick deterministically from a seed and avoid the last 5 lines shown.
4. WHEN the user answers incorrectly, THE SYSTEM SHALL show a gentle line that does not blame the user.
5. THE SYSTEM SHALL render the host as original SVG art with `role="img"` and a title, with moods greet, knock, cheer, and think.

## 2. Daily session: Learn, Play, Why it matters, Use it

**User story:** As a learner, I want one five-minute session a day so that I learn something real without a big time commitment.

1. WHEN the user starts today's session, THE SYSTEM SHALL play due reviews first (at most 6), then one new level.
2. WHEN a level is played, THE SYSTEM SHALL show Learn, then Play, then Why it matters, then Use it in conversation (with a Copy button), then Done.
3. WHEN a Learn block is shown, THE SYSTEM SHALL link each source to its pinned Wikipedia revision with `rel="noopener noreferrer"`.
4. WHEN a level is done, THE SYSTEM SHALL show "Text adapted from Wikipedia" links with CC BY-SA 4.0 attribution and the fact-check and human-review status.
5. THE SYSTEM SHALL count today's goal as met WHEN at least one level was completed today (or no levels are left) and every planned review is done.
6. WHEN the user plays any level from the bookshelf, THE SYSTEM SHALL count it as today's level.

## 3. World Foundations course

**User story:** As a learner, I want a structured path through useful world knowledge so that I make visible progress.

1. THE SYSTEM SHALL ship at least 5 complete chapters of 5 levels each (maps, rulers, films, writers, painters), all passing the fact-check.
2. THE SYSTEM SHALL order chapters by how well they match the user's interests, then by course order, and offer the first incomplete level next.
3. IF a chapter does not have all its levels authored, THEN THE SYSTEM SHALL leave it out of the built packs.

## 4. Four accessible mini-games

**User story:** As a learner who may use a keyboard or screen reader, I want every game to be playable my way.

1. THE SYSTEM SHALL provide map, timeline, connections, and recall games, each with a Check button and an `aria-live="polite"` result.
2. THE SYSTEM SHALL make every game completable with the keyboard alone.
3. WHEN a recall fact has acceptable answers, THE SYSTEM SHALL ask it as a fill-in and accept answers after normalization (case, diacritics, punctuation, spacing).
4. THE SYSTEM SHALL build each round deterministically from a seed: recall options are a permutation of the content options with the answer once; the timeline solution is sorted by year; every connections item belongs to exactly one of at least 2 groups; the map target is among unique candidates.
5. WHERE the map is shown, THE SYSTEM SHALL offer a "Use a list instead" alternative with the same text descriptions.

## 5. Spaced repetition

**User story:** As a learner, I want facts to come back just before I forget them, in a new game.

1. WHEN a level is completed, THE SYSTEM SHALL schedule each of its facts for review tomorrow.
2. WHEN a review is answered correctly, THE SYSTEM SHALL advance the fact through the intervals 1, 3, 7, 14, 30 days and stay at 30.
3. WHEN a review is missed, THE SYSTEM SHALL reset the fact to stage 0, due tomorrow.
4. WHEN a review is shown, THE SYSTEM SHALL use a game type different from the last one shown for that fact.
5. WHEN a review round includes other facts for context, THE SYSTEM SHALL change only the subject fact's schedule.

## 6. Streak with freezes

**User story:** As a learner, I want a streak that is fair across time zones and forgiving of a missed day.

1. THE SYSTEM SHALL count days by the local calendar date (civil days), never by 24-hour periods.
2. WHEN the goal is met on the next civil day, THE SYSTEM SHALL add 1 to the streak; WHEN it is met again on the same day, THE SYSTEM SHALL change nothing.
3. WHEN days were missed and enough freezes remain, THE SYSTEM SHALL spend one freeze per missed day and continue the streak; otherwise THE SYSTEM SHALL restart it at 1.
4. THE SYSTEM SHALL start with 1 freeze, earn 1 more each time the streak reaches a multiple of 7, and hold at most 2.
5. WHEN the user changes time zone, THE SYSTEM SHALL use the smaller day gap of the old and new zones, so travel never breaks a streak.

## 7. Bookshelf home

**User story:** As a learner, I want to see my course as a shelf of volumes so that progress feels tangible.

1. THE SYSTEM SHALL show each chapter as a volume link with a spine whose 5 segments gild as levels complete, labelled for screen readers (for example "Volume 1: Reading a World Map, 2 of 5 levels complete").
2. THE SYSTEM SHALL show a host greeting for the time of day or the user's time away, a Today card, the streak and freezes, and a "Hear a knock now" button.

## 8. Onboarding and settings

**User story:** As a new user, I want a short setup so that the knocks fit my day.

1. WHEN the app opens for the first time, THE SYSTEM SHALL show the host welcome, an interest picker (6 interests), a reminder time (default 08:30, quarter hours), quiet hours (default 21:00 to 08:00), and a notifications step with "Maybe later".
2. WHERE the device is an iPhone or iPad not running the installed app, THE SYSTEM SHALL show Add to Home Screen guidance instead of asking for permission.
3. THE SYSTEM SHALL offer settings for interests, reminder time, quiet hours, voice (off by default), reduced motion, and "Delete my data".
4. WHEN the user deletes their data, THE SYSTEM SHALL remove the server push record, unsubscribe, delete the IndexedDB database, clear `kk-*` keys, and return to onboarding.

## 9. Daily knock (Web Push)

**User story:** As a learner, I want the host to knock at my chosen time so that I do not have to remember.

1. WHEN knocks are on, THE SYSTEM SHALL send one push per day at the reminder time in the user's time zone, or at quiet end if the reminder falls inside quiet hours.
2. THE SYSTEM SHALL never send a scheduled knock inside quiet hours.
3. WHEN the user presses "Hear a knock now", THE SYSTEM SHALL send a knock within the rate limit of one per 60 seconds.
4. IF a push fails or permission is missing, THEN THE SYSTEM SHALL fall back to a local service-worker knock, then to an in-app knock, and keep working.
5. WHEN a knock is shown, THE SYSTEM SHALL pick the line by days away (day1, day2, day3, day7, day30) or the done-today line.
6. WHEN the push service reports a subscription as gone (404/410), THE SYSTEM SHALL delete it.

## 10. Pricing page

**User story:** As a visitor, I want clear pricing so that I know what Premium adds.

1. THE SYSTEM SHALL show Free, Premium at $5/month (early-member price), and $40/year plans, without real billing.

## 11. Landing page

**User story:** As a visitor or judge, I want to understand the product in seconds and try it immediately.

1. THE SYSTEM SHALL serve a static landing page with no framework JavaScript, a pitch, and an "Open the app" link.
2. THE SYSTEM SHALL state that search engines and chatbots wait to be asked, while the product comes to you every day.

## 12. Content engine

**User story:** As a content author, I want a pipeline from Wikipedia to lessons with an automatic fact-check so that every claim is traceable.

1. WHEN `npm run content:fetch -- "Title"` runs, THE SYSTEM SHALL cache the pinned revision text and its oldid, and skip titles already cached.
2. THE SYSTEM SHALL validate every lesson against one zod schema.
3. WHEN `npm run factcheck` runs, THE SYSTEM SHALL fail if any citation quote is not found, after normalization, in its cached revision, or if any rule in the fact-check list fails (uncited blocks, unknown claims, answer not in options, duplicate options, missing alternate representation, and the rest).
4. WHEN a lesson or source file is saved, THE SYSTEM SHALL run the fact-check through a Kiro hook.
5. WHEN an engine file is saved, THE SYSTEM SHALL run the property tests through a Kiro hook.
6. THE SYSTEM SHALL provide a lesson-writer custom agent that follows the documented lesson workflow.

## 13. Constraints

1. THE SYSTEM SHALL cost $0 to run: static hosting, Cloudflare Workers Free, and D1 Free only.
2. THE SYSTEM SHALL include no analytics, telemetry, CDNs, web fonts, or third-party runtime scripts, and SHALL ship a strict Content-Security-Policy.
3. THE SYSTEM SHALL keep progress on the device; the server SHALL store only the anonymous id, push endpoint and keys, reminder time, time zone, quiet hours, and derived send times.
4. THE SYSTEM SHALL contain no third-party marks except the required "Wikipedia" attribution, enforced by a guard test.
5. THE SYSTEM SHALL meet WCAG 2.2 AA, verified by axe in the E2E suite on mobile and desktop.
6. THE SYSTEM SHALL work offline after the first visit.
7. Code SHALL be MIT licensed; lesson text and cached sources SHALL be CC BY-SA 4.0.

# Study behaviour changelog

Dated record of every change that altered what a **participant experienced**,
kept so pilot and RCT sessions can be classified rather than reconstructed from
git later. Times are UTC.

Two mechanisms deliver changes, and they land at different moments:

- **Code** reaches participants when a Cloud Run revision starts serving.
- **Prompts** live in Firestore scenario documents. Since 2026-09-27 the API
  reconciles them from the repo at every startup, so a deploy carries them
  (see the 2026-09-27 reconcile entry). Before that they reached participants only after a manual
  `seed:reference` run.

Both apply to **new sessions only**. A session stamps its partner and coach
prompts into its own record at creation (`customPartnerPrompt`,
`customCoachPrompt`, `customScenarioName`), so conversations already in flight
keep whatever they started with. Regular-app (invitation) sessions are the
exception: they read their scenario's prompt live (see the 2026-09-27 reconcile entry).

---

## 2027-01-02 18:39: the signed-in home page matches the landing page (code)

- **Why.** `/home`, where people land after signing in, still had the old design and looked like a different site. Issue #377.
- **What changed.** `/home` and the invitation page use the landing page's top bar, background, serif headings, panels and green buttons, in light and dark mode (PR #378). Headings are sentence case: "Your conversations", "Start a new conversation", "Create your own". The "Conversation Coach" header is gone.
- **What did not change.** The LAPP text, the scenarios, what each button does. The study pages (`/pilot`, `/study`) and the conversation screen are untouched. No server code, no prompt, no scoring.
- **Affects.** Signed-in visitors on the website. No study session. The phone apps show it from their next builds.
- **Live.** Revision `convolab-api-00183-9sv` (main 9ba8d0d), 100% traffic from about 2027-01-02 18:39 UTC (2 Jan, 1:39 pm ET). The startup reconcile logged `reference_seed_unchanged`. No conversation was open at the deploy.

## 2027-01-01 17:58: the login page offers email sign-in (code, build setting)

- **Why.** Email sign-in (#306) was on main, but no production build carried the Firebase web settings, so the website offered Google sign-in only. Issue #373.
- **What changed.** The website build now receives the Firebase web settings (PR #375), so `/login` shows an email and password form, "Create account" and "Forgot password?" next to "Continue with Google". The report-only content policy header lists the two Firebase sign-in hosts. From this deploy on, a build without the two Firebase values stops at its first step.
- **What did not change.** The study pages (`/pilot`, `/study`) have no sign-in and are unchanged. No prompt, no scoring, no conversation code.
- **Affects.** Visitors to `/login` on the website. No study session.
- **Live.** Revision `convolab-api-00182-r45` (main c3d8f3a), 100% traffic from about 2027-01-01 17:58 UTC (1 Jan, 12:58 pm ET). The startup reconcile logged `reference_seed_unchanged`. No conversation was open at the deploy (last activity 17:31 UTC, page views only). The form was seen on the live page at phone, tablet and desktop widths. Tested by Hanna afterwards: creating an account and the verification email worked at once. Signing in failed until 20:13 UTC (3:13 pm ET), because the server's service account lacked the role to look up Firebase users (bug B60); it worked after she granted `roles/firebaseauth.viewer`. Password reset not yet confirmed. Besides #375 the deploy carried docs and the Android version number only. Rollback target `convolab-api-00181-hkn`.

## 2026-12-31 16:54: the "What LAPP Means" list is spread over the left panel (code)

- **Why.** Hanna, 31 Dec: in the left panel the four LAPP steps sat bunched at the top with the rest of the panel empty. Issue #368.
- **What changed.** The list now takes the free height of the left panel and spaces the four steps evenly. In the control arm, where the list is the only thing in the panel, the text is also a little larger. In the coach arm the list sits under the radar as before and only spreads when the window is tall enough to leave room. App only, `LappMetricsPanel.tsx`.
- **What did not change.** The wording of the four steps, the scores, the radar, the tone line. No prompt, no server code.
- **Affects.** Study sessions on screens 1280 px wide and up, both arms; mostly visible in the control arm.
- **Live.** Revision `convolab-api-00181-hkn` (main 52e4774), 100% traffic from about 2026-12-31 16:54 UTC (31 Dec, 11:54 am ET). The new page script was confirmed on the live site; the startup reconcile logged `reference_seed_unchanged`. No conversation was open at the deploy (last application activity 15:47 UTC), and no test session was created on the live site at the deploy. The deploy carried nothing else. Test session to exclude, run afterwards on Hanna's request: pid `TEST_CLAUDE_31DEC_A` (uLBIXMLqwnubUYZgk5YB, control arm, Healthcare, partner opens; three participant messages, about 17:49 to 17:51 UTC 31 Dec). It showed the Meet card alone, the opener on Continue, the spread-out list in the left panel, and no coach panel, tone labels or scores on screen.

## 2026-12-31 04:11: live LAPP scorer rewritten to score the steps as the app teaches them; panel headline and orb follow the tone (code and prompt)

- **Why.** Hanna, 30 Dec, after a live test session: the panel looked wrong. The server log showed "I hear you on bureaucracy, nobody likes waiting or feeling like no one is accountable. Can I share how I see it? I worry about people who skip the doctor because they are afraid of the bill." scored Listen 3, Acknowledge 0, Pivot 1, Perspective 2, and the plain question before it scored Pivot 4 (bug B59). The scorer's rubric was six lines and defined Pivot as "curiosity or a useful question" and Acknowledge as "emotion or values".
- **What changed (prompt).** The rubric the live per-turn scorer is sent, now in `packages/api/src/lib/lappRubric.ts`: each step is defined as the panel and orientation define it, with anchors for 1, 3 and 5; a question about the partner's view is explicitly not a pivot; Pivot mirrors the pre-analysis plan's LAPP rubric at Hanna's direction (a request for the floor that ends the message is the top mark, asking and then giving one's view in the same message is a hollow pivot and scores 2 of 5, a view with no request scores 0); 0 means the step does not appear in the message. Scorer version on each score row: `lapp-v3-2026-12-30` (was `lapp-v2-2026-10-07`). Model, temperature, output schema and what the scorer is shown of the conversation are unchanged.
- **What changed (display).** The panel's "Going well / Some friction / Under pressure" line is gone. It was a grade built from the four scores, shown under the tone word, and could contradict it. The sub-line now reads "tone of your last reply" and the orb's colour follows the tone.
- **What did not change.** This is the live coaching scorer, part of the treatment. The registered LAPP adherence measure (scoring repo) is untouched. The coach does not read these scores. The partner and coach prompts are unchanged.
- **Trial.** Ten test messages on Vertex `gemini-2.5-flash`, old rubric against new (scores are Listen/Acknowledge/Pivot/Perspective): the question "What problems do you see..." old 0/0/3/0, new 5/0/0/0; the acknowledge-pivot-I message old 4/3/2/3, new 4/5/2/4 (Pivot 2 because it asks and answers in one message); "That makes sense to me. Would you be open to hearing where I come at it differently?" old 3/0/4/0, new 3/5/5/0; a reflective restatement old 4/0/3/0, new 5/5/0/0; "I hear you, but that's just wrong..." new 3/1/0/2 tense; a lecture new 1/0/0/1 tense; "right" new 1/1/0/0. Not tried: long conversations, interpersonal personas.
- **Affects.** Coach-arm study sessions (the control arm does not see the panel) and the general app. Scores before and after this change are not comparable; split on `scorerVersion`.
- **Live.** Revision `convolab-api-00180-dqf` (main ea18e61), 100% traffic from about 2026-12-31 04:11 UTC (30 Dec, 11:11 pm ET). The startup reconcile logged `reference_seed_unchanged`. The new panel text was confirmed in the live page script. No conversation was open at the deploy (last one closed 04:04 UTC). Test session to exclude: pid `TEST_CLAUDE_30DEC_B` (u3fpXbLm1zLHkYOBlf9Q, coach arm, Healthcare, partner opens; three participant messages, about 04:15 to 04:17 UTC 31 Dec), run on Hanna's request to see the new rubric score live turns. It scored a question Listen only, a request for the floor that ended the message Pivot 5, and a grounded first-person view Perspective 5. The deploy also carried a README update and an iOS build number, neither of which changes the website.

## 2026-12-31 03:30: the partner's opening message is hidden until "Continue" on the Meet step (code)

- **What changed.** While the "Meet your partner" card is up, the partner's opening message is now fully hidden. Before, it showed faintly behind the card. It fades in when the participant presses Continue. The card's small pointer is gone, since there is nothing visible to point at. App only, `MessageList.tsx` and `IntroFocusCallout.tsx`.
- **Why.** In a test run on 29 Dec the faint opener behind the card read as confusing: two things to look at at once.
- **Affects.** Partner-opens study sessions, both arms. Participants from the 29 Dec 20:36 UTC deploy until this goes live saw the opener dimmed behind the card (20:36 UTC 29 Dec to 03:30 UTC 31 Dec). The card's wording, the opener text and the 8-minute clock are unchanged.
- **Live.** Revision `convolab-api-00179-tt6` (main b9ba28f), 100% traffic from about 2026-12-31 03:30 UTC (30 Dec, 10:30 pm ET). The new page script was confirmed on the live site. The deploy carried nothing else. Test session to exclude: pid `TEST_CLAUDE_30DEC_A` (BJQaN9ruLCcguuKJXp3Y, coach arm, Healthcare, partner opens; two participant messages and one coach question, about 03:36 to 03:39 UTC 31 Dec), run on Hanna's request to check the Meet step, the "Topic:" header and the coach on the live site.

## 2026-12-30: IP addresses are no longer stored (logging, code, policy text; all live 2 Jan 2027)

- **Why.** Consent v5 (Harvard IRB26-1439, Purdue STUDY2025-00000385) says "We do not store your IP address." Hanna's memo of 30 Dec; Daniel Schiff asked whether IP addresses can be avoided altogether. Issue #357.
- **What was stored.** Cloud Run request logs for `convolab-api` (`run.googleapis.com/requests`) recorded the visitor's address in `httpRequest.remoteIp` for every request, kept 30 days in the `_Default` log bucket: 20,267 entries on 30 Dec, the oldest from 30 Nov. Nothing else held a visitor's address: no database field, no load balancer, no Firebase Hosting logs, and the app's own log lines carried only Google's front-end address (169.254.x.x).
- **What changes.** (1) An exclusion on the `_Default` log sink, `no-client-ip-request-logs`, so those request logs are no longer stored. This is a Cloud Logging setting, not code. (2) The API's own request line no longer includes `remoteAddress` / `remotePort` (`packages/api/src/lib/requestLogSerializer.ts`). (3) The privacy policy sentence about 30-day server logs is replaced.
- **What does not change.** Nothing a participant sees or does. The app's own logs (stdout) stay. Audit logs are untouched.
- **Still sees an address, without storing it in our project.** Google Cloud's front end, to deliver each page. Google Fonts, loaded by the browser. The sign-in limiter on `/api/auth/native/start` (phone app sign-in, not the study flow) holds addresses in memory for up to 10 minutes. reCAPTCHA runs only on the public practice page and the feedback form, not on `/pilot` or `/study`, and the server does not send the visitor's address to it.
- **Trade-off.** Per-request records (time, path, status, latency, browser type) are gone, so "the app froze at 14:03" has to be traced through the app's own logs. Removing the exclusion switches them back on.
- **Existing logs.** Entries already stored age out on their own, the last of them 30 days after the exclusion starts. None were deleted.
- **Live.** (1) The exclusion was added on 2027-01-02 at 18:36:51 UTC (2 Jan, 1:36 pm ET). The last request log stored is from 18:38:34 UTC; five test requests from 18:40:05 UTC left no request log and no entry with an address, while the app's own logs kept arriving. (2) and (3) went live with revision `convolab-api-00184-7nl` (main b200a5d), 100% traffic from about 2027-01-02 18:52 UTC (2 Jan, 1:52 pm ET): the app's request line shows host, method and path only, `/privacy` shows the new sentence and "Last updated 2 January 2027", and the startup reconcile logged `reference_seed_unchanged`. No conversation was open at the deploy.

## 2026-12-29 20:36: same deploy also carried app fixes, in-app email sign-in and security headers (code)

- **What.** The deploy of main c60add0 also brought PR #350 (seven fixes from Android tester feedback), PR #306 (email sign-in screen for the phone app; hidden on the website because the Firebase settings are not in the build) and PR #292 (security headers on every response, with the content policy in report-only mode; safer link handling in chat messages and the site banner).
- **Study relevance.** Two of the #350 changes are visible in study sessions: the tone label next to a participant's message now appears only when the scorer's label arrives (the earlier keyword guess, which could show "Neutral" and then change, is gone), and the intro text no longer fades while the participant types their first message. Nothing in #306 or #292 changes what a participant sees.
- **Live.** Revision `convolab-api-00178-sch`, from about 2026-12-29 20:36 UTC (29 Dec, 3:36 pm ET).

## 2026-12-29 20:36: the line under the partner's name reads "Topic: ..." (code)

- **Why.** Hanna, 29 Dec, testing the pilot flow: the header showed ": iran war" under "Megan Johnson" (bug B58).
- **What changed.** In study sessions the small line under the partner's name now reads "Topic: iran war" (or "Topic: Housing" for a fixed topic). App only, `packages/app/src/lib/headerSubtitle.ts`.
- **What did not change.** No prompt, no server code. The line is still hidden on phone-width screens.
- **Expected effect.** None on behaviour; the topic is labelled.
- **Live.** Revision `convolab-api-00178-sch` (main c60add0), 100% traffic from about 2026-12-29 20:36 UTC (29 Dec, 3:36 pm ET). The startup reconcile logged `reference_seed_unchanged`. The new page script was confirmed on the live site. No conversation was open at the deploy (last one closed 20:10 UTC), and no test session was created on the live site for it.
- **Sessions affected.** All study sessions opened after the deploy, both arms.

## 2026-12-29 20:36: coach reads the whole conversation before choosing its advice (code)

- **Why.** Hanna, 29 Dec, testing the pilot flow (own topic: climate change, treatment arm, session `PQmPwEfccmPlcq2Irw3V`). She had asked to share and shared her view with "I feel really disappointed that the U.S. has pulled out of the Paris accord"; the partner agreed and built on it. The coach then (1) told her to "use 'I' statements more consistently", giving almost her own sentence as the example, and (2) asked "What should I try next?", answered "Try acknowledging what Mark Johnson just said and the feelings he expressed". Issue #353. The speaker labels were right; the coach chose the next step of its framework from the latest message, with the earlier turns handed over as "context only".
- **What changed** (PR #354). Four rules are added to the coach's instructions at run time, for the automatic tips and for side answers alike (`COACH_ARC_INSTRUCTIONS` in `packages/api/src/lib/exchangePrompts.ts`):
  - read the whole conversation and work out where the user is in it;
  - do not send the user back to a step just completed, suggest a way to take the conversation further;
  - when the partner is agreeing or building on the user's point, do not suggest acknowledging or reflecting back: say they agree and suggest one new move (a question about what the partner would want to see, what experience is behind the view, where they might differ, or a personal story). A fresh acknowledgement only when the partner raises something new, gets defensive or repeats their point;
  - check whether the user's message already does the thing before suggesting it ("I feel", "I think", "I worry", "I wonder" are already I-statements), never give the user's own words back as the example, do not repeat an earlier tip.
  - The heading over the earlier turns in the tip prompt no longer says "context only" for the coach. The scorer's prompt is unchanged.
- **What did not change.** No scenario prompt text (nothing is reseeded; `reference_seed_unchanged` expected), the partner, the live scorer, the registered outcome scorer, timing rules.
- **Trial before deploy.** The same session replayed on the live coach model (`gemini-2.5-flash` on Vertex), old against new instructions. "What should I try next?": old 6 of 6 said to acknowledge; new 0 of 6, all name the agreement and suggest a question or a personal story. Tip on the "I feel really disappointed" message: old 3 of 6 wrong (two asked for I-statements, one said she had not acknowledged); new 1 of 8 still asked for an I-statement. Two checks that acknowledging is still coached when it should be (user says "that is just a fact"; partner turns defensive): still coached, 8 of 8 and 6 of 6.
- **Expected effect.** Treatment arm only. Later in a conversation, and whenever the partner agrees, the coach's advice moves on to going deeper where it used to return to Listen and Acknowledge. Early turns and tense moments are coached as before. Because the rules are added at run time and not stamped into the session, they also reach conversations that are open at the moment of deploy.
- **Live.** Revision `convolab-api-00178-sch` (main c60add0), 100% traffic from about 2026-12-29 20:36 UTC (29 Dec, 3:36 pm ET). The startup reconcile logged `reference_seed_unchanged`. The new page script was confirmed on the live site. No conversation was open at the deploy (last one closed 20:10 UTC), and no test session was created on the live site for it.
- **Sessions affected.** All treatment-arm sessions from the deploy on, study and general app alike.
## 2026-12-29 20:36: partner-opens sessions start with a "Meet your partner" step (code)

- **Why.** In the partner-opens variant a participant landed on a screen where the partner had already spoken, with nothing saying who they were talking to. Kiki built a short introduction step for this (PR #293, issue #290); this entry is for the part of that work taken into the pilot.
- **What changed.** Partner-opens study sessions only (`studyPartnerOpens` true):
  - The page stays on "Connecting..." until the partner's opening message has arrived, so the opener and the introduction appear together.
  - The scene-setting card ("Meet ...", same heading and text as before) is shown as a highlighted card under the opening message, with a **Continue** button. The opening message, the header and the reply box are dimmed and the reply box cannot be clicked until the participant presses Continue (or Escape). After that the card settles into its usual place under the opener and the reply box is focused.
  - Pressing Continue is remembered for that browser tab, so a reload does not show the step again.
- **What did not change.** No prompt, no server code, no opener text, no timing rule. Sessions where the participant writes first (the default when the link has no `partnerOpens=1`) look exactly as before. The general app is unaffected.
- **Expected effect.** One extra click before the first reply. **Time spent on the Meet card counts toward the 8-minute minimum**, because the conversation clock starts on the server when the conversation page first connects, not when they press Continue.
- **Live.** Revision `convolab-api-00178-sch` (main c60add0), 100% traffic from about 2026-12-29 20:36 UTC (29 Dec, 3:36 pm ET). The startup reconcile logged `reference_seed_unchanged`. The new page script was confirmed on the live site. No conversation was open at the deploy (last one closed 20:10 UTC), and no test session was created on the live site for it.
- **Sessions affected.** Partner-opens study sessions opened after the deploy.

## 2026-12-29 13:39: one server instance stays running, so the first page load is not slow (setting)

- **Why.** Hanna, 29 Dec, 7:53 am ET on her iPhone: "Loading partners..." hung for several seconds. The logs showed the request at 12:53:50 UTC took 5.9 seconds because no server instance was running and one had to start; the next request took 0.15 seconds. The service had no minimum instance count, so it shut down whenever nobody had used it for a while.
- **What changed.** The Cloud Run service `convolab-api` now keeps at least one instance running (`minScale=1`). This is a setting on the service, not in git; `cloudbuild.yaml` does not set it, so later deploys keep it.
- **What did not change.** Same code and container image as `convolab-api-00176-6zl` (main 6c018b7). No prompt changed; the startup reconcile logged `reference_seed_unchanged`.
- **Expected effect.** The first person to arrive after a quiet period no longer waits about 6 seconds for the first page of data, in the study and the general app alike. Before this, that wait hit whoever arrived first after idle time, and could have looked like a broken page.
- **Live.** Revision `convolab-api-00177-hq6`, 100% traffic from 2026-12-29 13:39 UTC (29 Dec, 8:39 am ET). No conversations were open in the 20 minutes before.
- **Sessions affected.** None in content. Sessions before 13:39 UTC on 29 Dec that began after an idle period may have had a first load of several seconds.

## 2026-12-29 12:01: a coach side answer no longer shows twice after a reconnect (code)

- **Why.** Hanna, 28 Dec, testing on her iPhone: in the Coach tab, the answer to a side question to the coach appeared twice (bug B50, issue #345). The logs showed one answer generated at 02:12:58 UTC, the connection closing at 02:14:44 and reopening at 02:16:15.
- **What changed** (PR #346). When the connection reopens, the server resends the side questions and answers of the conversation. The page used to add them to what it already showed; it now skips the ones already on screen. The change is in `packages/app/src/hooks/useConversationSocket.ts` and the new `asideHistory.ts`, and it applies to every conversation, study sessions included.
- **What did not change.** No prompt, no server code, nothing stored. The coach never produced the answer twice; only the display repeated it. The startup reconcile logged `reference_seed_unchanged`.
- **Expected effect.** A participant who asks the coach a side question and whose connection then drops and returns (a phone going to sleep, a network change) sees each side answer once. Before this, they could see it twice. Transcripts and scores are unaffected.
- **Live.** Revision `convolab-api-00176-6zl` (main 6c018b7), 100% traffic from about 2026-12-29 12:01 UTC (29 Dec, 7:01 am ET). No test sessions were created on the live site for this deploy.
- **Sessions affected.** All sessions opened or reloaded from 12:01 UTC on 29 Dec, study and general app alike, and only those that use the coach side question and then reconnect. Earlier sessions may have shown a repeated side answer on screen; their stored data has it once.

## 2026-12-29 02:00: Jamie (loan) gets "They realize they forgot, apologize and pay it back" as a good outcome (code)

- **Why.** Hanna, 28 Dec, testing on her iPhone: for the friend with the loan, "They admit they were wrong" does not fit. Nobody was wrong; the friend forgot or is embarrassed.
- **What changed** (PR #344), the general-app Jamie persona only:
  - In "Before you start", the list under "What would a good outcome be?" ends with "They realize they forgot, apologize and pay it back" in place of "They admit they were wrong".
  - When a user picks it, the coach is told that the apology is the friend's to give, and to steer toward what the user can reach: saying clearly what they need and agreeing how and when the money comes back.
- **What did not change.** The other seven personas keep "They admit they were wrong". Study and pilot scenarios: no prompt changed (`partnerPromptFrozen.safe.test.ts`), and the startup reconcile logged `reference_seed_unchanged`. This code does not run for sessions with a `studySource`.
- **Expected effect.** None on study sessions. General-app sessions with Jamie see the new option.
- **Live.** Revision `convolab-api-00175-7t6` (main 812c9e7), 100% traffic from 2026-12-29 01:59:56 UTC (28 Dec, 8:59 pm ET). The revision was created at 01:58 UTC but received no traffic until then, because the earlier rollback and restore had pinned traffic to a named revision; traffic now follows the latest revision again. No test sessions were created on the live site for this deploy.
- **Sessions affected.** General-app Jamie sessions set up from 02:00 UTC on. No study session.

## 2026-12-29 01:02: "Connecting..." stays until the conversation is ready (code)

- **Why.** Hanna, 28 Dec: after sign-in, starting a persona conversation showed an empty conversation page ("Partner is ready when you are.") for an instant and then jumped to "Before you start" (bug B49, issue #339).
- **What changed** (PR #340). The conversation page keeps its "Connecting..." screen until the server's first message has arrived, which is what tells the page who the partner is. Before, it left that screen as soon as the connection opened, one network round trip earlier, and drew an empty conversation with the placeholder name "Partner" in between. This is one condition in `packages/app/src/pages/Conversation.tsx` and it applies to every conversation, study sessions included.
- **What did not change.** No prompt, no server code, no timing rule. The startup reconcile logged `reference_seed_unchanged`. The same deploy carries PR #338, which only configures the iPhone app (keyboard) and does not run on the website.
- **Expected effect.** At the start of a conversation, a participant sees "Connecting..." for a fraction of a second longer and no longer sees a brief empty page with the name "Partner". Nothing else differs. Reconnects during a conversation are unaffected.
- **Live.** Revision `convolab-api-00174-9r8` (main a4988ac), 100% traffic from about 2026-12-29 01:02 UTC (28 Dec, 8:02 pm ET). The new condition was confirmed in the live page script. No test sessions were created on the live site for this deploy. Traffic went back to `convolab-api-00173-grs` for about a minute and a half (01:27:54 to 01:29:17 UTC) when a rollback command was run and then reversed; the logs show no conversation activity in that window.
- **Sessions affected.** All sessions opened from 01:02 UTC on 29 Dec, study and general app alike, in the first moment of loading only.

## 2026-12-28 20:05: persona setup options and openers tailored per persona (code and prompts)

- **Why.** Hanna, 28 Dec, testing on her iPhone: the "Before you start" answers were one shared list (a 15-year-old could be "Feels unappreciated"), and the opener hint was the same for every persona. She also asked that openers ask about the other person's side first and save the user's own reaction for later.
- **What changed** (PRs #336 and #337), general-app persona sessions only:
  - Each of the eight personas has its own options for how the other person reacts, what is going on for them, what worries the user, and a good outcome.
  - Each persona has its own "You go first" hint: name the specific thing and ask about their side; "your side can wait until they've explained".
  - The coach's turn-1 checklist now looks for that opener (a curious question, the user's reaction held back) instead of "I felt...". The shared partner rule softens on a specific moment plus real curiosity. The Maya, Alex and Mom coach notes match.
- **What did not change.** Study and pilot scenarios: the assembled partner prompts are byte-identical (`partnerPromptFrozen.safe.test.ts`), and the startup reconcile re-saved only the eight persona scenarios (0 created, 8 updated, 15 unchanged). None of this code runs for sessions with a `studySource`.
- **Expected effect.** None on study sessions. General-app persona sessions get persona-specific setup choices and a different opener coaching.
- **Live.** Revision `convolab-api-00173-grs` (main d9d5bcc), 100% traffic from about 2026-12-28 20:05 UTC; reconcile logged at 20:05:16-18 UTC. No test sessions were created on the live site for this deploy.
- **Sessions affected.** General-app persona sessions started from 20:05 UTC on. No study session.

## 2026-12-27 19:24: two more general-app practice personas (prompts)

- **Why.** Issue #319: Nebras added two practice personas to the six chosen with Tomer on 18 Dec (Hanna approved, 27 Dec).
- **What changed** (PRs #327 and #334): the "personal" section of the scenario picker gains "A friend who has not repaid a loan" (partner Jamie) and "A teammate who missed a draft deadline" (partner Taylor, set in a private message). Each has its own partner and coach prompt and the shared persona rules; the setup starts both at "defensive".
- **What did not change.** Study and pilot scenarios: the assembled partner prompts are byte-identical (`partnerPromptFrozen.safe.test.ts`), and the startup reconcile created only the two new scenarios (21 unchanged, 0 updated). The two personas are general-app scenarios (`audience: interpersonal`) and never appear in study sessions.
- **Expected effect.** None on study sessions. General-app users see eight persona cards instead of six.
- **Live.** Revision `convolab-api-00172-tlc` (main a6a5d15), 100% traffic from about 2026-12-27 19:24 UTC; reconcile logged at 19:24:46 UTC (`interpersonal-friend-loan`, `interpersonal-group-project` created). No test sessions were created on the live site for this deploy.
- **Sessions affected.** General-app sessions started on the two new personas from 19:24 UTC on. No study session.

## 2026-12-27 02:05: reply box and error handling in the conversation screen (code)

- **Why.** Issue #329: fixes from a review of the persona work. Most of it touches only the general app (personas, Create Your Own), but three small changes are in conversation code that the study pages share.
- **What changed for study participants** (PRs #331 and #332):
  - While the partner's reply is arriving, the reply box stays focused and read-only instead of disabled. It looks the same (dimmed) and still cannot send; on a phone the keyboard no longer closes after each message.
  - A message the server turns away before saving it (sent while the previous turn was still being saved, or too long) is taken off the screen and put back in the reply box with a short line: "Still finishing the last reply — try again in a moment." Before, it stayed on screen as if sent, got no reply and was not in the transcript.
  - If the server fails while handling a message, the participant now sees "Something went wrong. Please try again." instead of the screen waiting with no reply.
  - The message list scrolls only itself (not the page) and stays at the newest message as content grows.
- **What did not change.** Partner and coach prompts for every study and pilot scenario are byte-identical; a test pins the assembled partner prompts by hash (`partnerPromptFrozen.safe.test.ts`). The new safety screening, quota checks on coach questions, the 10-a-day start limit and the persona prompt changes apply only to general-app sessions, never to sessions with a `studySource`. Safe-area padding for phone notches only affects phones.
- **Expected effect.** Both arms equally, and only in edge cases (a very fast second message, a server error). No effect on what the partner or coach says.
- **Live.** Revision `convolab-api-00171-2dr` (main 50038f8), 100% traffic from 2026-12-27 02:05 UTC. The revision's `GIT_SHA` label reads `50038f8a` (a typo in the deploy command); the code is 50038f8. Startup reconcile re-saved only the six general-app interpersonal scenarios (`partnerSystemPrompt`); no study scenario changed. No test sessions were created on the live site for this deploy.
- **Sessions affected.** Code, so every session from 02:05 UTC on, including ones already in progress.

## 2026-12-22 20:31: coach side questions no longer echo the internal "[ASIDE QUESTION]" label (code)

- **Why.** Bug F25 / #321: when a participant asked the coach a private question, the coach (Gemini) sometimes began its answer with the prompt's internal label "[ASIDE QUESTION]", which was shown on screen and saved as is.
- **What changed** (`packages/api/src/ws/conversation.ts`, new `packages/api/src/lib/asideMarker.ts`, PR #322): the aside instructions gain one line, "Start straight with your answer; never repeat the [ASIDE QUESTION] marker or any other label from this prompt", and a leading "[ASIDE QUESTION]" is stripped from the answer before it is streamed or saved. Nothing else in the coach's main feedback or the partner changed.
- **Expected effect.** Coaching arm only, and only on private questions to the coach: the label no longer appears; answers are otherwise the same. The control arm has no coach and is unaffected. Answers already saved with the label are left as they are.
- **Live.** Revision `convolab-api-00168-647` (d203f9c), 100% traffic from 2026-12-22 20:31:53 UTC. Startup reconcile created only the six new general-app interpersonal scenarios; no study scenario prompt changed. No test sessions were created on the live site for this deploy.
- **Sessions affected.** The aside instructions live in code, not in the session record, so every coach-arm private question answered from 20:31:53 UTC on gets the new line, including sessions that started earlier. The same deploy also shipped #318, #320, #323 and #325, none of which changes the study flow.

## 2026-12-11 17:58: study contact line moved to a slim page footer, bottom right (code)

- **Why.** Hanna, 11 Dec: the line under the reply box was more prominent than needed; less prominent, bottom right of the page.
- **What changed** (`packages/app/src/pages/Conversation.tsx`): same wording and mailto link, now in a slim footer across the bottom of the page, right-aligned, 11 px, lighter grey. It no longer sits under the reply box. Study sessions only; regular-app sessions still have no such line.
- **Expected effect.** None on the conversation. The footer is the same in both arms and covers nothing (the coach panel's input stays above it).
- **Live.** Revision `convolab-api-00165-89f` (b1b37af, PR #312), 100% traffic from 2026-12-11 17:58 UTC. Test session to exclude: pid `DEPLOYCHECK2-11DEC` (grH01pEi3CYFoAsqw5aM, no message sent).
- **Sessions affected.** Study sessions loaded from 2026-12-11 17:58 UTC on. Sessions loaded between 17:42 and 17:58 UTC saw the line under the reply box instead. Both arms, identical.

---

## 2026-12-11 17:42: study contact line under the reply box (code)

- **Why.** The Harvard IRB (IRB26-1439) asked how participants reach the research team. Hanna, 11 Dec: participants should see how to contact her while they are in the app, not only in the consent script and debrief.
- **What changed** (`packages/app/src/pages/Conversation.tsx`): in study sessions only, a small line under the "Enter to send" hint reads "Questions about the study? Email Hanna Sistek at hsistek@fas.harvard.edu", with the address as a mailto link. The address comes from the same constant the About section uses. Regular-app sessions are unchanged.
- **Expected effect.** None on the conversation itself. Both arms see the identical line, so it does not differ by condition.
- **Live.** Revision `convolab-api-00164-dsj` (54ea222, PR #310), 100% traffic from 2026-12-11 17:42 UTC. Test sessions to exclude: pid `DEPLOYCHECK-11DEC` (szoWBkmTISHMKKe0K3bX, no message sent) and pid `HANNACHECK-11DEC` if present.
- **Sessions affected.** Study sessions loaded after the revision carrying this change starts serving (page code, so sessions in flight see it on their next page load). Both arms, identical.

---

## 2026-12-01: partners ease off if the participant seems genuinely distressed (live 2026-12-04 ~22:25 UTC, revision `convolab-api-00162-8sx`; prompts reconciled 22:24:40 UTC)

- **Why.** Hanna, 1 Dec: no partner prompt said what to do if a participant is genuinely hurt or upset rather than just arguing (found while reviewing the Angry Uncle persona, #272).
- **What changed** (`packages/database/seed/prompts/{male,female}{Maga,Progressive}.txt`): three lines added after "Do not endorse political violence.": if the other person seems genuinely hurt, frightened, or distressed, rather than simply disagreeing, the partner eases off, softens their tone, stops pressing the argument and responds with ordinary warmth, without changing their views. Identical in all four prompts apart from name and pronouns.
- **Expected effect.** None in an ordinary disagreement. It only applies when a participant shows real distress, which should be rare.
- **Sessions affected.** Study sessions created by a revision that includes this change (the partner prompt is stamped at session creation; the API reconciles prompts at startup). Both arms, identical.

---

## 2026-11-27: new partner openers for all 14 topic openers (live 2026-11-28 ~14:12 UTC, revision `convolab-api-00161-m7z`)

- **Why.** The team revised the openers (Hanna, 27 Nov; source: `ConvoLab_partner_openers_10Nov2026.docx`, "Proposed revision" column).
- **What changed** (`packages/api/src/lib/partnerOpeners.ts`): all 14 topic openers replaced with the team's revised wording, copied verbatim apart from straight apostrophes, trimmed trailing spaces and two grammar fixes Hanna approved on 28 Nov (right Healthcare "there are serious problems", was "there's"; right Environment "I want clean air, but I worry", was "I want clean air. But, I worry"). Every opener still starts "Hi, how's your day going?" and ends on the partner's position. The middle line is no longer identical: several openers now give the partner a personal detail first (owns a gun, works in construction, runs a small business, has organized workers, rents a home, worked in home health care), and the left Environment and left Healthcare openers drop "I've been thinking quite a bit about" altogether. Topic and partner ideology are therefore no longer the only differences between openers. The generic own-topic opener is unchanged.
- **Test change.** The test that required every opener to contain "I've been thinking quite a bit about" was removed, since the new copy varies that line on purpose. The greeting, no-dash, ends-on-a-statement and 15–40-word checks still apply (openers are now 23 to 37 words; were 21 to 33).
- **Sessions affected.** Partner-opens sessions created by a revision that includes this change (the opener is stamped at session creation). Participant-first sessions are unaffected.

---

## 2026-11-24: final-survey button needs 6 replies AND 8 minutes (live 2026-11-24 ~22:03 UTC, revision `convolab-api-00160-hs9`)

- **Why.** Hanna, 24 Nov: six short replies can take under three minutes, and the pilot wants participants to spend at least eight minutes in the conversation.
- **What changed** (`packages/app/src/pages/Conversation.tsx`): the "Keep chatting or continue to final survey" button unlocks only once the participant has sent 6 replies **and** 8 minutes have passed (was 6 replies **or** 8 minutes). The banner "You can continue as long as you like, or head to the survey whenever you are ready" now appears at that same moment, not at 8 minutes regardless of replies. While locked, the button reads "Final survey opens after a few more replies" if replies are short, or "Final survey opens a little later" if only time is short. "End conversation early" and the 12-minute automatic stop are unchanged.
- **Consequence.** A participant with fewer than 6 replies at 8 minutes can no longer use the survey button until they reach 6; otherwise the conversation ends at 12 minutes as before, or they use "End conversation early" (recorded as `early_exit`).
- **Both arms, identical.** Applies to sessions opened or reloaded after the deploy.

## 2026-11-17: unlocked final-survey button reads "Keep chatting or continue to final survey" (live 2026-11-18 ~01:05 UTC, revision `convolab-api-00158-cgs`)

- **Why.** Team meeting, 17 Nov: the button should say plainly that participants can keep talking, not only that they may leave.
- **What changed** (`packages/app/src/pages/Conversation.tsx`): once unlocked, the button reads "Keep chatting or continue to final survey" (was "Done talking? Go to final survey"). Style, the locked text and the unlock rule are unchanged.
- **Both arms, identical.** Applies to sessions opened or reloaded after the deploy.

## 2026-11-04: final-survey button no longer lights up when it unlocks, and reads "Done talking? Go to final survey" (live 2026-11-04 ~00:51 UTC, revision `convolab-api-00155-9rf`)

- **Why.** Once the reply minimum was reached, the button switched from a grey outline to a bright filled button, which invited participants to leave the conversation right away.
- **What changed** (`packages/app/src/pages/Conversation.tsx`): the button keeps the same grey outline style before and after it unlocks; only the dimming of the locked state goes away. Once unlocked it reads "Done talking? Go to final survey" (was "Continue to final survey"). The unlock rule is unchanged.
- **Both arms, identical.** Applies to sessions opened or reloaded after the deploy.

## 2026-11-03: "N replies left" counter removed from the conversation screen (live 2026-11-04 ~00:11 UTC, revision `convolab-api-00154-mkh`)

- **Why.** Pilot feedback: the countdown felt stressful. It counted toward a minimum (the final survey unlocks after `minParticipantTurns`, 6 by default), but read like a limit.
- **What changed** (`packages/app/src/pages/Conversation.tsx`): no number is shown. While the survey is locked, the (disabled) button reads "Final survey opens after a few more replies"; once unlocked it reads "Continue to final survey" with "Finish whenever you are ready" beside it, as before. The unlock rule itself is unchanged.
- **Both arms, identical.** Applies to sessions opened or reloaded after the deploy. Compare participant turn counts before and after the deploy if pacing matters for analysis.

## 2026-11-03: partner and coach told the US Eastern date and about Election Day (live 2026-11-03 ~21:51 UTC, revision `convolab-api-00152-d6c`)

- **Why.** User testing on Election Day 2026: asked "have you been to the polls yet?", the partner said it would vote "tomorrow". Search was available but not used, and the runtime context gave only the date. The date was also computed in UTC, so every US evening the model believed it was already the next day.
- **What changed** (`packages/api/src/lib/partnerRuntimePrompt.ts`, the runtime fact context appended to every partner reply and used by the coach):
  - "Today is ..." is now the US Eastern date (America/New_York), not UTC.
  - Within 14 days of a US general election (even years), one computed line says so: "Election Day ... is in N days", "Today is Election Day for the 2026 U.S. midterm elections; people are voting today ...", or "was N days ago ... search first" for results.
  - The search instruction now names elections, voting and anything happening today as current-events questions.
- **Both arms, identical.** Applies to all partner replies from the deploy onward, including sessions already in progress (the context is built at reply time). Outside the election window, only the date's time zone and the search wording differ.
- **Checked.** Three live replies from claude-sonnet-5 with the new context to "hi Ryan, curious if you've been to the polls yet?" on 3 Nov: all treated today as Election Day; none said tomorrow.

---

## 2026-10-28: partner openers start with a greeting (live 2026-10-28 ~18:52 UTC, revision `convolab-api-00149-rj5`)

- **Why.** Hanna, 28 Oct: the one-sentence openers of 1 Oct felt abrupt, a
  stranger stating a political position with no hello.
- **What changed.** All 14 topic openers and the generic own-topic opener
  (`packages/api/src/lib/partnerOpeners.ts`) now read: "Hi, how's your day
  going? I've been thinking quite a bit about [topic] lately." followed by
  the partner's position, which is unchanged in substance from the 1 Oct
  text. Every opener shares the greeting and frame, so topic and partner
  ideology remain the only differences; both arms on a given topic and
  ideology see identical text. Openers are 21 to 33 words (were 11 to 15).
  The intro card's "How do you respond?" is unchanged.
- **Partner first-turn instruction.** In the partner-opens variant the
  study prompt now says the opening included a greeting and that, if the
  participant answers it, the partner should acknowledge it briefly and
  naturally (`buildStudyPrompt` in `trpc/routers/study.ts`).
- **Scoring note.** A participant may spend part of turn 1 answering the
  greeting. Turn 1 is scored for Listen and Acknowledge in this variant.
- **Sessions affected.** Partner-opens sessions created by a revision that
  includes this change (the opener and the study prompt are stamped at
  session creation). Participant-first sessions are unaffected.

---

## 2026-10-15: partner must verify volunteered current events (runtime prompt line; live 2026-10-15 ~21:33 UTC, revision `convolab-api-00144-ncj`)

- **Why.** With search offered but model-decided, the partner volunteered
  specific stale events as current when the participant had not asked about
  news (observed 15 Oct: a greeting answered with a year-old National Guard
  situation asserted as ongoing; search offered, not used). The existing
  date-check line only fired when the conversation already concerned a live
  event.
- **What changed.** One line added to the runtime fact context
  (`partnerRuntimePrompt.ts`, appended to every partner prompt in both arms):
  a hard rule that a specific event may only be presented as happening now if
  this reply ran a search with current coverage; otherwise the partner opens
  from a general issue instead of naming current events.
- **Probed before shipping** (real prompt path, claude-sonnet-5): greeting
  turns now open from general issues with no search latency (3/3 trials,
  previously 2/2 asserted the stale event); a direct current-events question
  still searches and answered correctly that the deployment had ended.
- **Arms.** Both (the partner is shared). **Sessions affected.** New sessions
  from the deploy carrying this entry; sessions in flight keep their stamped
  prompt. All earlier sessions are testers.

---

## 2026-10-15: private coach asides no longer reach the partner (fix live 2026-10-15 ~00:47 UTC, revision `convolab-api-00143-7sx`; leak live 2026-10-04 to this deploy)

- **What was wrong.** Since the aside-memory change (PR #167, first deployed
  2026-10-04 with revision `convolab-api-00100-mqx`), a participant's private
  questions to the coach were also passed to the PARTNER as if spoken: asides
  share role `user` in the session's message list, and the partner's context
  filter selected on role alone. Treatment arm only (asides require the
  coach). This contradicted the coach panel's "[partner] can't see this side
  of the room", the PAP's private-channel description, and arm comparability.
- **What is unaffected.** The offline DQI scoring transcript (its loader
  drops asides) and the export's turn counts; the control arm; every main
  spoken turn.
- **The fix.** PR #221: the partner's context filter drops
  `messageType: 'aside'` (exported predicate `isSpokenToPartner`, with
  tests). The coach still sees asides, as designed.
- **Sessions affected.** Treatment-arm sessions where the participant used
  the aside channel between 2026-10-04 and this deploy; all are tester
  sessions (the pilot has not launched). Found by the 14 Oct PAP-vs-code
  audit (memo in Preanalysis plan/Notes/PAP_code_audit_14Oct2026.md).

---

## 2026-10-07: study partners can use web search (live 2026-10-07 ~04:10 UTC, revision `convolab-api-00126-fcv`)

- **Why.** Study sessions carry a persona snapshot and no scenario, and the
  search setting lived on the scenario, so study partners had never been
  offered search (every study turn logged `offered: false` since search was
  added) while every public-app turn had it. Found during the 7 Oct
  end-to-end test; Hanna decided 7 Oct to enable it rather than register the
  study partner as search-less.
- **What changed.** PR #196: `study.enter` snapshots
  `studyPartnerUseWebSearch` from the pilot scenario onto the session, and the
  runtime reads that snapshot when no scenario is attached. The coach still
  has no search. Exported per session as `partner_web_search`.
- **Arms.** Both, since the partner is shared. The search behaviour itself
  (cap, two-step reply, date line) is the 2026-10-07 #191 entry below; for
  study sessions it became effective only with this change.
- **Sessions affected.** New study sessions from revision
  `convolab-api-00126-fcv`. Study sessions created before 2026-10-07 04:10 UTC
  ran without search; all are tester sessions (the pilot has not launched).

---

## 2026-10-07: coach and live scorer start on send and see the conversation so far; coach first-response steps rewritten (live 2026-10-07 03:47 UTC, revision `convolab-api-00125-brj`)

- **What changed.** PR #192. The coach and the live LAPP scorer now start as
  soon as the participant sends a message, so the coach's note can appear
  while the partner is still replying. Both see the participant's message,
  the partner turn it was replying to, and the conversation before it, each
  line labelled by speaker; neither sees the partner's reply to the message
  being coached (previously the coach waited for that reply and saw only the
  single exchange, unlabelled history excluded).
- **Coach prompt.** Steps 2 and 3 of the first-response formula in the study
  coach prompts (seed data, applied by the startup reconcile on this deploy):
  warn about defensiveness only when specific wording warrants it; a direct
  question or topic change is not a risk by itself; build only on concerns
  the partner has actually voiced. Wording approved by Hanna 7 Oct.
- **Arms.** Coaching arm for the coach note and prompt; the live LAPP scorer
  context change applies wherever the scorer runs.
- **Sessions affected.** New sessions from revision `convolab-api-00125-brj`;
  sessions in flight keep the coach prompt stamped at creation. All earlier
  sessions are tester sessions.
- **PAP.** Registered in PAP v7.26, Section 3.3.

---

## 2026-10-07: partner search behaviour: date line, voice block, two-step reply, two searches per reply (live 2026-10-07 03:47 UTC, revision `convolab-api-00125-brj`)

- **What changed.** PR #191. The partner runtime prompt (identical for every
  persona, both arms) gains a current-date check line and a HOW YOU TALK
  block. On turns where the partner searches, the participant-facing reply is
  written in a second step from the facts found, without the search tool, so
  it reads as conversation rather than a news report. The search tool is the
  basic `web_search_20250305`, capped at two searches per reply (the dynamic
  tool took 15 to 45 s and up to 143k tokens on news questions; uncapped, the
  date check made the partner search four to nine times per reply).
- **Arms.** Both; the partner is shared.
- **Study caveat.** At this revision study partners still had no search (see
  the #196 entry above), so for study sessions the search parts took effect
  at 04:10 UTC with `convolab-api-00126-fcv`; the prompt additions (date
  line, HOW YOU TALK) applied to study partners from this revision.
- **Sessions affected.** New sessions from revision `convolab-api-00125-brj`.
  All earlier sessions are tester sessions.
- **PAP.** Registered in PAP v7.26, Section 3.3.

---

## 2026-10-03: study persona prompts standardized after pilot feedback (merged 2026-10-06 18:57 UTC as PR #157; live 2026-10-06 19:28 UTC, revision `convolab-api-00119-w86`)

- **What changed.** Replaced all four pilot persona prompts with the approved
  pilot-feedback versions. Every persona is now age 39 and a parent of two
  children, ages 9 and 6, with age-consistent career histories. Within each
  ideology, the male and female prompts differ only in name, pronouns, and
  strictly necessary grammatical gender changes.
- **Conversation behavior.** Preserved live-current-events handling, factual
  certainty safeguards, narrow factual/tactical/implementation concessions,
  resistance to gradual ideological drift, varied natural acknowledgments,
  and human texting style.
- **Delivery.** The repository text files remain the source of truth. The
  deploy-time reference-data reconcile updates changed stored scenarios after
  merge and deploy; no separate manual re-seed is required.
- **Sessions affected.** New sessions after the first deployment containing
  this change (revision `convolab-api-00119-w86`, 2026-10-06 19:28 UTC).
  Existing study sessions keep the prompt captured at creation. All study
  sessions on the new prompts so far are tester sessions.
- **Review.** Self-merged without review; went live with an unrelated deploy
  30 minutes later. Reviewed post hoc against the repository diff and kept by
  Hanna on 2026-10-11. The repo-level change is formatting (unwrapped lines,
  un-numbered belief list, de-hyphenated compounds) plus four instruction
  blocks added identically to all four personas: factual humility (never
  invent statistics, studies, or laws; qualify uncertain claims; a factual
  belief may update on credible information without ideological movement),
  varied acknowledgments (no templated "That's fair" openers), concession
  scoping, and anti-drift reinforcement. No belief, stance, or biographical
  fact was added, removed, or reworded (the age-39 biography predates this
  PR in the repo); male and female variants differ only by name and pronouns.
  The seed-time gender self-reference block is applied outside these files
  and is unchanged.

---

## 2026-10-01: partner openers shortened to spoken length (live 2026-10-01 11:36 UTC, revision `convolab-api-00081-fn7`)

- **Why.** The one-sentence openers of 30 Sep (see the entry below) still read
  as written prose at 21 to 32 words each. The partner's later turns follow a
  reply-length policy that aims at spoken sentences of 10 to 15 words, so the
  opener was the longest sentence the participant saw from the partner.
- **What changed.** All 14 topic openers (7 topics x 2 partner ideologies) and
  the generic own-topic opener were replaced with new approved copy of 11 to
  15 words each, one sentence stating the partner's position
  (`packages/api/src/lib/partnerOpeners.ts`). They remain fixed text,
  identical across participants in both arms for a given topic and partner
  ideology. The intro card's closing question, "How do you respond?", is
  unchanged.
- **Test.** The copy test
  (`packages/api/src/__tests__/partnerOpeners.safe.test.ts`) now bounds each
  opener at 8 to 16 words; the one-sentence and no-dash rules are unchanged.
- **Sessions affected.** New pilot sessions served by a revision that
  includes this change. Sessions already in flight keep the opener they were
  shown.

---

## 2026-09-30: partner openers shortened to one sentence; LAPP steps numbered on the landing page (live 2026-10-01 02:37 UTC, revision `convolab-api-00080-448`; superseded by the 2026-10-01 spoken-length openers before any non-tester session)

- **Why.** In the user-testing round of 29 Sep the partner openers (two to
  three sentences each) read long next to the new short-reply policy, where
  the partner answers in one or two sentences. A tester also asked which order
  the LAPP steps should be applied in, because the landing page showed them as
  a grid.
- **Partner openers.** Each of the 14 topic openers (7 topics x 2 partner
  ideologies) and the generic own-topic opener is now one sentence that states
  the partner's position (`packages/api/src/lib/partnerOpeners.ts`). The
  closing questions ("Where do you land on that?", "How do you see it?") are
  gone. The openers remain fixed, approved text, identical across
  participants in both arms for a given topic and partner ideology. The intro
  card's closing question, "How do you respond?", is unchanged and is the
  invitation to reply. The copy test
  (`packages/api/src/__tests__/partnerOpeners.safe.test.ts`) now requires
  exactly one sentence, 12 to 40 words, and no em or en dash.
- **LAPP steps.** The "Conversation framework" box on the pilot landing page
  (`packages/app/src/pages/PilotLanding.tsx`) now lists the steps as a single
  numbered column: 1. Listen, 2. Acknowledge, 3. Pivot, 4. Perspective. The
  descriptions are unchanged. The conversation screen's "What LAPP Means"
  panel is not changed.
- **Sessions affected.** New pilot sessions served by a revision that
  includes this change. Sessions already in flight keep the opener they were
  shown.

---

## 2026-09-29 — coach panel highlights a newly arrived coach reply (treatment arm only; merged by Andrew as PR #129, entry added 30 Sep; live 2026-10-01 ~02:36 UTC, revision `convolab-api-00080-448`)

When the coach posts an unprompted insight or answers a participant's question, the coach panel now shows a soft highlight ring around the new card for about two and a half seconds, so a participant who is reading the partner conversation notices that the coach has spoken. On narrow screens a dot appears on the coach icon; study sessions never show that icon, so this part does not reach the pilot. Nothing about the coach's text, timing or frequency changed, and the control arm has no coach panel, so it is unaffected. This is item #104 from the 15 September team meeting. It changes how noticeable the treatment is, not what it says, and is recorded here because anything a participant in either arm can see belongs in this log.

---

## 2026-09-27: a deploy now carries prompt and scenario changes (reference data reconciled at startup) (live 2026-09-27 ~21:37 UTC, revision `convolab-api-00079-p9r`)

- **What it does.** Every time the API starts (every Cloud Run revision, every
  new instance, every local restart) it runs `reconcileReferenceData()`
  (`packages/database/seed/seedDatabase.ts`) before it starts listening. For
  each scenario (keyed by slug) and each quota preset (keyed by name) in the
  repo it compares a `contentHash` (sha256 over the seeded fields, listed in
  `packages/database/seed/referenceHash.ts`) with the one stored on the
  Firestore document. Missing documents are created, documents whose hash
  differs are updated, equal ones are skipped. Each write is logged as
  `reference_seed_created` or `reference_seed_upserted` with the slug and the
  old and new hash; a run that writes nothing logs `reference_seed_unchanged`
  with counts. Written documents also carry `seedVersion` (the commit, from the
  `GIT_SHA` env var that `cloudbuild.yaml` now sets to the image tag) and
  `seededAt`, so the export can say which commit last wrote a prompt.
- **Practical consequence.** A prompt edit merged to `main` reaches new
  sessions as soon as the new revision starts, no manual step. The first
  deploy with this change rewrites every scenario once, because documents
  seeded earlier carry no hash; after that only real changes are written.
- **What it never touches.** Nothing is ever deleted. Only the `scenarios`
  and `quotaPresets` collections are read or written; sessions, messages,
  users and invitations are untouched. Updates merge into the stored
  document, so fields the seed does not write (ids, anything added by hand)
  survive; fields the seed does write are overwritten with the repo value.
  Test data (the dev admin and test invitation) is still seeded only in
  development and only into an empty database, exactly as before.
- **Startup never fails on it.** A reconcile error is logged at error level
  (`reference_seed_failed`) and the server carries on with whatever is stored.
  The server waits at most 5 seconds for the reconcile before it starts
  listening; if Firestore is slower, the reconcile finishes in the background
  (`reference_seed_background`).
- **In-flight study sessions are unaffected.** A study session copies its
  partner and coach prompts into its own record at creation
  (`customPartnerPrompt`, `customCoachPrompt`) and has no scenario id, so a
  prompt change applies to sessions created after the reconcile only.
- **Regular-app caveat.** Regular-app (invitation) sessions store only a
  `scenarioId`. The WebSocket handler loads the scenario document when the
  socket connects (`getSession` in `packages/api/src/data/sessions.ts`) and
  `ws/conversation.ts` builds each turn's system prompt from
  `scenario.partnerSystemPrompt` / `coachSystemPrompt` (and the scenario's
  model and web-search flags). So a regular-app conversation that is in
  progress when a reconcile changes its scenario switches to the new prompt
  from its first turn after the socket reconnects, which a deploy normally
  causes. This does not affect study sessions.
- **Switch.** `SEED_REFERENCE_ON_START=false` (or `0`) turns startup seeding
  off entirely; unset or anything else means on.
- **Manual path kept.** `FIRESTORE_PROJECT_ID=convolab-490517 pnpm -F
  @workspace/database seed:reference` still works, still refuses to run
  without an explicit `FIRESTORE_PROJECT_ID`, and now calls the same
  `reconcileReferenceData()`, so it writes only what changed and the two
  paths cannot diverge. Adding `--dry-run` (or `RECONCILE_DRY_RUN=1`) reads
  only and prints a table of what a real run would do: per scenario and
  preset, create, update or unchanged, and for update the differing fields
  (names, string lengths and sha256 only, never prompt text). A field the
  seed leaves unset (for example a hand-set `coachModel`) shows as `kept`,
  because updates merge and do not clear it.

---

## 2026-09-27 — persona prompts stored as plain text files (no change to any prompt text; live 2026-09-27 ~21:37 UTC, revision `convolab-api-00079-p9r`)

- **What changed.** The four study persona prompts moved out of TypeScript
  template strings (`packages/database/seed/prompts/*.ts`) into plain text
  files: `maleMaga.txt`, `femaleMaga.txt`, `maleProgressive.txt` and
  `femaleProgressive.txt` in the same folder. The seed now reads those files.
  How to edit them is in `docs/prompts-workflow.md`.
- **No prompt text changed.** Each .txt file was written from the old string
  and checked to be byte-identical to it before the strings were deleted. All
  eight seeded persona prompts (the 4 pilot scenarios and the 4 public-app
  copies) have the same sha256 as before the move;
  `seededPromptsUnchanged.test.ts` checks this against the values measured on
  the old code.
- **Why.** A prompt revision is now a readable text diff instead of an edit
  inside code, and new text can be pasted in rather than retyped. It is also
  groundwork for two planned changes: pulling the prompt text from the source
  document automatically, and updating the scenario records at deploy time.
- **Tests.** The old test pinned a hash of each prompt. It is replaced by
  checks on the text files themselves: each file exists and is non-empty,
  starts with `ROLE:`, has no stray whitespace, no em or en dash and no
  competing reply-length rule, and within each ideology the male and female
  prompts differ only in name and pronouns.
- **Participants.** Nothing changes for participants, and no re-seed is
  needed: the scenario records in Firestore already hold this exact text.

---

## 2026-09-26 — partner reply length: words-per-sentence and words-per-reply added to the runtime policy (live 2026-09-26 ~13:55 UTC, revision `convolab-api-00078-v5j`)

- **What was added.** Two lines in `PARTNER_RESPONSE_POLICY`
  (`packages/api/src/lib/partnerRuntimePrompt.ts`), placed right after the
  1-3 sentence line: "Keep sentences short, usually under 15 words. Talk the
  way people talk, not the way essays read." and "Most replies should be
  under 40 words in total. Never go past 60." The rest of the policy is
  unchanged.
- **Why.** The sentence rule was being met while replies still read long. On
  the 36 real sessions in the 25 Sep production export (206 partner replies),
  79% of replies had 1-3 sentences, but the median reply was 55.5 words
  (IQR 40 to 76), the median reply ran 19.0 words per sentence (IQR 15.0 to
  25.5), only 25% of replies were under 40 words and 43% were over 60.
  Three-sentence replies ran 55 to 70 words, about 20 to 23 words per
  sentence. Spoken conversation runs 10 to 15 words per sentence.
- **Same for everyone.** The policy is appended to every final partner prompt,
  so the new lines apply identically to all personas, both ideologies, both
  genders and both arms. `partnerReplyLength.safe.test.ts` now requires both
  lines verbatim, still requires the policy exactly once and last in every
  final partner prompt, and still requires the appended block to be
  byte-identical across personas.
- **Measured the same way.** `scripts/audit_reply_length.py` now also reports,
  per group, the median [Q1-Q3] of words per sentence (computed per reply) and
  the share of replies under 40 words and over 60 words. It still prints no
  message text. The numbers above are the pre-change baseline.

---

## 2026-09-25 — partner runtime prompt: date is now the real date; reply-length policy covered by tests (live 2026-09-26 ~13:35 UTC, revision `convolab-api-00077-q95`)

- **Wrong date since the fact block was added.** The partner's runtime fact
  block said "Today is August 6, 2026" as fixed text from the day it was
  added, so every conversation since then told the partner the wrong date.
  That matters whenever the partner reasons about current events or uses web
  search. It now carries the actual date (UTC) at the time of each reply,
  built by `buildFactContext()` in `packages/api/src/lib/partnerRuntimePrompt.ts`.
  The coach's insight prompt, which reused the same block, gets the real date
  too. The other three lines of the block are unchanged.
- **Reply-length policy unchanged, now tested.** The policy text itself
  (`PARTNER_RESPONSE_POLICY`: most replies 1-3 sentences, never past 4) is
  unchanged. It moved verbatim from `ws/conversation.ts` into
  `lib/partnerRuntimePrompt.ts` so tests can reach it. The final partner prompt
  is built exactly as before.
- **Prompt-level check.** `packages/api/src/__tests__/partnerReplyLength.safe.test.ts`
  asserts that no seeded study or general-app persona (or study prompt) carries
  a competing sentence or paragraph length rule, that the policy appears exactly
  once and last in every final partner prompt with its 1-3 / max 4 wording, and
  that the appended block is byte-identical across both ideologies and both
  genders.
- **Output-level check.** `scripts/audit_reply_length.py` measures real replies
  from a de-identified export without printing any text. On the 36 real
  sessions in the 25 Sep production export, 79% of partner replies were within
  1-3 sentences overall (median 55 words), and 88% in the V3 period, which
  covers only 6 sessions.

---

## 2026-09-25 — sessions now record which models they ran on (provenance for the frozen configuration; live 2026-09-25 ~19:52 UTC, revision `convolab-api-00076-cpj`)

The pre-analysis plan pins the partner, coach and live-scorer models and
requires the archive to say which model produced each transcript. Until now no
session recorded a model. The export filled `partner_model` and `coach_model`
from the live `scenarios` record, so it reported today's configuration rather
than what ran, and for study sessions (which carry no `scenarioId`) it wrote
null for both.

- **What is stored.** At creation (`study.enter`) every study session now
  stores three model identifiers: `studyPartnerModel`, `studyCoachModel` and
  `studyScorerModel`. They are resolved by `packages/api/src/lib/modelResolution.ts`,
  the same function the WebSocket handler uses at runtime, so the snapshot is
  the model the handler would pick for that session.
- **Runtime prefers the snapshot.** When a session carries the snapshot, the
  partner, coach (insights and asides) and live scorer run on the stored models
  and the `usageLogs` rows record them, so a later configuration change cannot
  move a study session that is already in flight. Sessions without a snapshot
  resolve exactly as before. Each connect of a study session logs
  `study_models_resolved` with the three models.
- **The export prefers the snapshot and flags rows without it.** Every record
  now has `partner_model`, `coach_model`, a new `scorer_model`, and a boolean
  `models_from_snapshot`. When the snapshot is present all three model columns
  come from it and the flag is true. When it is absent the old fallback applies
  (the live scenario record, null for study sessions), `scorer_model` is null,
  and the flag is false. Only rows with the flag set are trustworthy provenance.
- **Older sessions.** Sessions created before this change have no snapshot.
  Their provenance is recoverable from the `usageLogs` collection, which holds
  the `model` for each `sessionId` and `streamType` (`partner`, `coach`,
  `aside`). The live scorer does not write usage rows, so for those sessions
  the scorer model has to be taken from the deployed configuration at the time.

No participant-facing change: the models a new study session runs on are the
same as before.

---

## 2026-09-25 — export: coaching-engagement columns (analysis tooling only, no participant-facing change; live 2026-09-25 ~19:52 UTC, revision `convolab-api-00076-cpj`)

The transcript export (`scripts/export_transcripts_firestore.py`) now writes
three coaching-engagement columns into the `study` block of every study
session, keyed by `session_id` like the rest of the record. They implement the
"delivered" and "engaged with" links of the fidelity chain registered in
pre-analysis plan Section 4.1.1 and listed in Appendix D:

- `coach_insights_n`: the number of coach messages delivered on the main
  thread (role `coach`, message type `main` or missing). This is "delivered".
- `coach_aside_n`: the number of messages the participant wrote to the coach
  (role `user`, message type `aside`). This is "engaged with".
- `coach_aside`: 1 if `coach_aside_n` is at least 1, otherwise 0.

The columns are computed from the session's messages at export time, not read
from a stored session field, so they sit outside the `STUDY_FIELDS` mapping and
the export schema guard in `packages/api` is unaffected. Non-study sessions
keep `study: null` as before. The arm is not special-cased: a control session
has no coach messages, so it reads 0, 0 and 0 by construction, and a nonzero
control value would itself flag a delivery fault. `--stats` gains a matching
line per condition giving how many study sessions have `coach_aside` = 1 and
the mean `coach_insights_n`.

`turns` is unchanged. It already carried every message, asides and coach
messages included, each tagged with its role and type, and the DQI loader
drops them before scoring, so asides remain outside the scored transcript. The
counting rule lives in one pure function, `coaching_engagement()`, covered by
three pytest cases in `scripts/tests/test_export_engagement.py`.

Nothing a participant sees or does is affected. The exporter is a read-only
analysis script that runs on a researcher's machine, so no deploy and no
`seed:reference` run is needed.

---

## 2026-09-23 — pilot stays desktop-only: mobile controls hidden in study sessions, viewport gate on entry (live 2026-09-25 ~13:45 UTC, revision `convolab-api-00075-lbd`)

Pre-analysis plan Section 3.1 registers the pilot as a laptop or desktop study:
the coach sits in a rail beside the conversation, which the layout only does at
Tailwind's `lg` breakpoint and above, 1024 pixels. Nothing enforced that until
now. PR #114 (22 Sep) added phone support to the app: header buttons that open
the coach and the LAPP radar in bottom sheets on narrow screens, hidden again
at `lg` and `xl` where the rails reappear. That work is for the regular app and
stays there. Left ungated it would quietly have given study participants a
treatment surface the plan never registered, a coach summoned into a sheet over
the conversation rather than one sitting beside it throughout. That is the
August B6 problem in reverse: the same mismatch between what the plan registers
and what participants actually see.

Two changes, both code only, neither live yet.

First, the mobile coach and metrics controls are rendered only when the session
is not a study session. Both header buttons and both bottom sheets in
`Conversation.tsx` are now gated on the same `isStudySession` flag the page
already uses for the study header and the finish button. Regular app behaviour
is unchanged at every width.

Second, entry to the pilot is gated on width. On `/pilot` and `/study`, if the
browser window is narrower than 1024 pixels the page does not create a session.
It shows a full page notice headed "Please use a laptop or desktop computer",
telling the participant to open the link on a laptop or desktop computer or to
widen the window. The check runs before `study.enter` fires, so a participant
who arrives on a phone leaves behind no session row, no assigned condition and
no stub transcript, and can reopen the same link on a laptop later as if for
the first time. The notice re-checks on window resize, debounced at 200
milliseconds, and clears itself once the window is wide enough: `/study` then
runs its enter flow, and `/pilot` returns to the normal landing page with the
Start conversation button. The threshold lives in one constant,
`STUDY_MIN_VIEWPORT_WIDTH` in `packages/app/src/lib/studyViewport.ts`, tied
there to PAP 3.1 and to the Tailwind `lg` breakpoint.

The gate is width only. It does not look at user agent or touch capability, so
a touchscreen laptop passes and a desktop browser window dragged narrow does
not, which is the property the plan actually cares about: whether the
registered layout is available, not what kind of device is in the
participant's hands. Regular app routes are untouched; nothing outside `/pilot`
and `/study` is gated on width.

Blocks are observable. The first block of a page visit calls a new
`study.deviceBlocked` mutation, which writes nothing to the database and logs
one line at info with `event: 'study_device_blocked'`, the participant id, the
Qualtrics response id, the viewport width, the viewport height and which of the
two routes was blocked, so the rate is queryable in Cloud Run logs during
fielding. It reports once per visit rather than once per resize, and the call
is fire and forget, so a participant who is already being turned away never
also sees an error from the logging. Nothing is written to the database because
no session exists yet and the participant may widen the window a moment later
and take part normally, so a row would record an attempt rather than an
outcome. As with `study_reentry_blocked`, the log line is what actually records
this: `track()` is a no-op in this deployment.

The Prolific device screen remains the first layer. Participants are screened
to desktop there before they ever reach a ConvoLab link, and this gate is the
backstop for anyone who opens the link on a phone anyway, from a saved link or
an email. It tells them what to do instead of letting them start a session the
plan cannot use.

---

## 2026-09-23 — partner-opens variant behind a per-session flag (live 2026-09-25 ~13:45 UTC, revision `convolab-api-00075-lbd`)

Today the participant always writes first: they meet a scene-setting card, an
empty conversation, and the question "How do you begin?". This adds the other
variant, where the partner speaks first, and puts it behind a per-session
boolean so the two can be split-tested with user testers before one is locked
in for the pilot.

The flag is `studyPartnerOpens` on the session. It is set from the URL
parameter `partnerOpens` (also `PartnerOpens` or `partneropens`;
`1`/`0`/`true`/`false` all work) on both `/study` and `/pilot`, and a link that
says nothing falls back
to `STUDY_PARTNER_OPENS_DEFAULT` in `packages/api/src/trpc/routers/study.ts`,
which is currently **false**: participant-first, exactly as today. The default
lives in two places and they have to flip together: that constant, which is the
one that decides anything, and `PARTNER_OPENS_DEFAULT` in `PilotLanding.tsx`,
which only decides which sentence the landing page shows when the link is
silent. A link that carries an unrecognised value (anything other than `1`,
`0`, `true` or `false`) is refused with "Invalid partnerOpens value." rather
than quietly running the default, because a session that ran the wrong variant
cannot be repaired afterwards. Because the flag is stamped on the session at
creation, a conversation keeps whatever variant it started with.

The opener is fixed text, not generated. There is one written opener per topic
crossed with partner ideology (seven topics, two ideologies) plus one generic
opener for a participant who picked their own topic, in
`packages/api/src/lib/partnerOpeners.ts`. Every participant on a given topic
and partner ideology reads the identical first message, so the stimulus is the
same for all of them and the first participant turn is a response to a known
prompt rather than to whatever the model produced that day. The openers are
identical in the coaching and control arms; nothing about them varies by
condition. `study.enter` writes the opener straight to the transcript as the
first partner message before the participant's socket opens, so it arrives in
the normal history replay and survives a refresh. That write happens after the
session row exists, so the WebSocket layer seeds the opener on connect if it
finds a partner-opens session with an empty transcript, logging
`partner_opener_seeded_on_connect`; if the session has no usable partner
ideology it logs `partner_opener_seed_skipped` and runs without an opener
rather than guessing which side the partner is on. The seed is guarded on an
empty transcript, so it cannot fire twice or reach a conversation already
under way.

The partner's system prompt is branched to match: in this variant it is told it
has already opened, must not restate the opening, and must keep its first reply
short. That block replaces the whole participant-first instruction, so the
sentence "Say one thing you believe and stop; you have the rest of the
conversation to make the case." is dropped along with it; the opener already
did that job. Everything else in the prompt is identical between the two
variants.

This also corrects a pre-existing inconsistency, which affected only the
coaching arm. Turn numbering counted asides, so a participant who asked the
coach a question before writing anything to the partner had their real first
turn numbered 2: the coach and the scorer treated it as a mid-conversation
turn, and the stored LAPP `turnNumber` stopped lining up with the client's walk
over main messages. Turn numbering now counts main-thread participant messages
only, which is the rule the rest of the app already used.

Coach and live-scorer timing follows the same flag, with no second flag to
keep in sync. Unprompted coaching and live LAPP scoring are still withheld
from an exchange where the participant opened cold, but when the partner
opens, the participant's first turn is already a response, so both run from
turn 1. The rule is one function, `shouldRunPostExchangeJobs` in
`packages/api/src/lib/postExchangeGate.ts`, with unit tests for all four
cases. On that turn the coach and the scorer are also handed the opener as
context, labelled as the partner's opening statement, because neither of them
is given conversation history: without it they would be judging a reply to
something they cannot read. Nothing else in either prompt changes, and on
every later turn the prompts are byte-identical to today's.

The scene-setting card changes one sentence: "How do you begin?" becomes "How
do you respond?" when the partner has opened. Everything else in the card is
unchanged. The card now stays on screen until the participant's own first
message rather than until the first message of any kind, so in this variant
the reader sees the partner's bubble with the card beneath it, above the
input. The side rails and the LAPP panel also wait for the participant's first
message, so a lone opener does not make the page look like a conversation
already under way. On the pilot landing page the treatment-arm support box
says "From your first message onward" instead of "From your second message
onward" when the link turns the variant on.

Exports carry the flag as the column `partner_opens` in the study block of
`scripts/export_transcripts_firestore.py`, so a transcript can always be
assigned to the variant it ran under, including the mixed set of user-testing
sessions this will produce. It is exported as a plain true/false: sessions
created before today have no such field and all ran participant-first, so they
are coerced to false rather than exported as null, which would have made the
column three-valued for no reason.

Standing consequence for the pre-analysis plan, to act on when the variant is
chosen: if partner-first is the version that ships, Appendix B's rule
excluding the participant's opening turn from Listen and Acknowledge has to be
dropped, and the scoring prompt updated to match. That rule exists only
because a participant who opens cold has nothing to listen to or acknowledge.
When the partner opens, the first turn is a response like any other, and
excluding it would discard the turn that the manipulation is most likely to
affect. Note that the frozen LAPP scoring prompt (`lapp_prompt_v4.txt` in the
dqi-scoring pipeline) still carries that exclusion, so any partner-opens
user-testing transcript scored before that prompt is revised is scored under
the participant-first rule and its first-turn Listen and Acknowledge values
should not be read as measurements.

---

## 2026-09-21 — one conversation per participant, enforced (live 2026-09-21 ~18:52 UTC, revision `convolab-api-00072-bjl`)

A participant who finished their conversation and then reopened the study link
used to get a brand-new session. `study.enter` resumed a prior session only
while it was still ACTIVE with no `endedAt`, and otherwise fell through to
creating one. Two such pairs are in the August test data: one participant
exited and reopened the link 15 seconds later, producing a second transcript
with the same condition, topic and partner.

It now starts nothing. A returning participant whose conversation has ended
sees "You have already had this conversation" and a button to the final
survey, on both `/study` (the route the pre-survey redirects to) and `/pilot`.
An in-progress conversation still resumes on refresh, unchanged.

The finished session is deliberately NOT reopened: nothing in the WebSocket
layer refuses messages on a COMPLETED session, so reopening it would let a
participant extend a transcript that is already an outcome measure.

Re-entry attempts are logged by the API at info level with
`event: 'study_reentry_blocked'`, so the rate is queryable in Cloud Run logs
during fielding. They also emit the matching telemetry event, but note that
`track()` is a no-op in this deployment (`lib/telemetry.ts`), so the log line
is what actually records it.

The decision rule lives in `packages/api/src/lib/studySessionDecision.ts` with
11 unit tests, including one that reproduces the August pair. Pre-analysis plan
5.1 gains a matching "One conversation per participant" paragraph: if a
participant somehow holds two sessions, the earliest by entry timestamp is the
one analysed, a rule that refers only to entry order and never to transcript
content.

---

## 2026-09-21 — pilot landing page: corrected when the coach starts suggesting (live 2026-09-21 ~13:42 UTC, revision `convolab-api-00070-qt4`)

The treatment-arm support box said "Once you send your first message, a coach
appears beside the conversation with suggestions...". The coach panel does open
that early, and a participant can ask it a question from the start, but its
unprompted suggestions are deliberately withheld until the first exchange is
complete (`conversation.ts`: "Skip coach on the first exchange — let the user
form their own response first"). Every coaching transcript to date confirms it:
the first coach message lands after the participant's second message, unless
the participant wrote to the coach first.

Now reads: "A coach appears beside the conversation as soon as you start. From
your second message onward it will offer feedback and suggestions. You can also
ask it questions directly at any point." (Wording set by Hanna, 21 Sep. An
earlier revision on the same day named the four LAPP steps here; they were
dropped as redundant, since the Conversation framework box immediately below
already sets out Listen, Acknowledge, Pivot and Perspective.)

Treatment arm only, since the box is shown only when condition = 1. No
behaviour change; the copy now matches what the platform does. The wording
deliberately does not explain why the first turn is left alone, to avoid
drawing attention to a turn that is itself scored post-hoc.

---

## 2026-09-16 — scene-setting intro replaces the empty-conversation copy (live 2026-09-20 ~23:07 UTC, revision `convolab-api-00069-25z`)

Before the participant's first message the conversation page used to read
"<Name> is ready when you are. Open with a question. Listen before you push."
It now reads, for a study session:

> **Meet Megan.** She is a conservative who sees immigration differently from
> you. You have just sat down together and the topic has come up. Imagine this
> is a real conversation. How do you begin?

Name, pronoun, ideology label (liberal / conservative) and topic come from the
session's partner assignment. For "Pick your own topic" the sentence says
"sees politics differently from you" and "the topic you chose has come up",
since free text cannot be slotted into the sentence safely. Identical in both
arms; the old copy was also shown to both arms. Wording agreed by the team,
15 Sep 2026.

Public-app sessions with a partisan persona get the same intro with "sees things
differently from you" and no topic clause; the angry uncle, coworker and custom scenarios keep the old copy.
Participant turns are still the participant's own: the intro is text on the
page, not a message, and is not part of the transcript.

---

## 2026-09-16 — NOT A STUDY CHANGE: public-app personas get their own names (live 2026-09-20 ~23:07 UTC, revision `convolab-api-00069-25z`)

The four study personas now exist twice in the seed. The pilot records
(`progressive-left-*`, `populist-right-*`) are unchanged: Mark Johnson and
Megan Johnson, matched across ideology, tagged `audience: 'pilot'` and hidden
from the public scenario picker. Four public-app copies (`general-*`) are
generated from the same prompt text by name substitution: Joshua Moore and
Emily Davis (progressive), Ryan Taylor and Ashley Brown (right-populist). The
public names were chosen to sit with each persona's politics in FEC-donor and
voter-file name data while staying racially unmarked; the pilot keeps matched
names so the ideology contrast is not confounded with the name.

Study sessions are unaffected: `study.ts` resolves the pilot slugs directly.
Takes effect only after merge, deploy AND a reference-data re-seed.

---

## 2026-09-15 19:57 UTC — revision `convolab-api-00067-qt8` — pilot landing page names

The `/pilot` landing page introduced the partner with the pre-2026-09-05 first
names (Marcus or Maya on the left, Max or Megan on the right) while the
conversation itself has used Mark Johnson and Megan Johnson since the 5 Sep
re-seed. Three of the four cells therefore showed one first name on the landing
page and another in the chat. The preview now says Mark or Megan, matching the
stored personas. Code only; no re-seed.

Sessions entered between 2026-09-05 14:11 UTC and 2026-09-15 19:57 UTC saw the
mismatch. Commit `280e489`.

---

## 2026-09-05 — partner names matched across ideology (live 2026-09-05 ~14:11 UTC, revision `convolab-api-00066-6vv`)

All four personas are now **Mark Johnson** (male) and **Megan Johnson**
(female), replacing Marcus/Maya Johnson on the left and Max/Megan Briggs on the
right. The name now carries only the gender manipulation, which participants
need to perceive, and none of the ideology manipulation.

Name pair chosen on prototypicality grounds: Johnson is among the most common US
surnames and is common across racial groups, so it is less diagnostic than
Briggs. This matters because none of the personas state race, so the name was
doing that signalling implicitly.

✅ **LIVE from 2026-09-05 14:11 UTC** (revision `convolab-api-00066-6vv` plus a
re-seed). Sessions entered before that time keep the asymmetric naming described
in the 2026-09-03 entry; sessions after it have matched names.

The same deploy moved the reply-length rule out of the persona text and into the
runtime (`PARTNER_RESPONSE_POLICY`), so it now applies to all four personas
identically and by construction. No change to what the rule says.

Commits `4d6f10e` and `4c35a60`.

---

## 2026-09-03 — KNOWN CONDITION, not a change: partner name is confounded with ideology

Identified, not introduced, on this date. It has applied to every study session
so far and is **still live**.

The master persona document deliberately holds the partner's name constant
across the ideology manipulation — Max Briggs is both the right-leaning populist
and the left-wing progressive, Megan Briggs likewise — so that only the politics
differ. The code does not implement this. Production has one set of persona
records, shared by the general app and the pilot, and their names are:

| Slug | partnerPersona |
|---|---|
| `progressive-left-male` | Marcus Johnson |
| `progressive-left-female` | Maya Johnson |
| `populist-right-male` | Max Briggs |
| `populist-right-female` | Megan Briggs |

Partner ideology is randomised, so partner **name is perfectly correlated with
the ideology condition**: left arm gets Johnson, right arm gets Briggs. The name
appears in the conversation header and above every partner message, making it one
of the most salient cues in the interface. Any difference measured between
ideology conditions therefore includes whatever the name difference contributes,
and the two cannot be separated after the fact because they never varied
independently.

**Sessions affected: all 16 to date** (14 Aug – 31 Aug), 12 with a right-leaning
partner and 4 with a left-leaning one.

Two related conditions apply to the same sessions:
- The left personas are **not** the master document's Progressive Left. They are
  a different, older persona (age 28, "a mid-sized U.S. city") rather than the
  document's age-31 Youngstown one.
- The left personas are roughly **half the length** of the right ones (~1,100
  words vs ~2,400–2,600), so persona richness also varies with ideology.

No fix applied yet — pending a decision on which persona generation is canonical.
Logged as B21 and B22 in `docs/bugs.md`.

---

## 2026-08-26 23:24 UTC — revision `convolab-api-00065-bhr` — SURVEY PLATFORM MOVED

Hanna's Purdue postdoc ended and her Qualtrics account was closed. Both surveys
were re-uploaded to **Harvard Qualtrics** and have new ids.

| | Old (Purdue) | New (Harvard) |
|---|---|---|
| Pre-survey | `SV_cTT6h3GdIPz4LUG` | `SV_9TQmgGn73T5VRoq` |
| Post-survey | `SV_6RqHAgXaoysp5Ay` | `SV_0J6ib9FF8hWhqEm` |

`POST_SURVEY_URL` is now Secret Manager version 2. The app never references the
pre-survey — that link points *into* the app, so it changes on the Prolific side.

**Responses collected before this point live in the Purdue account**, which
Hanna can no longer access. The 24 Aug CSV export is a partial backup (114 rows,
4 genuine). Anything after that date, including Daniel's 26 Aug session, needs
retrieving by someone who still has Purdue access.

**Treat Harvard responses as a separate collection wave.** They are in a
different Qualtrics instance under different survey ids, and whether the
question-level fixes made before 26 Aug survived the export/re-upload has to be
re-verified rather than assumed.

Commit `eb13472`.

---

## 2026-08-26 19:03 UTC — revision `convolab-api-00063-m5b`

**Participant-visible, treatment-affecting.** Automatic coach insights were
being hidden once a participant used the one-on-one Q&A. The coach still
generated them and they were persisted — the panel rendered all insights in a
block above all Q&A while auto-scrolling to the bottom, so later insights landed
off-screen. Treatment-arm participants who used the aside stopped seeing the
per-turn coaching that is the intervention.

Also corrected coach-insight tone tinting, which had been showing each insight
with the previous turn's tone.

Sessions before this time in which a treatment participant used the Q&A should
be treated as having received reduced coaching *visibility* from that point on,
even though the coaching was generated. Daniel's session
`D7WHf1iUsbconj3bVXxD` (26 Aug) is one such case.

Commit `bf868ea`.

---

## 2026-08-25 19:06 UTC — revision `convolab-api-00062-m9d`

**Participant-visible, cosmetic.** The conversation header and input placeholder
showed `"Marcus Johnson: Pick your own topic"` instead of the topic the
participant typed. Affects own-topic participants only. The partner already
knew the real topic, so conversation content is unaffected.

Commit `6276c0c`.

---

## 2026-08-25 02:47 UTC — revision `convolab-api-00061-nfd` + re-seed

**The main partner-behaviour cutover.** Sessions entered before this time are
not comparable to those after on partner voice, reply length, or conversation
length.

### Partner reply length and shape (prompt — required the re-seed)

Measured beforehand on 97 real pilot turns: median 53 words, half of all turns
inside a 40-66 word band, median 3 sentences.

- Removed `"A strong response should usually do four things"` (answer, reason,
  concrete example, pushback). Four mandated beats produced the same shape and
  length every turn. Now a pick-one-or-two menu.
- Removed `"usually 3-6 sentences, 6-8 when challenged"`, which appeared twice
  in each populist persona, and `"prioritize argument quality over strict
  brevity"`.
- Added one shared policy to all four study personas: most replies 1-3
  sentences, never past 4, with an explicit instruction to vary length.
- **Removed a left/right confound.** The progressive personas had been told 2-4
  sentences and the populist personas 3-6. Partner ideology is randomised, so
  the two ideology conditions previously differed systematically in verbosity.

Commit `09f0700`.

### Partner gender (prompt — required the re-seed)

The two populist personas described themselves only in the third person
("Megan believes... She..."), stating gender nowhere the model reads as
first-person fact, and produced `"Guys like me"` from a woman. All four personas
now carry an explicit second-person gender and pronoun block.

The masculine-idiom warning is applied **only to the woman personas**: "guys
like me" is ordinary speech for a man, and since partner gender is randomised
the conditions must differ in gender alone.

Commit `e79a8d2` (as `ca8aa07` before rebase).

### Coach pronouns (prompt — stamped per session at creation)

The shared coach prompt is written in generic "they/their" because one prompt
serves all four personas, so the coach referred to a visibly female partner as
"they". The partner's name and pronouns are now injected per session.

Commit `e79a8d2`.

### First partner reply shortened (code)

Added to `buildStudyPrompt`, which is appended last and is the position where
the existing "Begin with an opinionated opening statement" instruction fires.
Instructs the partner to open in one or two sentences so participants are not
met with a block of text.

Commit `09f0700`.

### Conversation window: 7/8 minutes → 8/12 (code)

The soft cap changed meaning. It was a countdown to the end; it is now the point
at which the participant may leave.

- Survey unlocks at **8 minutes** regardless of turn count, or at 6 participant
  turns, whichever comes first.
- Hard stop moved to **12 minutes** and is the only limit that ends a
  conversation.
- "Wrapping up soon" warning moved from 90s before the soft cap to 90s before
  the hard stop.
- A voluntary finish now always records `participant_finish`. It previously
  recorded `soft_cap` once past the cap, which conflated "chose to stop" with
  "was stopped" — and after this change the cap enforces nothing.

Commit `30356f2`.

### Session timer no longer restarts on refresh (code)

The clock counted from page load, so a refresh handed the participant a fresh
window and the hard stop was unenforceable. It is now anchored server-side to
first conversation connect and persisted.

Commit `22d227e`.

### Starter prompts removed from study sessions (code)

Three hardcoded chips ("What changed at the plant?", "Tell me about your
grandparents") appeared in every scenario including all five partisan study
scenarios. They were experimenter-supplied openers landing on a scored first
turn in both arms. Removed for study sessions; retained for the non-study
practice app with rewritten copy.

Commit `22d227e`.

### Duplicate participant messages fixed (code)

A participant's own message could render twice when a reconnect replayed history
before the LAPP score arrived. Visible transcript corruption, no effect on
stored data.

Commit `e79a8d2`.

---

## Session classification

At the 2026-08-25 02:47 UTC cutover:

| | Sessions |
|---|---|
| Before — old partner behaviour | 12 |
| After — new partner behaviour | 1 |

The 12 earlier sessions span 2026-08-14 to 2026-08-24 and include several with
0-1 participant turns (abandoned or internal tests). Classify by
`studyEnteredAt` in the transcript export, not by export order.

---

## Qualtrics-side changes

Recorded here because they change what participants see, but they are not in
git.

- **2026-12-29, published about 18:47 UTC (1:47 pm ET)**: the pre-survey's End
  of Survey redirect now sends participants to `https://convolab.us/pilot` and
  adds `partnerOpens=1`. Changed by Hanna. Before this, the link went to the raw
  `run.app` address and carried no `partnerOpens`, so every study session ran
  participant-writes-first (the code default). From this change on, the partner
  opens with the fixed opener. The redirect lives in the Survey Flow's own End
  of Survey element, which overrides the End of Survey setting in the survey
  builder; an earlier edit to the builder setting alone had no effect. First
  session with the opener: 19:15 UTC. Sessions record the variant in
  `studyPartnerOpens`.
- **2026-08-24** — the open-ended `app_experience` question was displaying for
  one topic only, having been nested under a per-topic display logic. Fixed by
  Hanna. All 4 genuine post-survey responses before this date have it empty.
  Note a Qualtrics edit only reaches the live link once **published**; an
  un-published fix behaves exactly like an unfixed one.
- **Outstanding** — `Q55` pipes `${e://Field/Random ID}`, and no such embedded
  data field exists, so a participant who declines data use is shown a blank
  Random ID and has nothing to quote when requesting removal.

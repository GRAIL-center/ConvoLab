# App review access for the App Store and Google Play (#247)

Apple's and Google's reviewers must be able to reach every part of the app. If
something needs an invitation or a sign-in they can't get, the review fails
(App Store guideline 2.1; Play Console "App access"). This page has the notes to
paste into both consoles and a checklist for the demo account.

**Never put the demo account's password in this repository.** The repo is
public. The password goes only into the stores' private review fields and the
lab's password manager.

## What a reviewer can do without an account

The installed app opens on the partner picker (`/`, `PracticeLanding`). No
invitation is needed.

1. Before the first conversation, the **"Before you start" screen** asks the
   reviewer to confirm they are 18 or older (#246, PR #278).
2. **Continue as guest** starts a conversation. In the app, the robot check is
   App Check, not the reCAPTCHA box (#243), so it needs no input from the
   reviewer.
3. A guest can delete their conversations from the account menu ("Delete my
   conversations").

Limits a reviewer could run into (#138, PR #277):

| Limit | Effect on a reviewer |
| --- | --- |
| 5 free conversations per guest | After five, the app asks them to sign in. Reviewers who test a lot will hit this, so they need the demo account. |
| 15 new guest starts a day per network (30 an hour) | Unlikely for one reviewer, but possible if several share a network. Signed-in users don't count. |
| 50 new guest starts a day for all guests together | Unlikely during review. |

**Not reachable from the app, on purpose:** `/pilot` and `/study` (the research
study, entered only from Qualtrics), and `/admin` (staff only). Reviewers don't
need them, and the notes say so.

## What needs the demo account

- Keeping conversations across sessions and devices.
- More than five conversations.
- **Account deletion.** Apple checks that an account can be deleted inside the
  app (guideline 5.1.1(v)). The reviewer may actually delete the demo account,
  so check it still exists after every review and recreate it if not.

## The demo account

The app signs in with Google, so the demo account is a Google account.

1. Create it with a lab address, for example `convolab.appreview@gmail.com`
   (Hanna). Store the password in the lab's password manager.
2. Make it easy for a stranger to sign in:
   - turn **2-Step Verification off**;
   - add a recovery phone and email the lab controls, so Google's "Verify it's
     you" check can be answered if it appears;
   - sign in once from an iPhone and from an Android phone before submitting,
     so the account is not brand new.
3. Sign in to ConvoLab with it once (web or app), so a ConvoLab account exists.
   Have one short conversation, so the reviewer sees history.

**Risk:** Google sometimes still challenges a sign-in from an unfamiliar device
(the reviewer's). If that happens, the reviewer can't sign in and the review is
rejected. The usual remedy is a reply in the review thread with a new attempt
time, or an email-and-password demo account, which has no such challenge. Email
and password is what draft PR #306 adds. Whether ConvoLab offers it before
launch is still open (roadmap question 4).

If Sign in with Apple is added (#241), reviewers test it with their own Apple
ID, so it needs no demo account.

## Text for App Store Connect

App Store Connect > the app > the version > **App Review Information**.

- **Sign-in required:** tick it, and give the demo account's user name and
  password.
- **Contact information:** Hanna's name, phone and email (entered in the
  console, not here).
- **Notes** (at most 4,000 characters):

> ConvoLab lets adults practice difficult conversations about divisive topics
> with an AI conversation partner, while an AI coach suggests ways to listen and
> respond. It is an academic research project.
>
> How to review:
> 1. Open the app and choose a conversation partner and topic.
> 2. The "Before you start" screen explains that the partner and coach are AI.
>    Tick "I am 18 or older" and tap Continue.
> 3. Tap "Continue as guest" to start without an account. Guests get five free
>    conversations.
> 4. To test signed-in features (saved conversations, more conversations, and
>    deleting the account), tap "Sign in" and use the demo Google account
>    provided in the sign-in fields. Account deletion is in the account menu
>    under "Delete my account".
>
> The partner holds views the user may disagree with, by design.
>
> The app also contains research study pages that participants open only from
> our survey platform. Reviewers don't need them.
>
> If Google asks to verify the demo account, please reply here and we will
> confirm it right away.

## Text for Google Play Console

Play Console > App content > **App access** > "All or some functionality in my
app is restricted" > Add instructions.

- **Name:** ConvoLab demo account
- **Username / password:** the demo account
- **Any other information:**

> Without an account: open the app, pick a partner and topic, confirm you are
> 18 or older, and tap "Continue as guest". Guests get five free conversations.
> Signing in with the demo Google account unlocks saved conversations, more
> conversations, and account deletion (account menu, "Delete my account"). If Google asks
> to verify the account, contact us through the Play Console and we will confirm
> it right away.

## Before each submission

- [ ] The demo account still exists and signs in on a phone.
- [ ] The build being submitted can start a guest conversation (App Check is
      wired in, #243).
- [ ] The notes still match the app: the guest limit, menu labels, and the
      first-use screen wording.
- [ ] Contact details in both consoles are current.

Before the first submission, check the guest limit and the first-use screen
wording against the build. Both come from open PRs at the time of writing
(#277, #278).

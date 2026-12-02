# Scientific Writing — Course Companion

A web app for the Honours Student Program *Scientific Writing: Principles and
Practice* course. Students follow the five-class deck at their own pace, write
short in-app practice tasks, ask questions in a per-class discussion, and check
themselves with quizzes built from the deck's own "Quick Check" slides. The
instructor gets a password-protected dashboard showing everyone's progress.

## What's in it

- **Follow along** — the deck's slides in order (231 student-facing slides; the 22
  "Answer" slides are left out so students can't see answers ahead of the quiz),
  with next/back navigation, arrow-key and swipe support, and a progress bar
  per class.
- **Quizzes** — 4–5 multiple-choice questions per class, pulled directly from
  the course's own Quick Check / Answer slides.
- **Writing tasks** — one short task per class, grounded in exercises already
  in the deck (rewriting an overloaded sentence, writing a testable hypothesis,
  stating an honest limitation, etc.), with a save button and a short
  self-check checklist afterward.
- **Discussion** — a simple per-class text chat where students can ask
  questions and see each other's (and the instructor's) messages. Updates by
  polling every few seconds — no extra infrastructure required.
- **Accounts** — students sign in with their name and a 4-digit PIN (not a
  real password — just enough to keep each student's own progress separate
  and let them pick up where they left off on another device).
- **Tutor dashboard** (`/tutor`) — password-protected. Shows the roster with
  each student's slides-viewed and quiz scores per class, every writing
  submission (expandable), and a read-only view of each class's chat. The page
  refreshes itself every 10 seconds while the tab is visible (with Pause and
  Refresh-now controls), so you can leave it open during class. Has a
  "Danger zone" to permanently wipe all student data in one type-to-confirm
  action — use it once, right before real students start, to clear out any
  test accounts.

## Project structure

```
app/
  page.js                     Home page — the five classes and progress
  login/page.js                 Student sign in / sign up
  class/[id]/page.js             Slide viewer for one class
  class/[id]/quiz/page.js         Quiz for one class
  class/[id]/write/page.js        Writing task for one class
  class/[id]/chat/page.js         Discussion for one class
  tutor/page.js                  Tutor login
  tutor/dashboard/page.js         Tutor dashboard (server component)
  api/                           All backend routes (auth, state, writing, chat, tutor)
components/                     UI pieces (slide renderer, quiz, chat panel, header)
lib/
  db.js                          Data layer — Postgres in production, in-memory for local dev
  auth.js                        PIN hashing + signed session cookies
  ProgressProvider.js             Client-side auth/progress state, synced to the server
  storage.js                      localStorage cache (instant UX, works offline)
data/
  slides.json                    231 student-facing slides (answer slides removed)
  slideCounts.json               Per-class slide counts -- regenerate together with slides.json
  quizzes.json                    22 quiz questions extracted from the Quick Check slides
  writingTasks.js                 The five writing task prompts
  classes.js                      The five classes' titles, blurbs, and slide ranges
```

## Run it locally

Requires [Node.js](https://nodejs.org) 18 or later.

```bash
npm install
npm run dev
```

Open http://localhost:3000. **No database is required for local use** — with
no `DATABASE_URL` set, the app automatically uses an in-memory store so you
can try everything (sign up, chat, writing tasks, the tutor dashboard). That
in-memory data resets whenever the dev server restarts and does **not** work
correctly in production — see the next section before you deploy.

For the tutor dashboard locally, set a password first:

```bash
TUTOR_PASSWORD=your-password npm run dev
```

## Deploy it (GitHub + Vercel)

### 1. Push to GitHub

```bash
git init
git add .
git commit -m "Scientific writing course app"
git branch -M main
git remote add origin https://github.com/<your-username>/<repo-name>.git
git push -u origin main
```

### 2. Import it on Vercel

Go to https://vercel.com/new, import the repo, and click **Deploy**. Next.js
is auto-detected — no build configuration needed.

### 3. Connect a database (required for accounts, chat, writing tasks, and the dashboard)

The slide viewer and quizzes work immediately without this step, using each
visitor's own browser storage. But accounts, chat, writing submissions, and
the tutor dashboard all need a real shared database — without one, every
serverless request could land on a different empty in-memory store.

1. In your Vercel project, open the **Storage** tab → **Connect Database**.
2. Pick a Postgres provider from the Marketplace (**Neon** is the simplest —
   free tier, one click, no separate account setup). Supabase works too.
3. Connect it to this project. Vercel automatically adds a `DATABASE_URL`
   environment variable and redeploys.
4. The database tables are created automatically the first time the app
   queries them — there's no migration step to run by hand.

If your provider gives you a choice, use the **pooled** connection string
(often the one with `-pooler` in the hostname) — it's built for serverless
functions making many short-lived connections.

### 4. Set two more environment variables

In your Vercel project's **Settings → Environment Variables**, add:

| Name | Value |
|---|---|
| `SESSION_SECRET` | Any long random string (used to sign student login cookies) |
| `TUTOR_PASSWORD` | Whatever password you want to use to open `/tutor` |

Redeploy after adding these (Vercel will prompt you, or push any commit).

That's it — share the `*.vercel.app` URL with your 15 students, and use
`your-url.vercel.app/tutor` yourself.

## One attempt per quiz and writing task

- **Quizzes:** students must be logged in. Each answer is saved the moment it is chosen and cannot be changed;
  reloading the page resumes the attempt. The score is worked out on the server. When finished, students see their
  answers with the correct ones and explanations. There is no retake button.
- **Writing tasks:** students can save drafts (private to them), then press *Submit final answer* twice to submit.
  After that the text is read-only.
- **Tutor:** the dashboard's *Who has done what* section shows, per class, how many have finished and the names of
  those who haven't, plus a student-by-class grid (green done, amber started, red not started). *Allow retake* /
  *Reopen* gives one student another go.

## English / Japanese

Students can switch the interface between English and Japanese with the button in the header (remembered per
browser). In Japanese mode the menus, login, quizzes, writing tasks, messages and the slides are in Japanese.
Example sentences and the English phrases being taught stay in English on purpose. Students may answer in either language.

- Interface text: `lib/i18n.js`. Japanese slide text: `data/slides.ja.json` (English string → Japanese; a string with no entry is shown in English). Japanese quizzes: `data/quizzes.ja.json`. Japanese writing tasks: `data/writingTasks.js`.
- If you edit `data/quizzes.json`, make the same change in `data/quizzes.ja.json` (same order of options).

## Individual feedback

At the bottom of the tutor dashboard, **Feedback to students** lists every student. Open a name to post a
private note. It appears on that student's home page after they log in, and each student sees only
their own notes (the server reads the student from the signed session cookie).

- **Opened:** each note shows "Not opened yet" or "Opened <time>". A note counts as opened two seconds
  after the student loads their home page with it on screen.
- **Replies:** under each note the student can comment or ask a question, and you can answer. New
  replies from students show as a red banner at the top of the dashboard and a "new replies" badge on
  the student's row. They count as read when you open that row. Your answers show "Read <time>" once
  the student has seen them.
- **Delete:** deleting a note also deletes its replies.

Data lives in two tables, `feedback` and `feedback_replies`, created automatically on first use.

## Removing a student

In **Roster & Progress**, each student has a **Remove** link. It asks for confirmation, then deletes
that student and everything they produced: progress, quiz results, writing, in-class answers, chat
messages, feedback and replies. A removed student is logged out. If they log in again with the same
name, they start as a new account.

## Tutor dashboard extras

- **Always English.** The tutor pages ignore the language switch.
- **Language tags.** Each student has an EN / JA tag showing which interface they use.
- **Translate to English.** Answers containing Japanese get a link that opens Google Translate in a new tab with the
  answer filled in (the text is sent to Google only when you click).
- **Export for grading.** Two CSV downloads: a grades summary (one row per student) and all written answers
  (one row per answer). Both open in Excel with Japanese text intact.
- **Reset.** One button, clicked twice. Export first — the reset cannot be undone.

## Companion textbook

The home page shows a prominent banner linking to the free companion textbook at
<https://www.asime.online/ja/#materials>. To change the link or wording, edit the banner in `app/page.js`.

## In-class tasks

The orange task slides in the deck (Turn & Talk, Your Turn, Sort It Out, and so on — 28 in total) show an
**Your answer** box on the website. Answers save automatically and appear on the tutor dashboard under
**In-Class Task Answers**, grouped by class and task. Stored in the `activity_responses` table (created automatically).

## Phones and tablets

The whole site is responsive, for students and for the tutor dashboard.
Checked at 390 px (phone) and 820 px (tablet) with no sideways page scroll on any screen.

- **Slides:** one-handed use on a phone. Big Back/Next buttons pinned to the bottom (safe-area aware for iPhones), swipe left/right to change slides.
- **Quiz, writing task, discussion:** single-column layouts with 44 px tap targets.
- **Tutor dashboard:** on a tablet the full roster is visible; on a phone the roster scrolls sideways with the student-name column pinned. Auto-refresh keeps working.

## Notes on the content and design choices

- The deck's own "Quick Check → Answer" slide pairs became the quiz
  questions — nothing was invented. Classes 1, 3, and 5 have 4 questions
  each; Classes 2 and 4 have 5.
- The five writing tasks are adapted from exercises already in the deck
  (the "Try It" sentence rewrites, the aim/hypothesis examples, the
  limitation-statement examples) rather than written from scratch.
- Reference tables in the deck (e.g. "IMRAD at a Glance", the self-editing
  checklist) are reproduced as real tables, not screenshots.
- The 4-digit PIN is intentionally lightweight — it stops accidental name
  collisions and casual impersonation, not a determined attacker. Don't
  treat it as a real password, and don't put anything sensitive in the
  writing tasks or chat.
- Chat updates by polling (checking for new messages every 4 seconds)
  rather than a live push connection. At 15 students this is simpler and
  needs no extra infrastructure; messages typically appear within a few
  seconds.
- Progress and quiz scores are cached in the browser's local storage *and*
  synced to the database when a student is logged in, so the app still
  feels instant even on a slow connection, and logging in on a second
  device merges both devices' progress (keeping whichever is further
  along) rather than overwriting one with the other.

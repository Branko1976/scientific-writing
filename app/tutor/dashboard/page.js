import { Fragment } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { readTutorToken, TUTOR_COOKIE } from '../../../lib/auth';
import {
  listStudents,
  getAllProgress,
  getAllQuiz,
  getAllWriting,
  getAllActivities,
  getChatMessages,
  getAllFeedback,
  getAllFeedbackReplies,
  isDbConfigured,
} from '../../../lib/db';
import { CLASSES, slideCount } from '../../../data/classes';
import slides from '../../../data/slides.json';

const TASK_SLIDES = slides.filter((s) => s.activity);
import TutorLogoutButton from '../../../components/TutorLogoutButton';
import ResetDataButton from '../../../components/ResetDataButton';
import AutoRefresh from '../../../components/AutoRefresh';
import { LangBadge, TranslateLink } from '../../../components/TutorBits';
import ReopenButton from '../../../components/ReopenButton';
import FeedbackRow from '../../../components/FeedbackRow';
import RemoveStudentButton from '../../../components/RemoveStudentButton';

export const dynamic = 'force-dynamic';

function formatDate(value) {
  if (!value) return '';
  return new Date(value).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export default async function TutorDashboardPage() {
  const token = cookies().get(TUTOR_COOKIE)?.value;
  if (!readTutorToken(token)) redirect('/tutor');

  const [students, allProgress, allQuiz, allWriting, allActivities, allFeedback, allReplies] = await Promise.all([
    listStudents(),
    getAllProgress(),
    getAllQuiz(),
    getAllWriting(),
    getAllActivities(),
    getAllFeedback(),
    getAllFeedbackReplies(),
  ]);
  const feedbackByStudent = {};
  for (const f of allFeedback) (feedbackByStudent[f.studentId] ||= []).push(f);
  const repliesByNote = {};
  for (const r of allReplies) (repliesByNote[r.feedbackId] ||= []).push(r);
  const iso = (v) => (v ? new Date(v).toISOString() : null);
  const newRepliesFor = (sid) => allReplies.filter((r) => r.studentId === sid && r.author === 'student' && !r.readAt).length;
  const totalNewReplies = allReplies.filter((r) => r.author === 'student' && !r.readAt).length;
  const studentsWithNew = students.filter((s) => newRepliesFor(s.id) > 0);
  const studentsAlpha = [...students].sort((a, b) => a.name.localeCompare(b.name));

  const langById = {};
  for (const s of students) langById[s.id] = s.lang || 'en';
  const jaCount = students.filter((s) => s.lang === 'ja').length;

  const answersBySlide = {};
  for (const a of allActivities) (answersBySlide[a.slideN] ||= []).push(a);

  const chatByClass = {};
  for (const c of CLASSES) {
    chatByClass[c.id] = await getChatMessages(c.id, 0);
  }

  const progressLookup = {};
  for (const p of allProgress) progressLookup[`${p.studentId}:${p.classId}`] = p;
  const quizLookup = {};
  for (const q of allQuiz) quizLookup[`${q.studentId}:${q.classId}`] = q;

  const writingByClass = {};
  for (const c of CLASSES) writingByClass[c.id] = allWriting.filter((w) => w.classId === c.id);
  const writingLookup = {};
  for (const w of allWriting) writingLookup[`${w.studentId}:${w.classId}`] = w;

  // Completion status per student and class, for the overview.
  const quizState = (sid, cid) => {
    const q = quizLookup[`${sid}:${cid}`];
    if (!q) return { kind: 'none' };
    if (!q.completed) return { kind: 'partial', q };
    return { kind: 'done', q };
  };
  const writingState = (sid, cid) => {
    const w = writingLookup[`${sid}:${cid}`];
    if (w && w.submittedAt) return { kind: 'done', w };
    if (w && String(w.content || '').trim()) return { kind: 'partial', w };
    return { kind: 'none' };
  };
  const classSummary = CLASSES.map((c) => {
    const quizDone = students.filter((s) => quizState(s.id, c.id).kind === 'done');
    const writingDone = students.filter((s) => writingState(s.id, c.id).kind === 'done');
    return {
      c,
      quizDone: quizDone.length,
      writingDone: writingDone.length,
      quizMissing: students.filter((s) => quizState(s.id, c.id).kind !== 'done'),
      writingMissing: students.filter((s) => writingState(s.id, c.id).kind !== 'done'),
    };
  });

  return (
    <div className="mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-5 sm:pt-8">
      <div className="mb-6 flex flex-col gap-2 sm:mb-8 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">Instructor</p>
          <h1 className="mt-1 font-serif text-3xl font-semibold text-ink">Tutor Dashboard</h1>
        </div>
        <div className="flex flex-col items-start gap-0 sm:items-end">
          <TutorLogoutButton />
          <AutoRefresh />
        </div>
      </div>

      {!isDbConfigured() && (
        <div className="mb-8 rounded-lg border border-mark/40 bg-mark/[0.05] px-4 py-3 text-sm text-ink">
          No database is connected yet, so this is showing in-memory dev data only, and it will not
          persist or be shared correctly in production. Connect a Postgres database in your Vercel
          project&rsquo;s Storage tab and redeploy.
        </div>
      )}

      {totalNewReplies > 0 && (
        <a
          href="#feedback"
          data-testid="new-replies-banner"
          className="mb-8 flex items-center gap-3 rounded-lg border border-mark/40 bg-mark/[0.06] px-4 py-3 text-sm text-ink hover:bg-mark/[0.1]"
        >
          <span className="rounded-full bg-mark px-2 py-0.5 text-xs font-semibold text-white">{totalNewReplies}</span>
          <span>
            New {totalNewReplies === 1 ? 'reply' : 'replies'} to your feedback from{' '}
            {studentsWithNew.map((s) => s.name).join(', ')}.
          </span>
          <span className="ml-auto font-medium text-mark">Open &darr;</span>
        </a>
      )}

      <section className="mb-12" data-testid="completion">
        <h2 className="font-serif text-xl font-semibold text-ink">Who has done what</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Quizzes and writing tasks, one attempt each. Green = done, amber = started but not finished,
          red = not started. Use &ldquo;Allow retake&rdquo; or &ldquo;Reopen&rdquo; if a student needs another go.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {classSummary.map(({ c, quizDone, writingDone, quizMissing, writingMissing }) => (
            <div key={c.id} className="rounded-lg border border-line bg-card px-4 py-3" data-testid={`summary-${c.id}`}>
              <p className="text-sm font-semibold text-ink">Class {c.id}</p>
              <p className="mt-1 text-sm">
                <span className={quizDone === students.length && students.length ? 'text-emerald-700' : 'text-ink'}>
                  Quiz <b>{quizDone}/{students.length}</b>
                </span>
                <span className="text-ink-faint"> &middot; </span>
                <span className={writingDone === students.length && students.length ? 'text-emerald-700' : 'text-ink'}>
                  Writing <b>{writingDone}/{students.length}</b>
                </span>
              </p>
              {quizMissing.length > 0 && (
                <p className="mt-1.5 text-xs leading-relaxed text-ink-soft" data-testid={`missing-quiz-${c.id}`}>
                  <span className="font-semibold text-mark">No quiz:</span> {quizMissing.map((s) => s.name).join(', ')}
                </p>
              )}
              {writingMissing.length > 0 && (
                <p className="mt-1 text-xs leading-relaxed text-ink-soft" data-testid={`missing-writing-${c.id}`}>
                  <span className="font-semibold text-mark">No writing:</span> {writingMissing.map((s) => s.name).join(', ')}
                </p>
              )}
              {students.length > 0 && quizMissing.length === 0 && writingMissing.length === 0 && (
                <p className="mt-1.5 text-xs font-medium text-emerald-700">Everyone has finished.</p>
              )}
            </div>
          ))}
        </div>

        <div className="mt-4 overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm" data-testid="completion-table">
            <thead>
              <tr className="bg-paper">
                <th rowSpan={2} className="sticky left-0 z-10 border-r border-line bg-paper px-3 py-2 font-semibold text-ink sm:px-4">Student</th>
                {CLASSES.map((c) => (
                  <th key={c.id} colSpan={2} className="border-l border-line px-2 pt-2 text-center font-semibold text-ink">
                    Class {c.id}
                  </th>
                ))}
                <th rowSpan={2} className="border-l border-line px-3 py-2 text-center font-semibold text-ink">Done</th>
              </tr>
              <tr className="bg-paper text-[11px] font-medium uppercase tracking-wide text-ink-faint">
                {CLASSES.map((c) => (
                  <Fragment key={c.id}>
                    <th className="border-l border-line px-2 pb-1.5 text-center font-medium">Quiz</th>
                    <th className="px-2 pb-1.5 text-center font-medium">Writing</th>
                  </Fragment>
                ))}
              </tr>
            </thead>
            <tbody>
              {students.length === 0 && (
                <tr>
                  <td colSpan={12} className="px-4 py-6 text-center text-ink-faint">No students have signed in yet.</td>
                </tr>
              )}
              {students.map((s, i) => {
                let done = 0;
                return (
                  <tr key={s.id} className={i % 2 ? 'bg-card' : 'bg-paper/60'} data-testid="completion-row">
                    <td className={`sticky left-0 z-10 border-r border-t border-line px-3 py-2 font-medium text-ink sm:px-4 ${i % 2 ? 'bg-card' : 'bg-paper'}`}>
                      {s.name}
                      <LangBadge lang={s.lang} />
                    </td>
                    {CLASSES.map((c) => {
                      const qs = quizState(s.id, c.id);
                      const ws = writingState(s.id, c.id);
                      if (qs.kind === 'done') done += 1;
                      if (ws.kind === 'done') done += 1;
                      return (
                        <Fragment key={c.id}>
                          <td className="border-l border-t border-line px-2 py-2 text-center align-top" data-testid={`cell-quiz-${c.id}`}>
                            {qs.kind === 'done' && (
                              <span className="inline-block rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700">
                                {qs.q.score}/{qs.q.total}
                              </span>
                            )}
                            {qs.kind === 'partial' && (
                              <span className="inline-block rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-700" title="Quiz started but not finished">
                                {qs.q.answered}/{qs.q.total} answered
                              </span>
                            )}
                            {qs.kind === 'none' && (
                              <span className="inline-block rounded bg-mark/10 px-1.5 py-0.5 text-xs font-medium text-mark">Not taken</span>
                            )}
                            {qs.kind !== 'none' && (
                              <ReopenButton studentId={s.id} classId={c.id} what="quiz" studentName={s.name} />
                            )}
                          </td>
                          <td className="border-t border-line px-2 py-2 text-center align-top" data-testid={`cell-writing-${c.id}`}>
                            {ws.kind === 'done' && (
                              <span className="inline-block rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-semibold text-emerald-700">
                                &#10003; Submitted
                              </span>
                            )}
                            {ws.kind === 'partial' && (
                              <span className="inline-block rounded bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-700">Draft</span>
                            )}
                            {ws.kind === 'none' && (
                              <span className="inline-block rounded bg-mark/10 px-1.5 py-0.5 text-xs font-medium text-mark">Not started</span>
                            )}
                            {ws.kind === 'done' && (
                              <ReopenButton studentId={s.id} classId={c.id} what="writing" studentName={s.name} />
                            )}
                          </td>
                        </Fragment>
                      );
                    })}
                    <td className={`border-l border-t border-line px-3 py-2 text-center font-semibold ${done === 10 ? 'text-emerald-700' : 'text-ink'}`}>
                      {done}/10
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mb-10 rounded-lg border border-line bg-card px-5 py-4" data-testid="export-box">
        <h2 className="font-serif text-xl font-semibold text-ink">Export for grading</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Download spreadsheets (CSV, opens in Excel). Japanese text is kept as written.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a
            href="/api/tutor/export?type=grades"
            data-testid="export-grades"
            className="flex min-h-[44px] items-center rounded-md bg-ink px-4 text-sm font-medium text-white hover:opacity-90"
          >
            Grades summary (one row per student)
          </a>
          <a
            href="/api/tutor/export?type=answers"
            data-testid="export-answers"
            className="flex min-h-[44px] items-center rounded-md border border-line px-4 text-sm font-medium text-ink-soft hover:border-ink hover:text-ink"
          >
            All written answers (one row per answer)
          </a>
        </div>
      </section>

      <section className="mb-12">
        <h2 className="font-serif text-xl font-semibold text-ink">Roster &amp; Progress</h2>
        <p className="mt-1 text-sm text-ink-soft">
          {students.length} student{students.length === 1 ? '' : 's'} registered
          {students.length > 0 && (
            <span data-testid="lang-summary">
              {' '}&middot; {students.length - jaCount} using English, {jaCount} using Japanese
            </span>
          )}
          . Cells show slides viewed / quiz score. The EN / JA tag shows each student&rsquo;s interface language.
          Use <strong>Remove</strong> to delete a student and all of their work (for example a test account
          or someone who left the course).
        </p>

        <div className="mt-4 overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[620px] border-collapse text-left text-sm">
            <thead>
              <tr className="bg-paper">
                <th className="sticky left-0 z-10 border-r border-line bg-paper px-3 py-2.5 font-semibold text-ink sm:px-4">Student</th>
                {CLASSES.map((c) => (
                  <th key={c.id} className="px-4 py-2.5 font-semibold text-ink">
                    Class {c.id}
                  </th>
                ))}
                <th className="px-4 py-2.5"><span className="sr-only">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              {students.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-ink-faint">
                    No students have signed in yet.
                  </td>
                </tr>
              )}
              {students.map((s, i) => (
                <tr key={s.id} className={i % 2 ? 'bg-card' : 'bg-paper/60'}>
                  <td className={`sticky left-0 z-10 border-r border-t border-line px-3 py-2.5 font-medium text-ink sm:px-4 ${i % 2 ? 'bg-card' : 'bg-paper'}`}>{s.name}<LangBadge lang={s.lang} /></td>
                  {CLASSES.map((c) => {
                    const prog = progressLookup[`${s.id}:${c.id}`];
                    const quiz = quizLookup[`${s.id}:${c.id}`];
                    const total = slideCount(c.id);
                    const viewed = prog ? prog.maxSlide + 1 : 0;
                    return (
                      <td key={c.id} className="border-t border-line px-4 py-2.5 align-top text-ink-soft">
                        <div>
                          {viewed}/{total} slides
                        </div>
                        <div className="text-xs text-ink-faint">
                          {quiz && quiz.completed ? `Quiz ${quiz.score}/${quiz.total}` : quiz ? `Quiz in progress` : 'No quiz yet'}
                        </div>
                      </td>
                    );
                  })}
                  <td className="border-t border-line px-4 py-2.5 text-right align-top" data-testid={`roster-remove-${s.id}`}>
                    <RemoveStudentButton studentId={s.id} studentName={s.name} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mb-12" data-testid="task-answers">
        <h2 className="font-serif text-xl font-semibold text-ink">In-Class Task Answers</h2>
        <p className="mt-1 text-sm text-ink-soft">
          What students typed on the orange task slides. Open a task to read the answers aloud or compare them.
        </p>
        <div className="mt-4 space-y-6">
          {CLASSES.map((c) => {
            const tasks = TASK_SLIDES.filter((t) => t.classId === c.id);
            return (
              <div key={c.id}>
                <h3 className="text-sm font-semibold text-ink">
                  Class {c.id} &middot; {c.title}
                </h3>
                <div className="mt-2 space-y-2">
                  {tasks.map((t) => {
                    const list = answersBySlide[t.n] || [];
                    return (
                      <details key={t.n} className="rounded-lg border border-line bg-card px-4 py-2.5">
                        <summary className="cursor-pointer text-sm text-ink">
                          <span className="font-semibold text-mark">{t.eyebrow}</span>{' '}
                          <span className="font-medium">{t.title}</span>{' '}
                          <span className="whitespace-nowrap text-ink-faint">
                            &middot; {list.length}/{students.length} answered
                          </span>
                        </summary>
                        {list.length === 0 ? (
                          <p className="mt-2 text-sm text-ink-faint">No answers yet.</p>
                        ) : (
                          <ul className="mt-2 space-y-2">
                            {list.map((a) => (
                              <li key={a.studentId} className="text-sm">
                                <span className="font-medium text-ink">{a.studentName}</span>
                                <LangBadge lang={langById[a.studentId]} />
                                <p className="whitespace-pre-wrap leading-relaxed text-ink-soft">{a.content}</p>
                                <TranslateLink text={a.content} />
                              </li>
                            ))}
                          </ul>
                        )}
                      </details>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="mb-12">
        <h2 className="font-serif text-xl font-semibold text-ink">Writing Submissions</h2>
        <p className="mt-1 text-sm text-ink-soft">Final submissions only. Drafts stay private to the student until they submit.</p>
        <div className="mt-4 space-y-6">
          {CLASSES.map((c) => (
            <div key={c.id}>
              <h3 className="text-sm font-semibold text-ink">
                Class {c.id} &middot; {c.title}
              </h3>
              {writingByClass[c.id].filter((w) => w.submittedAt).length === 0 ? (
                <p className="mt-1.5 text-sm text-ink-faint">No submissions yet.</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {writingByClass[c.id].filter((w) => w.submittedAt).map((w) => (
                    <details key={`${w.studentId}-${w.classId}`} className="rounded-lg border border-line bg-card px-4 py-2.5">
                      <summary className="cursor-pointer text-sm font-medium text-ink">
                        {w.studentName}
                        <LangBadge lang={langById[w.studentId]} />{' '}
                        <span className="font-normal text-ink-faint">&middot; submitted {formatDate(w.submittedAt)}</span>
                      </summary>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink-soft">
                        {w.content}
                      </p>
                      <TranslateLink text={w.content} />
                    </details>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="font-serif text-xl font-semibold text-ink">Class Discussions</h2>
        <p className="mt-1 text-sm text-ink-soft">Read-only view of each class&rsquo;s chat.</p>
        <div className="mt-4 space-y-6">
          {CLASSES.map((c) => (
            <div key={c.id}>
              <h3 className="text-sm font-semibold text-ink">
                Class {c.id} &middot; {c.title}
              </h3>
              {chatByClass[c.id].length === 0 ? (
                <p className="mt-1.5 text-sm text-ink-faint">No messages yet.</p>
              ) : (
                <div className="mt-2 max-h-64 space-y-2 overflow-y-auto rounded-lg border border-line bg-card px-4 py-3">
                  {chatByClass[c.id].map((m) => (
                    <div key={m.id} className="text-sm">
                      <span className="font-medium text-ink">
                        {m.studentId == null ? 'Instructor' : m.authorName}
                      </span>{' '}
                      <span className="text-ink-faint">&middot; {formatDate(m.createdAt)}</span>
                      <p className="text-ink-soft">{m.body}</p>
                      <TranslateLink text={m.body} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="mb-12 scroll-mt-6" id="feedback" data-testid="feedback-section">
        <h2 className="font-serif text-xl font-semibold text-ink">Feedback to students</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Post a private note to one student. It appears on their home page after they log in, and
          each student sees only their own. You can see when they opened it, and students can reply
          with a comment or question under each note. Open a name to write, reply or read replies.
        </p>
        {students.length === 0 ? (
          <p className="mt-4 text-sm text-ink-faint">No students yet.</p>
        ) : (
          <div className="mt-4 divide-y divide-line rounded-lg border border-line bg-card">
            {studentsAlpha.map((s) => {
              const items = feedbackByStudent[s.id] || [];
              const unopened = items.filter((f) => !f.readAt).length;
              const lastOpened = items.filter((f) => f.readAt).map((f) => new Date(f.readAt)).sort((a, b) => b - a)[0];
              const summary =
                items.length === 0
                  ? 'No feedback yet'
                  : unopened
                    ? `${items.length} posted, ${unopened} not opened yet`
                    : `${items.length} posted, opened ${formatDate(lastOpened)}`;
              return (
                <FeedbackRow
                  key={s.id}
                  student={{ id: s.id, name: s.name, lang: s.lang }}
                  summary={summary}
                  newReplies={newRepliesFor(s.id)}
                  items={items.map((f) => ({
                    id: f.id,
                    body: f.body,
                    createdAt: iso(f.createdAt),
                    readAt: iso(f.readAt),
                    replies: (repliesByNote[f.id] || []).map((r) => ({
                      id: r.id,
                      author: r.author,
                      body: r.body,
                      createdAt: iso(r.createdAt),
                      readAt: iso(r.readAt),
                    })),
                  }))}
                />
              );
            })}
          </div>
        )}
      </section>

      <section className="mt-12">
        <ResetDataButton />
      </section>
    </div>
  );
}

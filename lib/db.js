// Data layer for students, progress, quiz results, writing submissions, and chat.
//
// If DATABASE_URL is set, everything is persisted to Postgres (works with any
// Postgres from the Vercel Marketplace — Neon, Supabase, etc). If it is not set,
// everything falls back to an in-memory store so `npm run dev` works with zero
// setup. The in-memory store does NOT persist across serverless invocations, so
// it must not be relied on in production — connect a real database before
// deploying the multi-user features.

const hasDb = Boolean(process.env.DATABASE_URL);

// ---------------------------------------------------------------------------
// In-memory fallback (dev only)
// ---------------------------------------------------------------------------
const mem = (globalThis.__swc_memdb ||= {
  students: [], // { id, name, nameLower, pinHash, pinSalt, createdAt }
  progress: new Map(), // `${studentId}:${classId}` -> { lastSlide, maxSlide, updatedAt }
  quiz: new Map(), // `${studentId}:${classId}` -> { score, total, updatedAt }
  writing: new Map(), // `${studentId}:${classId}` -> { content, updatedAt }
  activity: new Map(), // `${studentId}:${slideN}` -> { classId, content, updatedAt }
  chat: [], // { id, classId, studentId, authorName, body, createdAt }
  feedback: [], // { id, studentId, body, createdAt, readAt }
  feedbackReplies: [], // { id, feedbackId, studentId, author: 'student'|'tutor', body, createdAt, readAt }
  nextId: 1,
});
mem.feedback ||= [];
mem.feedbackReplies ||= [];

function memId() {
  return mem.nextId++;
}

// ---------------------------------------------------------------------------
// Postgres backend
// ---------------------------------------------------------------------------
let sqlClient = null;
let schemaReady = null;

async function getSql() {
  if (!sqlClient) {
    const postgres = (await import('postgres')).default;
    sqlClient = postgres(process.env.DATABASE_URL, {
      // DATABASE_SSL=disable is only for running tests against a local database.
      ssl: process.env.DATABASE_SSL === 'disable' ? false : 'require',
      max: 3,
      idle_timeout: 20,
    });
  }
  if (!schemaReady) {
    schemaReady = ensureSchema(sqlClient);
  }
  await schemaReady;
  return sqlClient;
}

async function ensureSchema(sql) {
  await sql`
    CREATE TABLE IF NOT EXISTS students (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      name_lower TEXT NOT NULL UNIQUE,
      pin_hash TEXT NOT NULL,
      pin_salt TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await sql`ALTER TABLE students ADD COLUMN IF NOT EXISTS lang TEXT NOT NULL DEFAULT 'en'`;
  await sql`
    CREATE TABLE IF NOT EXISTS progress (
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL,
      last_slide INTEGER NOT NULL DEFAULT 0,
      max_slide INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (student_id, class_id)
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS quiz_results (
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL,
      score INTEGER NOT NULL,
      total INTEGER NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (student_id, class_id)
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS activity_responses (
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      slide_n INTEGER NOT NULL,
      class_id INTEGER NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (student_id, slide_n)
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS writing_submissions (
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (student_id, class_id)
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id SERIAL PRIMARY KEY,
      class_id INTEGER NOT NULL,
      student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      author_name TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS chat_class_idx ON chat_messages (class_id, id)`;
  await sql`ALTER TABLE quiz_results ADD COLUMN IF NOT EXISTS answers TEXT`;
  await sql`ALTER TABLE quiz_results ADD COLUMN IF NOT EXISTS completed BOOLEAN NOT NULL DEFAULT true`;
  await sql`ALTER TABLE writing_submissions ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ`;
  await sql`
    CREATE TABLE IF NOT EXISTS feedback (
      id SERIAL PRIMARY KEY,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      read_at TIMESTAMPTZ
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS feedback_student_idx ON feedback (student_id, id)`;
  await sql`
    CREATE TABLE IF NOT EXISTS feedback_replies (
      id SERIAL PRIMARY KEY,
      feedback_id INTEGER NOT NULL REFERENCES feedback(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      author TEXT NOT NULL CHECK (author IN ('student', 'tutor')),
      body TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      read_at TIMESTAMPTZ
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS feedback_replies_student_idx ON feedback_replies (student_id, id)`;
}

// ---------------------------------------------------------------------------
// Students
// ---------------------------------------------------------------------------

export async function getStudentByName(name) {
  const nameLower = name.trim().toLowerCase();
  if (!hasDb) {
    return mem.students.find((s) => s.nameLower === nameLower) || null;
  }
  const sql = await getSql();
  const rows = await sql`SELECT * FROM students WHERE name_lower = ${nameLower} LIMIT 1`;
  return rows[0]
    ? { id: rows[0].id, name: rows[0].name, pinHash: rows[0].pin_hash, pinSalt: rows[0].pin_salt }
    : null;
}

export async function createStudent(name, pinHash, pinSalt) {
  const nameLower = name.trim().toLowerCase();
  if (!hasDb) {
    const student = { id: memId(), name: name.trim(), nameLower, pinHash, pinSalt, createdAt: Date.now() };
    mem.students.push(student);
    return student;
  }
  const sql = await getSql();
  const rows = await sql`
    INSERT INTO students (name, name_lower, pin_hash, pin_salt)
    VALUES (${name.trim()}, ${nameLower}, ${pinHash}, ${pinSalt})
    RETURNING id, name
  `;
  return { id: rows[0].id, name: rows[0].name, pinHash, pinSalt };
}

export async function getStudentById(id) {
  if (!hasDb) return mem.students.find((s) => s.id === id) || null;
  const sql = await getSql();
  const rows = await sql`SELECT id, name FROM students WHERE id = ${id} LIMIT 1`;
  return rows[0] || null;
}

// Removes one student and everything they produced: progress, quiz results,
// writing, in-class answers, chat messages, feedback and replies.
export async function deleteStudent(studentId) {
  if (!hasDb) {
    const i = mem.students.findIndex((s) => s.id === studentId);
    if (i < 0) return false;
    mem.students.splice(i, 1);
    for (const m of [mem.progress, mem.quiz, mem.writing, mem.activity]) {
      for (const k of [...m.keys()]) if (k.startsWith(`${studentId}:`)) m.delete(k);
    }
    mem.chat = mem.chat.filter((c) => c.studentId !== studentId);
    mem.feedback = mem.feedback.filter((f) => f.studentId !== studentId);
    mem.feedbackReplies = mem.feedbackReplies.filter((r) => r.studentId !== studentId);
    return true;
  }
  const sql = await getSql();
  return sql.begin(async (tx) => {
    await tx`DELETE FROM chat_messages WHERE student_id = ${studentId}`;
    const rows = await tx`DELETE FROM students WHERE id = ${studentId} RETURNING id`;
    return rows.length > 0;
  });
}

export async function listStudents() {
  if (!hasDb) {
    return [...mem.students]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((s) => ({ id: s.id, name: s.name, lang: s.lang || 'en' }));
  }
  const sql = await getSql();
  return sql`SELECT id, name, lang FROM students ORDER BY name_lower ASC`;
}

// Remember which interface language a student is using (shown on the tutor dashboard).
export async function setStudentLang(studentId, lang) {
  const value = lang === 'ja' ? 'ja' : 'en';
  if (!hasDb) {
    const s = mem.students.find((x) => x.id === studentId);
    if (s) s.lang = value;
    return;
  }
  const sql = await getSql();
  await sql`UPDATE students SET lang = ${value} WHERE id = ${studentId}`;
}

// ---------------------------------------------------------------------------
// Slide progress
// ---------------------------------------------------------------------------

export async function upsertSlideProgress(studentId, classId, lastSlide) {
  if (!hasDb) {
    const key = `${studentId}:${classId}`;
    const prev = mem.progress.get(key) || { lastSlide: 0, maxSlide: 0 };
    mem.progress.set(key, {
      lastSlide,
      maxSlide: Math.max(prev.maxSlide, lastSlide),
      updatedAt: Date.now(),
    });
    return;
  }
  const sql = await getSql();
  await sql`
    INSERT INTO progress (student_id, class_id, last_slide, max_slide, updated_at)
    VALUES (${studentId}, ${classId}, ${lastSlide}, ${lastSlide}, now())
    ON CONFLICT (student_id, class_id)
    DO UPDATE SET
      last_slide = ${lastSlide},
      max_slide = GREATEST(progress.max_slide, ${lastSlide}),
      updated_at = now()
  `;
}

export async function getProgressForStudent(studentId) {
  if (!hasDb) {
    const out = {};
    for (const [key, val] of mem.progress.entries()) {
      const [sid, cid] = key.split(':');
      if (Number(sid) === studentId) out[cid] = val;
    }
    return out;
  }
  const sql = await getSql();
  const rows = await sql`SELECT class_id, last_slide, max_slide FROM progress WHERE student_id = ${studentId}`;
  const out = {};
  for (const r of rows) out[r.class_id] = { lastSlide: r.last_slide, maxSlide: r.max_slide };
  return out;
}

// For the tutor dashboard: every student's progress across every class.
export async function getAllProgress() {
  if (!hasDb) {
    return [...mem.progress.entries()].map(([key, val]) => {
      const [sid, cid] = key.split(':');
      return { studentId: Number(sid), classId: Number(cid), lastSlide: val.lastSlide, maxSlide: val.maxSlide };
    });
  }
  const sql = await getSql();
  const rows = await sql`SELECT student_id, class_id, last_slide, max_slide FROM progress`;
  return rows.map((r) => ({ studentId: r.student_id, classId: r.class_id, lastSlide: r.last_slide, maxSlide: r.max_slide }));
}

// ---------------------------------------------------------------------------
// Quiz attempts: ONE attempt per student per class. Each answer is stored as
// it is given and cannot be changed, so reloading the page does not reset it.
// `answers` is a JSON array of chosen option indexes, in question order.
// Rows created before this rule (no answers stored) count as completed.
// ---------------------------------------------------------------------------

function parseAnswers(raw) {
  if (Array.isArray(raw)) return raw;
  try {
    const v = JSON.parse(raw || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export async function getQuizAttempt(studentId, classId) {
  if (!hasDb) {
    const v = mem.quiz.get(`${studentId}:${classId}`);
    return v ? { ...v, answers: v.answers || [] } : null;
  }
  const sql = await getSql();
  const rows = await sql`
    SELECT score, total, answers, completed, updated_at FROM quiz_results
    WHERE student_id = ${studentId} AND class_id = ${classId} LIMIT 1
  `;
  if (!rows[0]) return null;
  const r = rows[0];
  return { score: r.score, total: r.total, answers: parseAnswers(r.answers), completed: r.completed, updatedAt: r.updated_at };
}

// Stores one answer. Returns the updated attempt, or { error } when the answer
// is out of order or the attempt is already complete.
export async function recordQuizAnswer(studentId, classId, qIndex, choice, correctIndexes) {
  const total = correctIndexes.length;
  const prev = await getQuizAttempt(studentId, classId);
  if (prev && prev.completed) return { error: 'already-completed', attempt: prev };
  const answers = prev ? [...prev.answers] : [];
  if (qIndex !== answers.length) return { error: 'out-of-order', attempt: prev };
  answers.push(choice);
  const score = answers.filter((a, i) => a === correctIndexes[i]).length;
  const completed = answers.length >= total;
  if (!hasDb) {
    mem.quiz.set(`${studentId}:${classId}`, { score, total, answers, completed, updatedAt: Date.now() });
  } else {
    const sql = await getSql();
    const json = JSON.stringify(answers);
    if (prev) {
      const res = await sql`
        UPDATE quiz_results SET answers = ${json}, score = ${score}, total = ${total},
          completed = ${completed}, updated_at = now()
        WHERE student_id = ${studentId} AND class_id = ${classId}
          AND completed = false AND COALESCE(answers, '[]') = ${JSON.stringify(prev.answers)}
      `;
      if (res.count === 0) return { error: 'conflict', attempt: await getQuizAttempt(studentId, classId) };
    } else {
      const res = await sql`
        INSERT INTO quiz_results (student_id, class_id, score, total, answers, completed, updated_at)
        VALUES (${studentId}, ${classId}, ${score}, ${total}, ${json}, ${completed}, now())
        ON CONFLICT (student_id, class_id) DO NOTHING
      `;
      if (res.count === 0) return { error: 'conflict', attempt: await getQuizAttempt(studentId, classId) };
    }
  }
  return { attempt: { score, total, answers, completed } };
}

// Tutor action: clears a student's quiz attempt so they can take it again.
export async function clearQuizAttempt(studentId, classId) {
  if (!hasDb) {
    mem.quiz.delete(`${studentId}:${classId}`);
    return;
  }
  const sql = await getSql();
  await sql`DELETE FROM quiz_results WHERE student_id = ${studentId} AND class_id = ${classId}`;
}

export async function getQuizForStudent(studentId) {
  if (!hasDb) {
    const out = {};
    for (const [key, val] of mem.quiz.entries()) {
      const [sid, cid] = key.split(':');
      if (Number(sid) === studentId && val.completed !== false) out[cid] = { score: val.score, total: val.total };
    }
    return out;
  }
  const sql = await getSql();
  const rows = await sql`SELECT class_id, score, total FROM quiz_results WHERE student_id = ${studentId} AND completed = true`;
  const out = {};
  for (const r of rows) out[r.class_id] = { score: r.score, total: r.total };
  return out;
}

// For the tutor dashboard: every student's quiz results across every class.
export async function getAllQuiz() {
  if (!hasDb) {
    return [...mem.quiz.entries()].map(([key, val]) => {
      const [sid, cid] = key.split(':');
      return {
        studentId: Number(sid),
        classId: Number(cid),
        score: val.score,
        total: val.total,
        answered: (val.answers || []).length || val.total,
        completed: val.completed !== false,
        updatedAt: val.updatedAt,
      };
    });
  }
  const sql = await getSql();
  const rows = await sql`SELECT student_id, class_id, score, total, answers, completed, updated_at FROM quiz_results`;
  return rows.map((r) => ({
    studentId: r.student_id,
    classId: r.class_id,
    score: r.score,
    total: r.total,
    answered: r.answers ? parseAnswers(r.answers).length : r.total,
    completed: r.completed,
    updatedAt: r.updated_at,
  }));
}

// ---------------------------------------------------------------------------
// Writing submissions
// ---------------------------------------------------------------------------

// Draft saves are allowed until the student submits. After submitting, the
// text is final: further saves are refused (the tutor can reopen it).
export async function upsertWriting(studentId, classId, content, submit = false) {
  const prev = await getWriting(studentId, classId);
  if (prev && prev.submittedAt) return { error: 'already-submitted', submission: prev };
  if (!hasDb) {
    const now = Date.now();
    mem.writing.set(`${studentId}:${classId}`, { content, updatedAt: now, submittedAt: submit ? now : null });
    return { submission: mem.writing.get(`${studentId}:${classId}`) };
  }
  const sql = await getSql();
  const rows = await sql`
    INSERT INTO writing_submissions (student_id, class_id, content, updated_at, submitted_at)
    VALUES (${studentId}, ${classId}, ${content}, now(), ${submit ? sql`now()` : null})
    ON CONFLICT (student_id, class_id)
    DO UPDATE SET content = ${content}, updated_at = now(),
      submitted_at = ${submit ? sql`now()` : sql`writing_submissions.submitted_at`}
    WHERE writing_submissions.submitted_at IS NULL
    RETURNING content, updated_at, submitted_at
  `;
  if (!rows[0]) return { error: 'already-submitted', submission: await getWriting(studentId, classId) };
  return { submission: { content: rows[0].content, updatedAt: rows[0].updated_at, submittedAt: rows[0].submitted_at } };
}

export async function getWriting(studentId, classId) {
  if (!hasDb) {
    const v = mem.writing.get(`${studentId}:${classId}`);
    return v ? { submittedAt: null, ...v } : null;
  }
  const sql = await getSql();
  const rows = await sql`
    SELECT content, updated_at, submitted_at FROM writing_submissions
    WHERE student_id = ${studentId} AND class_id = ${classId} LIMIT 1
  `;
  return rows[0] ? { content: rows[0].content, updatedAt: rows[0].updated_at, submittedAt: rows[0].submitted_at } : null;
}

// Tutor action: lets a student edit and resubmit their writing task.
export async function reopenWriting(studentId, classId) {
  if (!hasDb) {
    const v = mem.writing.get(`${studentId}:${classId}`);
    if (v) v.submittedAt = null;
    return;
  }
  const sql = await getSql();
  await sql`UPDATE writing_submissions SET submitted_at = NULL WHERE student_id = ${studentId} AND class_id = ${classId}`;
}

// For the tutor dashboard: every submission, with student names attached.
export async function getAllWriting() {
  if (!hasDb) {
    const byName = new Map(mem.students.map((s) => [s.id, s.name]));
    return [...mem.writing.entries()].map(([key, val]) => {
      const [sid, cid] = key.split(':');
      return {
        studentId: Number(sid),
        studentName: byName.get(Number(sid)) || 'Unknown',
        classId: Number(cid),
        content: val.content,
        updatedAt: val.updatedAt,
        submittedAt: val.submittedAt || null,
      };
    });
  }
  const sql = await getSql();
  const rows = await sql`
    SELECT w.student_id, s.name AS student_name, w.class_id, w.content, w.updated_at, w.submitted_at
    FROM writing_submissions w
    JOIN students s ON s.id = w.student_id
    ORDER BY w.updated_at DESC
  `;
  return rows.map((r) => ({
    studentId: r.student_id,
    studentName: r.student_name,
    classId: r.class_id,
    content: r.content,
    updatedAt: r.updated_at,
    submittedAt: r.submitted_at,
  }));
}

// ---------------------------------------------------------------------------
// In-class task answers (one per student per task slide)
// ---------------------------------------------------------------------------

export async function upsertActivity(studentId, classId, slideN, content) {
  if (!hasDb) {
    mem.activity.set(`${studentId}:${slideN}`, { classId, content, updatedAt: Date.now() });
    return;
  }
  const sql = await getSql();
  await sql`
    INSERT INTO activity_responses (student_id, slide_n, class_id, content, updated_at)
    VALUES (${studentId}, ${slideN}, ${classId}, ${content}, now())
    ON CONFLICT (student_id, slide_n)
    DO UPDATE SET content = ${content}, class_id = ${classId}, updated_at = now()
  `;
}

export async function getActivitiesForStudent(studentId, classId) {
  if (!hasDb) {
    const out = {};
    for (const [key, val] of mem.activity.entries()) {
      const [sid, n] = key.split(':');
      if (Number(sid) === studentId && val.classId === classId) out[n] = val.content;
    }
    return out;
  }
  const sql = await getSql();
  const rows = await sql`
    SELECT slide_n, content FROM activity_responses
    WHERE student_id = ${studentId} AND class_id = ${classId}
  `;
  const out = {};
  for (const r of rows) out[r.slide_n] = r.content;
  return out;
}

export async function getAllActivities() {
  if (!hasDb) {
    const byName = new Map(mem.students.map((s) => [s.id, s.name]));
    return [...mem.activity.entries()]
      .map(([key, val]) => {
        const [sid, n] = key.split(':');
        return {
          studentId: Number(sid),
          studentName: byName.get(Number(sid)) || 'Unknown',
          slideN: Number(n),
          classId: val.classId,
          content: val.content,
          updatedAt: val.updatedAt,
        };
      })
      .filter((a) => a.content.trim());
  }
  const sql = await getSql();
  const rows = await sql`
    SELECT a.student_id, s.name AS student_name, a.slide_n, a.class_id, a.content, a.updated_at
    FROM activity_responses a
    JOIN students s ON s.id = a.student_id
    WHERE a.content <> ''
    ORDER BY s.name ASC
  `;
  return rows.map((r) => ({
    studentId: r.student_id,
    studentName: r.student_name,
    slideN: r.slide_n,
    classId: r.class_id,
    content: r.content,
    updatedAt: r.updated_at,
  }));
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

export async function postChatMessage(classId, studentId, authorName, body) {
  if (!hasDb) {
    const msg = { id: memId(), classId, studentId, authorName, body, createdAt: Date.now() };
    mem.chat.push(msg);
    return msg;
  }
  const sql = await getSql();
  const rows = await sql`
    INSERT INTO chat_messages (class_id, student_id, author_name, body)
    VALUES (${classId}, ${studentId}, ${authorName}, ${body})
    RETURNING id, class_id, student_id, author_name, body, created_at
  `;
  const r = rows[0];
  return { id: r.id, classId: r.class_id, studentId: r.student_id, authorName: r.author_name, body: r.body, createdAt: r.created_at };
}

export async function getChatMessages(classId, afterId = 0) {
  if (!hasDb) {
    return mem.chat.filter((m) => m.classId === classId && m.id > afterId).sort((a, b) => a.id - b.id);
  }
  const sql = await getSql();
  const rows = await sql`
    SELECT id, class_id, student_id, author_name, body, created_at
    FROM chat_messages
    WHERE class_id = ${classId} AND id > ${afterId}
    ORDER BY id ASC
    LIMIT 200
  `;
  return rows.map((r) => ({
    id: r.id,
    classId: r.class_id,
    studentId: r.student_id,
    authorName: r.author_name,
    body: r.body,
    createdAt: r.created_at,
  }));
}

// ---------------------------------------------------------------------------
// Individual feedback from the tutor. A student can only ever read the rows
// with their own student_id; only the tutor can write or delete.
// ---------------------------------------------------------------------------

function mapFeedback(r) {
  return { id: r.id, studentId: r.student_id, body: r.body, createdAt: r.created_at, readAt: r.read_at };
}

export async function addFeedback(studentId, body) {
  if (!hasDb) {
    if (!mem.students.some((s) => s.id === studentId)) return null;
    const item = { id: memId(), studentId, body, createdAt: Date.now(), readAt: null };
    mem.feedback.push(item);
    return item;
  }
  const sql = await getSql();
  const rows = await sql`
    INSERT INTO feedback (student_id, body)
    SELECT ${studentId}, ${body} WHERE EXISTS (SELECT 1 FROM students WHERE id = ${studentId})
    RETURNING id, student_id, body, created_at, read_at
  `;
  return rows[0] ? mapFeedback(rows[0]) : null;
}

export async function getFeedbackForStudent(studentId) {
  if (!hasDb) {
    return mem.feedback.filter((f) => f.studentId === studentId).sort((a, b) => b.id - a.id);
  }
  const sql = await getSql();
  const rows = await sql`
    SELECT id, student_id, body, created_at, read_at FROM feedback
    WHERE student_id = ${studentId} ORDER BY id DESC
  `;
  return rows.map(mapFeedback);
}

// The student opened their feedback: marks the tutor's notes and the tutor's
// replies as read.
export async function markFeedbackRead(studentId) {
  if (!hasDb) {
    const now = Date.now();
    for (const f of mem.feedback) if (f.studentId === studentId && !f.readAt) f.readAt = now;
    for (const r of mem.feedbackReplies) if (r.studentId === studentId && r.author === 'tutor' && !r.readAt) r.readAt = now;
    return;
  }
  const sql = await getSql();
  await sql`UPDATE feedback SET read_at = now() WHERE student_id = ${studentId} AND read_at IS NULL`;
  await sql`UPDATE feedback_replies SET read_at = now() WHERE student_id = ${studentId} AND author = 'tutor' AND read_at IS NULL`;
}

// ---- Replies: a student can comment on or ask about a feedback note, and the
// tutor can answer. Each reply carries the student_id of the note's owner, so
// a student only ever sees replies in their own threads.

function mapReply(r) {
  return {
    id: r.id,
    feedbackId: r.feedback_id,
    studentId: r.student_id,
    author: r.author,
    body: r.body,
    createdAt: r.created_at,
    readAt: r.read_at,
  };
}

// studentId: when set (a student is posting), the note must belong to them.
// Returns null if the note does not exist or is not theirs.
export async function addFeedbackReply(feedbackId, author, body, studentId = null) {
  if (!hasDb) {
    const f = mem.feedback.find((x) => x.id === feedbackId);
    if (!f || (studentId !== null && f.studentId !== studentId)) return null;
    const item = { id: memId(), feedbackId, studentId: f.studentId, author, body, createdAt: Date.now(), readAt: null };
    mem.feedbackReplies.push(item);
    return item;
  }
  const sql = await getSql();
  const rows = studentId === null
    ? await sql`
        INSERT INTO feedback_replies (feedback_id, student_id, author, body)
        SELECT id, student_id, ${author}, ${body} FROM feedback WHERE id = ${feedbackId}
        RETURNING id, feedback_id, student_id, author, body, created_at, read_at`
    : await sql`
        INSERT INTO feedback_replies (feedback_id, student_id, author, body)
        SELECT id, student_id, ${author}, ${body} FROM feedback WHERE id = ${feedbackId} AND student_id = ${studentId}
        RETURNING id, feedback_id, student_id, author, body, created_at, read_at`;
  return rows[0] ? mapReply(rows[0]) : null;
}

export async function getRepliesForStudent(studentId) {
  if (!hasDb) return mem.feedbackReplies.filter((r) => r.studentId === studentId).sort((a, b) => a.id - b.id);
  const sql = await getSql();
  const rows = await sql`
    SELECT id, feedback_id, student_id, author, body, created_at, read_at FROM feedback_replies
    WHERE student_id = ${studentId} ORDER BY id ASC
  `;
  return rows.map(mapReply);
}

export async function getAllFeedbackReplies() {
  if (!hasDb) return [...mem.feedbackReplies].sort((a, b) => a.id - b.id);
  const sql = await getSql();
  const rows = await sql`SELECT id, feedback_id, student_id, author, body, created_at, read_at FROM feedback_replies ORDER BY id ASC`;
  return rows.map(mapReply);
}

// The tutor opened a student's thread: marks that student's replies as read.
export async function markRepliesReadByTutor(studentId) {
  if (!hasDb) {
    const now = Date.now();
    for (const r of mem.feedbackReplies) if (r.studentId === studentId && r.author === 'student' && !r.readAt) r.readAt = now;
    return;
  }
  const sql = await getSql();
  await sql`UPDATE feedback_replies SET read_at = now() WHERE student_id = ${studentId} AND author = 'student' AND read_at IS NULL`;
}

export async function deleteFeedbackReply(id) {
  if (!hasDb) {
    const i = mem.feedbackReplies.findIndex((r) => r.id === id);
    if (i >= 0) mem.feedbackReplies.splice(i, 1);
    return;
  }
  const sql = await getSql();
  await sql`DELETE FROM feedback_replies WHERE id = ${id}`;
}

export async function getAllFeedback() {
  if (!hasDb) return [...mem.feedback].sort((a, b) => b.id - a.id);
  const sql = await getSql();
  const rows = await sql`SELECT id, student_id, body, created_at, read_at FROM feedback ORDER BY id DESC`;
  return rows.map(mapFeedback);
}

export async function deleteFeedback(id) {
  if (!hasDb) {
    const i = mem.feedback.findIndex((f) => f.id === id);
    if (i >= 0) mem.feedback.splice(i, 1);
    mem.feedbackReplies = mem.feedbackReplies.filter((r) => r.feedbackId !== id);
    return;
  }
  const sql = await getSql();
  await sql`DELETE FROM feedback WHERE id = ${id}`;
}

export function isDbConfigured() {
  return hasDb;
}

// ---------------------------------------------------------------------------
// Full reset — wipes every student, all progress, quiz results, writing
// submissions, and chat messages. Used by the tutor dashboard's "Danger
// zone" before real students start (clears out any test accounts).
// ---------------------------------------------------------------------------

export async function resetAllData() {
  if (!hasDb) {
    mem.students.length = 0;
    mem.progress.clear();
    mem.quiz.clear();
    mem.writing.clear();
    mem.activity.clear();
    mem.chat.length = 0;
    mem.feedback.length = 0;
    mem.feedbackReplies.length = 0;
    mem.nextId = 1;
    return;
  }
  const sql = await getSql();
  await sql`TRUNCATE TABLE feedback_replies, feedback, chat_messages, activity_responses, writing_submissions, quiz_results, progress, students RESTART IDENTITY CASCADE`;
}

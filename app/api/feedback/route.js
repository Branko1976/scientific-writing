import { NextResponse } from 'next/server';
import { getSessionStudent } from '../../../lib/auth';
import { getFeedbackForStudent, getRepliesForStudent, markFeedbackRead } from '../../../lib/db';

const iso = (v) => (v ? new Date(v).toISOString() : null);

// A student's own feedback from the tutor, with the reply thread under each
// note. The student id comes only from the signed session cookie, so nobody
// can read another student's feedback.
export async function GET(request) {
  const session = getSessionStudent(request);
  if (!session) return NextResponse.json({ error: 'Log in first.' }, { status: 401 });
  const [items, replies] = await Promise.all([
    getFeedbackForStudent(session.studentId),
    getRepliesForStudent(session.studentId),
  ]);
  const byNote = {};
  for (const r of replies) {
    (byNote[r.feedbackId] ||= []).push({
      id: r.id,
      author: r.author,
      body: r.body,
      createdAt: iso(r.createdAt),
      unread: r.author === 'tutor' && !r.readAt,
      seen: r.author === 'student' && Boolean(r.readAt),
    });
  }
  return NextResponse.json({
    items: items.map((f) => ({
      id: f.id,
      body: f.body,
      createdAt: iso(f.createdAt),
      unread: !f.readAt,
      replies: byNote[f.id] || [],
    })),
  });
}

// Marks all of the student's feedback (and the tutor's replies) as read.
export async function POST(request) {
  const session = getSessionStudent(request);
  if (!session) return NextResponse.json({ error: 'Log in first.' }, { status: 401 });
  await markFeedbackRead(session.studentId);
  return NextResponse.json({ ok: true });
}

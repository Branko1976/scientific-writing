import { NextResponse } from 'next/server';
import { getSessionStudent } from '../../../../lib/auth';
import { addFeedbackReply } from '../../../../lib/db';

const MAX_LEN = 2000;

// A student comments on, or asks a question about, one of their own feedback
// notes. The note must belong to the logged-in student.
export async function POST(request) {
  const session = getSessionStudent(request);
  if (!session) return NextResponse.json({ error: 'Log in first.' }, { status: 401 });
  let body = null;
  try {
    body = await request.json();
  } catch {}
  const feedbackId = Number(body?.feedbackId);
  const text = String(body?.body ?? '').trim();
  if (!Number.isInteger(feedbackId) || !text) return NextResponse.json({ error: 'Invalid data.' }, { status: 400 });
  if (text.length > MAX_LEN) return NextResponse.json({ error: `Keep it under ${MAX_LEN} characters.` }, { status: 400 });
  const item = await addFeedbackReply(feedbackId, 'student', text, session.studentId);
  if (!item) return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  return NextResponse.json({
    item: { id: item.id, author: item.author, body: item.body, createdAt: new Date(item.createdAt).toISOString(), unread: false, seen: false },
  });
}

import { NextResponse } from 'next/server';
import { getSessionTutor } from '../../../../../lib/auth';
import { addFeedbackReply, deleteFeedbackReply } from '../../../../../lib/db';

const MAX_LEN = 4000;

async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

// Tutor-only: answer a student's comment or question under a feedback note.
export async function POST(request) {
  if (!getSessionTutor(request)) return NextResponse.json({ error: 'Not authorized.' }, { status: 401 });
  const body = await readBody(request);
  const feedbackId = Number(body?.feedbackId);
  const text = String(body?.body ?? '').trim();
  if (!Number.isInteger(feedbackId) || !text) return NextResponse.json({ error: 'Invalid data.' }, { status: 400 });
  if (text.length > MAX_LEN) return NextResponse.json({ error: `Keep it under ${MAX_LEN} characters.` }, { status: 400 });
  const item = await addFeedbackReply(feedbackId, 'tutor', text);
  if (!item) return NextResponse.json({ error: 'Feedback not found.' }, { status: 404 });
  return NextResponse.json({ item });
}

// Tutor-only: delete one reply (either side's).
export async function DELETE(request) {
  if (!getSessionTutor(request)) return NextResponse.json({ error: 'Not authorized.' }, { status: 401 });
  const body = await readBody(request);
  const id = Number(body?.id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: 'Invalid data.' }, { status: 400 });
  await deleteFeedbackReply(id);
  return NextResponse.json({ ok: true });
}

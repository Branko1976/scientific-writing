import { NextResponse } from 'next/server';
import { getSessionTutor } from '../../../../lib/auth';
import { addFeedback, deleteFeedback } from '../../../../lib/db';

const MAX_LEN = 4000;

async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

// Tutor-only: post a feedback note to one student.
export async function POST(request) {
  if (!getSessionTutor(request)) return NextResponse.json({ error: 'Not authorized.' }, { status: 401 });
  const body = await readBody(request);
  const studentId = Number(body?.studentId);
  const text = String(body?.body ?? '').trim();
  if (!Number.isInteger(studentId) || !text) return NextResponse.json({ error: 'Invalid data.' }, { status: 400 });
  if (text.length > MAX_LEN) return NextResponse.json({ error: `Keep it under ${MAX_LEN} characters.` }, { status: 400 });
  const item = await addFeedback(studentId, text);
  if (!item) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
  return NextResponse.json({ item });
}

// Tutor-only: delete one feedback note.
export async function DELETE(request) {
  if (!getSessionTutor(request)) return NextResponse.json({ error: 'Not authorized.' }, { status: 401 });
  const body = await readBody(request);
  const id = Number(body?.id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: 'Invalid data.' }, { status: 400 });
  await deleteFeedback(id);
  return NextResponse.json({ ok: true });
}

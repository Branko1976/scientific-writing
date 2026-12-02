import { NextResponse } from 'next/server';
import { getSessionTutor } from '../../../../../lib/auth';
import { markRepliesReadByTutor } from '../../../../../lib/db';

// Tutor-only: the tutor opened a student's feedback thread, so that student's
// comments and questions count as read.
export async function POST(request) {
  if (!getSessionTutor(request)) return NextResponse.json({ error: 'Not authorized.' }, { status: 401 });
  let body = null;
  try {
    body = await request.json();
  } catch {}
  const studentId = Number(body?.studentId);
  if (!Number.isInteger(studentId)) return NextResponse.json({ error: 'Invalid data.' }, { status: 400 });
  await markRepliesReadByTutor(studentId);
  return NextResponse.json({ ok: true });
}

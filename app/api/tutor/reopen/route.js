import { NextResponse } from 'next/server';
import { getSessionTutor } from '../../../../lib/auth';
import { clearQuizAttempt, reopenWriting } from '../../../../lib/db';

// Tutor-only: give one student another go at a quiz, or unlock a submitted
// writing task so they can edit and submit it again.
export async function POST(request) {
  if (!getSessionTutor(request)) return NextResponse.json({ error: 'Not authorized.' }, { status: 401 });
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const studentId = Number(body?.studentId);
  const classId = Number(body?.classId);
  if (!Number.isInteger(studentId) || !Number.isInteger(classId)) {
    return NextResponse.json({ error: 'Invalid data.' }, { status: 400 });
  }
  if (body?.what === 'quiz') await clearQuizAttempt(studentId, classId);
  else if (body?.what === 'writing') await reopenWriting(studentId, classId);
  else return NextResponse.json({ error: 'Invalid data.' }, { status: 400 });
  return NextResponse.json({ ok: true });
}

import { NextResponse } from 'next/server';
import { getSessionTutor } from '../../../../lib/auth';
import { deleteStudent } from '../../../../lib/db';

// Tutor-only: remove one student and all of their data from the course.
export async function DELETE(request) {
  if (!getSessionTutor(request)) return NextResponse.json({ error: 'Not authorized.' }, { status: 401 });
  let body = null;
  try {
    body = await request.json();
  } catch {}
  const studentId = Number(body?.studentId);
  if (!Number.isInteger(studentId)) return NextResponse.json({ error: 'Invalid data.' }, { status: 400 });
  const removed = await deleteStudent(studentId);
  if (!removed) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

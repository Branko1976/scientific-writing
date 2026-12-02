import { NextResponse } from 'next/server';
import { getSessionStudent, STUDENT_COOKIE } from '../../../../lib/auth';
import { getStudentById } from '../../../../lib/db';

export async function GET(request) {
  const session = getSessionStudent(request);
  if (!session) return NextResponse.json({ loggedIn: false });
  // A student the tutor has removed is logged out.
  const student = await getStudentById(session.studentId);
  if (!student) {
    const res = NextResponse.json({ loggedIn: false });
    res.cookies.set(STUDENT_COOKIE, '', { path: '/', maxAge: 0 });
    return res;
  }
  return NextResponse.json({ loggedIn: true, id: session.studentId, name: session.name });
}

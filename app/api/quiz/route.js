import { NextResponse } from 'next/server';
import { getSessionStudent } from '../../../lib/auth';
import { getQuizAttempt, recordQuizAnswer } from '../../../lib/db';
import quizzes from '../../../data/quizzes.json';

export const dynamic = 'force-dynamic';

// The answer key comes from the server copy of the quiz (the Japanese quiz
// uses the same option order), so the score cannot be set by the browser.
function key(classId) {
  return (quizzes[String(classId)] || []).map((q) => q.correctIndex);
}

function view(attempt, total) {
  if (!attempt) return { answers: [], completed: false, score: 0, total };
  return {
    answers: attempt.answers,
    completed: !!attempt.completed,
    score: attempt.score,
    total: attempt.total || total,
  };
}

export async function GET(request) {
  const session = getSessionStudent(request);
  if (!session) return NextResponse.json({ error: 'Log in first.' }, { status: 401 });
  const classId = Number(new URL(request.url).searchParams.get('classId'));
  const k = key(classId);
  if (!k.length) return NextResponse.json({ error: 'Invalid class.' }, { status: 400 });
  const attempt = await getQuizAttempt(session.studentId, classId);
  return NextResponse.json(view(attempt, k.length));
}

export async function POST(request) {
  const session = getSessionStudent(request);
  if (!session) return NextResponse.json({ error: 'Log in first.' }, { status: 401 });
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const classId = Number(body?.classId);
  const qIndex = Number(body?.qIndex);
  const choice = Number(body?.choice);
  const k = key(classId);
  if (!k.length || !Number.isInteger(qIndex) || qIndex < 0 || qIndex >= k.length || ![0, 1, 2, 3].includes(choice)) {
    return NextResponse.json({ error: 'Invalid answer.' }, { status: 400 });
  }
  const result = await recordQuizAnswer(session.studentId, classId, qIndex, choice, k);
  if (result.error) {
    return NextResponse.json({ error: result.error, ...view(result.attempt, k.length) }, { status: 409 });
  }
  return NextResponse.json(view(result.attempt, k.length));
}

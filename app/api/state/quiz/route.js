import { NextResponse } from 'next/server';

// Quiz results are now recorded answer by answer through /api/quiz, with the
// score worked out on the server. This old endpoint no longer changes anything.
export async function POST() {
  return NextResponse.json({ skipped: true });
}

'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LangBadge } from './TutorBits';
import FeedbackComposer from './FeedbackComposer';

// One student's line in the tutor's "Feedback to students" list. Opening it
// shows the notes and replies, and marks the student's comments as read.
export default function FeedbackRow({ student, items, summary, newReplies }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const marking = useRef(false);

  useEffect(() => {
    if (!open || newReplies === 0 || marking.current) return;
    marking.current = true;
    fetch('/api/tutor/feedback/read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: student.id }),
    })
      .catch(() => {})
      .finally(() => {
        // Keep the "new" highlight visible for this view; it clears on the next refresh.
        setTimeout(() => {
          marking.current = false;
          router.refresh();
        }, 8000);
      });
  }, [open, newReplies, student.id, router]);

  return (
    <details
      className="group px-4 py-2"
      data-testid={`feedback-row-${student.id}`}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 py-1 text-sm">
        <span className="text-ink-faint transition-transform group-open:rotate-90">&#9656;</span>
        <span className="font-medium text-ink">{student.name}</span>
        <LangBadge lang={student.lang} />
        {newReplies > 0 && (
          <span
            className="rounded-full bg-mark px-2 py-0.5 text-[11px] font-semibold text-white"
            data-testid="feedback-new-replies"
          >
            {newReplies} new {newReplies === 1 ? 'reply' : 'replies'}
          </span>
        )}
        <span className="ml-auto text-xs text-ink-faint" data-testid="feedback-count">
          {summary}
        </span>
      </summary>
      <div className="pb-3 pt-2">
        <FeedbackComposer studentId={student.id} studentName={student.name} items={items} />
      </div>
    </details>
  );
}

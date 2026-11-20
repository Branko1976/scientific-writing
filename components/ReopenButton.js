'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

// Small tutor control: lets one student retake a quiz or resubmit a writing
// task. First click arms it, second click (within a few seconds) does it.
export default function ReopenButton({ studentId, classId, what, studentName }) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!armed) return undefined;
    const id = setTimeout(() => setArmed(false), 5000);
    return () => clearTimeout(id);
  }, [armed]);

  async function onClick() {
    if (!armed) {
      setArmed(true);
      return;
    }
    setBusy(true);
    try {
      await fetch('/api/tutor/reopen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId, classId, what }),
      });
      router.refresh();
    } finally {
      setBusy(false);
      setArmed(false);
    }
  }

  const label = what === 'quiz' ? 'Allow retake' : 'Reopen';
  const title =
    what === 'quiz'
      ? `Delete ${studentName}'s Class ${classId} quiz attempt so they can take it again`
      : `Unlock ${studentName}'s Class ${classId} writing task so they can edit and resubmit`;
  return (
    <button
      onClick={onClick}
      disabled={busy}
      title={title}
      data-testid={`reopen-${what}`}
      className={`mt-1 block rounded px-1.5 py-0.5 text-[11px] leading-tight transition-colors disabled:opacity-50 ${
        armed ? 'bg-mark text-white' : 'text-ink-faint underline decoration-dotted hover:text-ink'
      }`}
    >
      {busy ? '…' : armed ? 'Confirm?' : label}
    </button>
  );
}

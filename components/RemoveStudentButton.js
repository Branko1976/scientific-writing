'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Two-step "Remove" control for one student on the tutor dashboard. Deletes
// the student and all of their work after an explicit confirmation.
export default function RemoveStudentButton({ studentId, studentName }) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/tutor/student', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Could not remove.');
        return;
      }
      setArmed(false);
      router.refresh();
    } catch {
      setError('Could not remove. Check your connection.');
    } finally {
      setBusy(false);
    }
  }

  if (!armed) {
    return (
      <button
        onClick={() => setArmed(true)}
        data-testid={`remove-student-${studentId}`}
        className="text-xs text-ink-faint underline decoration-dotted hover:text-mark"
      >
        Remove
      </button>
    );
  }
  return (
    <div className="flex min-w-[220px] flex-col gap-1.5 text-xs" data-testid="remove-confirm">
      <span className="text-ink">
        Remove <strong>{studentName}</strong> and all their work? This cannot be undone.
      </span>
      <span className="flex gap-2">
        <button
          onClick={remove}
          disabled={busy}
          data-testid="remove-confirm-yes"
          className="rounded bg-mark px-2 py-1 font-semibold text-white disabled:opacity-50"
        >
          {busy ? 'Removing…' : 'Yes, remove'}
        </button>
        <button onClick={() => setArmed(false)} className="rounded border border-line px-2 py-1 text-ink-soft">
          Cancel
        </button>
      </span>
      {error && <span className="text-mark">{error}</span>}
    </div>
  );
}

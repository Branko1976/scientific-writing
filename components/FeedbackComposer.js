'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

function formatDate(value) {
  if (!value) return '';
  return new Date(value).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function DeleteButton({ url, id, testId = 'feedback-delete' }) {
  const router = useRouter();
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onClick() {
    if (!armed) {
      setArmed(true);
      setTimeout(() => setArmed(false), 5000);
      return;
    }
    setBusy(true);
    try {
      await fetch(url, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      router.refresh();
    } finally {
      setBusy(false);
      setArmed(false);
    }
  }

  return (
    <button
      onClick={onClick}
      disabled={busy}
      data-testid={testId}
      className={`rounded px-1.5 py-0.5 text-[11px] leading-tight disabled:opacity-50 ${
        armed ? 'bg-mark text-white' : 'text-ink-faint underline decoration-dotted hover:text-ink'
      }`}
    >
      {busy ? '…' : armed ? 'Confirm delete?' : 'Delete'}
    </button>
  );
}

// Text box + button that POSTs to the tutor API, then refreshes the dashboard.
function PostBox({ url, payload, placeholder, button, rows = 3, testPrefix }) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [posted, setPosted] = useState(false);

  async function onPost() {
    if (!text.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, body: text }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Could not post.');
        return;
      }
      setText('');
      setPosted(true);
      setTimeout(() => setPosted(false), 3000);
      router.refresh();
    } catch {
      setError('Could not post. Check your connection.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={rows}
        maxLength={4000}
        placeholder={placeholder}
        className="w-full rounded-md border border-line bg-white px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none"
        data-testid={`${testPrefix}-text`}
      />
      <div className="mt-1 flex items-center gap-3">
        <button
          onClick={onPost}
          disabled={busy || !text.trim()}
          className="rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
          data-testid={`${testPrefix}-post`}
        >
          {busy ? 'Posting…' : button}
        </button>
        {posted && <span className="text-xs text-emerald-700">Posted.</span>}
        {error && <span className="text-xs text-mark">{error}</span>}
      </div>
    </div>
  );
}

// Tutor control for one student: their feedback notes (with "opened" status),
// the reply thread under each note, a reply box, and a box for a new note.
export default function FeedbackComposer({ studentId, studentName, items }) {
  const [replyFor, setReplyFor] = useState(null);

  return (
    <div className="space-y-3" data-testid={`feedback-composer-${studentId}`}>
      {items.length > 0 && (
        <ul className="space-y-3">
          {items.map((f) => (
            <li key={f.id} className="rounded-md border border-line bg-paper px-3 py-2" data-testid="feedback-item">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] text-ink-faint">
                <span>Posted {formatDate(f.createdAt)}</span>
                <span
                  className={`rounded px-1.5 py-0.5 font-semibold ${
                    f.readAt ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                  }`}
                  data-testid="feedback-opened"
                >
                  {f.readAt ? `Opened ${formatDate(f.readAt)}` : 'Not opened yet'}
                </span>
                <span className="ml-auto">
                  <DeleteButton url="/api/tutor/feedback" id={f.id} />
                </span>
              </div>
              <p className="whitespace-pre-wrap text-sm text-ink">{f.body}</p>

              {f.replies.length > 0 && (
                <ul className="mt-2 space-y-1.5 border-t border-line pt-2" data-testid="tutor-thread">
                  {f.replies.map((r) => (
                    <li
                      key={r.id}
                      data-testid="tutor-reply"
                      className={`rounded px-2.5 py-1.5 text-sm ${
                        r.author === 'student'
                          ? `mr-8 ${r.readAt ? 'bg-white' : 'bg-mark/[0.07] ring-1 ring-mark/30'}`
                          : 'ml-8 bg-line/40'
                      }`}
                    >
                      <div className="mb-0.5 flex items-center gap-2 text-[11px] text-ink-faint">
                        <span className="font-semibold text-ink-soft">
                          {r.author === 'student' ? studentName : 'You'}
                        </span>
                        <span>{formatDate(r.createdAt)}</span>
                        {r.author === 'student' && !r.readAt && (
                          <span className="font-semibold text-mark">New</span>
                        )}
                        {r.author === 'tutor' && (
                          <span className={r.readAt ? 'text-emerald-700' : 'text-amber-700'}>
                            {r.readAt ? `Read ${formatDate(r.readAt)}` : 'Not read yet'}
                          </span>
                        )}
                        <span className="ml-auto">
                          <DeleteButton url="/api/tutor/feedback/reply" id={r.id} testId="reply-delete" />
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap text-ink">{r.body}</p>
                    </li>
                  ))}
                </ul>
              )}

              {replyFor === f.id ? (
                <div className="mt-2">
                  <PostBox
                    url="/api/tutor/feedback/reply"
                    payload={{ feedbackId: f.id }}
                    placeholder={`Reply to ${studentName}`}
                    button="Send reply"
                    testPrefix="tutor-reply"
                  />
                </div>
              ) : (
                <button
                  onClick={() => setReplyFor(f.id)}
                  className="mt-1.5 text-xs font-medium text-mark hover:underline"
                  data-testid="tutor-reply-open"
                >
                  Reply
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <PostBox
        url="/api/tutor/feedback"
        payload={{ studentId }}
        placeholder={`New feedback for ${studentName} (only they will see it)`}
        button="Post feedback"
        rows={5}
        testPrefix="feedback"
      />
    </div>
  );
}

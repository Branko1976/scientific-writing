'use client';

import { useEffect, useState } from 'react';
import { useLang } from '../lib/LanguageProvider';

function ReplyBox({ feedbackId, onSent }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function send() {
    if (!text.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/feedback/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ feedbackId, body: text }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || t('fb.sendError'));
        return;
      }
      onSent(data.item);
      setText('');
      setOpen(false);
    } catch {
      setError(t('fb.sendError'));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="mt-2 text-sm font-medium text-mark hover:underline"
        data-testid="feedback-reply-open"
      >
        {t('fb.reply')}
      </button>
    );
  }
  return (
    <div className="mt-3">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        maxLength={2000}
        autoFocus
        placeholder={t('fb.placeholder')}
        className="w-full rounded-md border border-line bg-white px-3 py-2 text-[15px] text-ink focus:border-ink focus:outline-none"
        data-testid="feedback-reply-text"
      />
      <div className="mt-1 flex items-center gap-3">
        <button
          onClick={send}
          disabled={busy || !text.trim()}
          className="rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
          data-testid="feedback-reply-send"
        >
          {busy ? t('fb.sending') : t('fb.send')}
        </button>
        <button onClick={() => setOpen(false)} className="text-sm text-ink-faint hover:text-ink">
          {t('fb.cancel')}
        </button>
        {error && <span className="text-xs text-mark">{error}</span>}
      </div>
    </div>
  );
}

// Shows the logged-in student's own feedback from the tutor, with a private
// thread under each note where the student can comment or ask a question.
// The server only ever returns the current student's notes (by their session).
export default function FeedbackCard() {
  const { t, lang } = useLang();
  const [items, setItems] = useState(null);

  useEffect(() => {
    let cancelled = false;
    let markTimer = null;
    fetch('/api/feedback', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((data) => {
        if (cancelled) return;
        const list = data.items || [];
        setItems(list);
        if (list.some((f) => f.unread || f.replies.some((r) => r.unread))) {
          markTimer = setTimeout(() => {
            fetch('/api/feedback', { method: 'POST' }).catch(() => {});
          }, 2000);
        }
      })
      .catch(() => !cancelled && setItems([]));
    return () => {
      cancelled = true;
      if (markTimer) clearTimeout(markTimer);
    };
  }, []);

  if (!items || items.length === 0) return null;

  const fmt = (v) =>
    new Date(v).toLocaleDateString(lang === 'ja' ? 'ja-JP' : 'en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
  const fmtTime = (v) =>
    new Date(v).toLocaleString(lang === 'ja' ? 'ja-JP' : 'en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  function addReply(feedbackId, reply) {
    setItems((list) => list.map((f) => (f.id === feedbackId ? { ...f, replies: [...f.replies, reply] } : f)));
  }

  const newBadge = (
    <span className="rounded bg-mark px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
      {t('fb.new')}
    </span>
  );

  return (
    <section
      className="mb-10 rounded-2xl border-2 border-mark/30 bg-card px-5 py-5 sm:px-7"
      data-testid="feedback-card"
      aria-label={t('fb.heading')}
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="font-serif text-xl font-semibold text-ink">{t('fb.heading')}</h2>
        <span className="text-xs text-ink-faint">{t('fb.private')}</span>
      </div>
      <ul className="mt-4 space-y-6">
        {items.map((f) => (
          <li key={f.id} className="border-l-2 border-mark/40 pl-4" data-testid="feedback-entry">
            <div className="mb-1 flex items-center gap-2 text-xs text-ink-faint">
              <span>{fmt(f.createdAt)}</span>
              {f.unread && newBadge}
              {lang === 'ja' && (
                <a
                  href={`https://translate.google.com/?sl=auto&tl=ja&op=translate&text=${encodeURIComponent(f.body)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto text-ink-faint underline decoration-dotted hover:text-ink"
                >
                  {t('fb.translate')}
                </a>
              )}
            </div>
            <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-ink">{f.body}</p>

            {f.replies.length > 0 && (
              <ul className="mt-3 space-y-2" data-testid="feedback-thread">
                {f.replies.map((r) => (
                  <li
                    key={r.id}
                    data-testid="feedback-reply"
                    className={`rounded-lg px-3 py-2 text-sm ${
                      r.author === 'student' ? 'ml-6 bg-paper' : 'mr-6 border border-mark/20 bg-white'
                    }`}
                  >
                    <div className="mb-0.5 flex items-center gap-2 text-[11px] text-ink-faint">
                      <span className="font-semibold text-ink-soft">
                        {r.author === 'student' ? t('fb.you') : t('fb.instructor')}
                      </span>
                      <span>{fmtTime(r.createdAt)}</span>
                      {r.unread && newBadge}
                      {r.seen && <span className="text-emerald-700">✓ {t('fb.seenByInstructor')}</span>}
                    </div>
                    <p className="whitespace-pre-wrap leading-relaxed text-ink">{r.body}</p>
                  </li>
                ))}
              </ul>
            )}
            <ReplyBox feedbackId={f.id} onSent={(r) => addReply(f.id, r)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

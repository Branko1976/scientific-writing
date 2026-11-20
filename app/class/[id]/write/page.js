'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { getClass } from '../../../../data/classes';
import { writingTask } from '../../../../data/writingTasks';
import { useLang } from '../../../../lib/LanguageProvider';
import { useProgress } from '../../../../lib/ProgressProvider';

const ACCENT_TEXT = {
  1: 'text-class-1',
  2: 'text-class-2',
  3: 'text-class-3',
  4: 'text-class-4',
  5: 'text-class-5',
};

export default function ClassWritePage({ params }) {
  const classId = Number(params.id);
  const cls = getClass(classId);
  const { t, lang } = useLang();
  const task = writingTask(classId, lang);
  const { auth, authReady } = useProgress();

  const [content, setContent] = useState('');
  const [status, setStatus] = useState('idle'); // idle | loading | saved | saving | submitting | error
  const [showCheck, setShowCheck] = useState(false);
  const [submittedAt, setSubmittedAt] = useState(null);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return undefined;
    const id = setTimeout(() => setArmed(false), 6000);
    return () => clearTimeout(id);
  }, [armed]);

  useEffect(() => {
    if (!authReady || !auth.loggedIn) return;
    setStatus('loading');
    fetch(`/api/writing?classId=${classId}`)
      .then((r) => r.json())
      .then((data) => {
        setContent(data.content || '');
        setSubmittedAt(data.submittedAt || null);
        if (data.submittedAt) setShowCheck(true);
        setStatus('idle');
      })
      .catch(() => setStatus('idle'));
  }, [authReady, auth.loggedIn, classId]);

  const save = useCallback(
    async (submit) => {
      setStatus(submit ? 'submitting' : 'saving');
      setArmed(false);
      try {
        const res = await fetch('/api/writing', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ classId, content, submit }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409) {
          // Already submitted (for example from another device): show the final text.
          setContent(data.content || content);
          setSubmittedAt(data.submittedAt || new Date().toISOString());
          setShowCheck(true);
          setStatus('idle');
          return;
        }
        if (!res.ok) throw new Error();
        if (data.submittedAt) {
          setSubmittedAt(data.submittedAt);
          setShowCheck(true);
        }
        setStatus('saved');
      } catch {
        setStatus('error');
      }
    },
    [classId, content]
  );

  if (!cls || !task) {
    return (
      <div className="mx-auto max-w-xl px-5 py-20 text-center">
        <p className="text-ink-soft">{t('common.noClass')}</p>
        <Link href="/" className="mt-4 inline-block text-mark underline">
          {t('common.backCourse')}
        </Link>
      </div>
    );
  }

  const words = content.trim() ? content.trim().split(/\s+/).length : 0;

  return (
    <div className="mx-auto max-w-2xl px-4 pb-24 pt-6 sm:px-6 sm:pt-8">
      <div className="mb-6 flex items-center justify-between text-sm">
        <Link href={`/class/${classId}`} className="-my-2 inline-block py-2 pr-2 text-ink-faint hover:text-ink">
          {t('common.backSlides')}
        </Link>
        <span className={`font-medium ${ACCENT_TEXT[classId]}`}>{t('write.header', { n: classId })}</span>
      </div>

      <h1 className="font-serif text-2xl font-semibold text-ink sm:text-3xl">{task.title}</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">{task.prompt}</p>

      {authReady && !auth.loggedIn ? (
        <div className="mt-8 rounded-lg border border-line bg-card px-5 py-6 text-center">
          <p className="text-sm text-ink-soft">{t('write.login')}</p>
          <Link
            href={`/login?next=${encodeURIComponent(`/class/${classId}/write`)}`}
            className="mt-3 inline-block rounded-md bg-ink px-4 py-2 text-sm font-medium text-white hover:opacity-90"
          >
            {t('header.login')}
          </Link>
        </div>
      ) : (
        <div className="mt-6">
          {submittedAt ? (
            <p
              className="mb-3 rounded-lg border border-emerald-600/30 bg-emerald-50 px-4 py-3 text-sm text-ink"
              data-testid="write-submitted"
            >
              {t('write.submittedOn', { date: new Date(submittedAt).toLocaleString(lang === 'ja' ? 'ja-JP' : undefined) })}
            </p>
          ) : (
            <p className="mb-3 text-xs text-ink-faint">{t('write.draftNote')}</p>
          )}
          <textarea
            value={content}
            readOnly={!!submittedAt}
            onChange={(e) => {
              setContent(e.target.value);
              setStatus('idle');
              setArmed(false);
            }}
            placeholder={task.placeholder}
            rows={10}
            className={`w-full rounded-lg border border-line px-4 py-3 text-[15px] leading-relaxed text-ink outline-none focus-visible:border-mark ${
              submittedAt ? 'bg-paper text-ink-soft' : 'bg-card'
            }`}
          />
          <div className="mt-2 flex items-center justify-between text-xs text-ink-faint">
            <span>{t('write.words', { n: words })}</span>
            <span>
              {status === 'saving' && t('write.saving')}
              {status === 'submitting' && t('write.submitting')}
              {status === 'saved' && !submittedAt && t('write.draftSaved')}
              {status === 'error' && <span className="text-mark">{t('write.error')}</span>}
            </span>
          </div>

          {!submittedAt && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                onClick={() => save(false)}
                disabled={status === 'saving' || status === 'submitting' || !content.trim()}
                data-testid="write-draft"
                className="min-h-[44px] rounded-md border border-line px-5 py-2 text-sm font-medium text-ink-soft transition-colors hover:border-ink hover:text-ink disabled:opacity-40"
              >
                {t('write.saveDraft')}
              </button>
              <button
                onClick={() => (armed ? save(true) : setArmed(true))}
                disabled={status === 'saving' || status === 'submitting' || !content.trim()}
                data-testid="write-submit"
                className={`min-h-[44px] rounded-md px-5 py-2 text-sm font-medium transition-opacity hover:opacity-90 disabled:opacity-40 ${
                  armed ? 'bg-mark text-white' : 'bg-ink text-white'
                }`}
              >
                {armed ? t('write.confirm') : t('write.submit')}
              </button>
              {armed && (
                <button
                  onClick={() => setArmed(false)}
                  className="min-h-[44px] rounded-md px-3 py-2 text-sm text-ink-faint hover:text-ink"
                >
                  {t('write.cancel')}
                </button>
              )}
            </div>
          )}

          {showCheck && (
            <div className="mt-6 rounded-lg border border-line bg-paper px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
                {t('write.checkHeading')}
              </p>
              <ul className="mt-2 space-y-1.5">
                {task.selfCheck.map((c, i) => (
                  <li key={i} className="flex gap-2 text-sm text-ink-soft">
                    <span className="text-ink-faint">&middot;</span>
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

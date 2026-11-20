'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import quizzesEn from '../../../../data/quizzes.json';
import quizzesJa from '../../../../data/quizzes.ja.json';
import { useLang } from '../../../../lib/LanguageProvider';
import { getClass, classTitle } from '../../../../data/classes';
import { useProgress } from '../../../../lib/ProgressProvider';
import QuizView from '../../../../components/QuizView';

const ACCENT_TEXT = {
  1: 'text-class-1',
  2: 'text-class-2',
  3: 'text-class-3',
  4: 'text-class-4',
  5: 'text-class-5',
};
const ACCENT_BG = {
  1: 'bg-class-1',
  2: 'bg-class-2',
  3: 'bg-class-3',
  4: 'bg-class-4',
  5: 'bg-class-5',
};

export default function ClassQuizPage({ params }) {
  const classId = Number(params.id);
  const cls = getClass(classId);
  const { t, lang } = useLang();
  const quizzes = lang === 'ja' ? quizzesJa : quizzesEn;
  const questions = quizzes[String(classId)] || quizzesEn[String(classId)] || [];
  const { recordQuiz, auth, authReady } = useProgress();
  const [attempt, setAttempt] = useState(null); // null while loading
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!authReady || !auth.loggedIn || !cls) return undefined;
    let cancelled = false;
    setAttempt(null);
    fetch(`/api/quiz?classId=${classId}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('load'))))
      .then((data) => {
        if (cancelled) return;
        setAttempt(data);
        // Keep the home page score in step with the graded attempt.
        if (data.completed) recordQuiz(classId, data.score, data.total);
      })
      .catch(() => !cancelled && setLoadError(true));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, auth.loggedIn, classId]);

  if (!cls) {
    return (
      <div className="mx-auto max-w-xl px-5 py-20 text-center">
        <p className="text-ink-soft">{t('common.noClass')}</p>
        <Link href="/" className="mt-4 inline-block text-mark underline">
          {t('common.backCourse')}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pb-24 pt-6 sm:px-6 sm:pt-8">
      <div className="mb-6 flex items-center justify-between text-sm">
        <Link href={`/class/${classId}`} className="-my-2 inline-block py-2 pr-2 text-ink-faint hover:text-ink">
          {t('common.backSlides')}
        </Link>
        <span className={`font-medium ${ACCENT_TEXT[classId]}`}>
          {t('quiz.header', { n: classId })}
        </span>
      </div>

      <h1 className="font-serif text-2xl font-semibold text-ink sm:text-3xl">{classTitle(cls, lang)}</h1>
      <p className="mt-1 text-sm text-ink-soft">
        {t('quiz.sub', { n: questions.length })}
      </p>

      {questions.length === 0 ? (
        <p className="mt-8 text-ink-soft">{t('quiz.none')}</p>
      ) : authReady && !auth.loggedIn ? (
        <div className="mt-8 rounded-lg border border-line bg-card px-5 py-6 text-center" data-testid="quiz-login">
          <p className="text-sm text-ink-soft">{t('quiz.loginNeeded')}</p>
          <Link
            href={`/login?next=${encodeURIComponent(`/class/${classId}/quiz`)}`}
            className="mt-3 inline-flex min-h-[44px] items-center rounded-md bg-ink px-4 text-sm font-medium text-white hover:opacity-90"
          >
            {t('header.login')}
          </Link>
        </div>
      ) : loadError ? (
        <p className="mt-8 text-sm text-mark">{t('quiz.saveError')}</p>
      ) : !attempt ? (
        <p className="mt-8 text-sm text-ink-faint">{t('quiz.loading')}</p>
      ) : (
        <div className="mt-6">
          <QuizView
            classId={classId}
            questions={questions}
            accentBg={ACCENT_BG[classId]}
            initial={attempt}
            onComplete={(score, total) => recordQuiz(classId, score, total)}
          />
        </div>
      )}
    </div>
  );
}

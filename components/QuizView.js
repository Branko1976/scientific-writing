'use client';

import { useState } from 'react';
import { useLang } from '../lib/LanguageProvider';

const LETTERS = ['A', 'B', 'C', 'D'];

// One graded attempt per student. Every answer is sent to the server the
// moment it is chosen and cannot be changed; reloading the page resumes the
// attempt where it stopped. There is no retake button (the tutor can reopen
// a quiz from the dashboard if needed).
export default function QuizView({ classId, questions, accentBg, initial, onComplete }) {
  const { t } = useLang();
  const [answers, setAnswers] = useState(initial.answers || []);
  const [completed, setCompleted] = useState(!!initial.completed);
  const [score, setScore] = useState(initial.score || 0);
  // Index of the question on screen. After answering it stays on that
  // question (showing feedback) until the student presses Next.
  const [qi, setQi] = useState(Math.min((initial.answers || []).length, questions.length - 1));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [showResults, setShowResults] = useState(!!initial.completed);

  const q = questions[qi];
  const answered = answers[qi] !== undefined && answers[qi] !== null;

  async function choose(i) {
    if (answered || sending || completed) return;
    setSending(true);
    setError('');
    try {
      const res = await fetch('/api/quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classId, qIndex: qi, choice: i }),
      });
      const data = await res.json();
      if (!res.ok && res.status !== 409) throw new Error(data.error || 'save');
      // On 409 the server returns the stored attempt; show that instead.
      setAnswers(data.answers || []);
      setScore(data.score || 0);
      if (data.completed) {
        setCompleted(true);
        onComplete?.(data.score, data.total);
      }
    } catch {
      setError(t('quiz.saveError'));
    } finally {
      setSending(false);
    }
  }

  function advance() {
    if (qi + 1 < questions.length) setQi(qi + 1);
    else setShowResults(true);
  }

  if (showResults && completed) {
    return (
      <div className="rounded-2xl border border-line bg-card px-6 py-10 sm:px-10" data-testid="quiz-results">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">{t('quiz.complete')}</p>
          <p className="mt-3 font-serif text-4xl font-semibold text-ink" data-testid="quiz-score">
            {score} / {questions.length}
          </p>
          <p className="mt-2 text-sm text-ink-soft">
            {score === questions.length
              ? t('quiz.perfect')
              : score / questions.length >= 0.6
              ? t('quiz.solid')
              : t('quiz.again')}
          </p>
          <p className="mt-3 text-xs text-ink-faint">{t('quiz.done')}</p>
        </div>

        <p className="mt-8 text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">{t('quiz.reviewHeading')}</p>
        <ol className="mt-3 space-y-4">
          {questions.map((qq, i) => {
            const mine = answers[i];
            const correct = mine === qq.correctIndex;
            return (
              <li key={qq.id ?? i} className="rounded-lg border border-line bg-paper px-4 py-3 text-sm">
                <div className="flex items-start gap-2">
                  <span className={`mt-0.5 font-semibold ${correct ? 'text-emerald-600' : 'text-mark'}`}>
                    {correct ? '✓' : '✕'}
                  </span>
                  <span className="font-medium text-ink">{qq.question}</span>
                </div>
                <div className="mt-2 space-y-1 pl-5 text-ink-soft">
                  {mine !== undefined && mine !== null && (
                    <p>
                      <span className="text-ink-faint">{t('quiz.yourAnswer')}: </span>
                      {LETTERS[mine]}. {qq.options[mine]}
                    </p>
                  )}
                  {!correct && (
                    <p>
                      <span className="text-ink-faint">{t('quiz.correctAnswer')}: </span>
                      {LETTERS[qq.correctIndex]}. {qq.options[qq.correctIndex]}
                    </p>
                  )}
                  <p className="text-xs leading-relaxed">{qq.explanation}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    );
  }

  return (
    <div>
      {answers.length === 0 && (
        <p
          className="mb-4 rounded-lg border border-mark/30 bg-mark/[0.05] px-4 py-3 text-sm text-ink"
          data-testid="quiz-one-attempt"
        >
          {t('quiz.oneAttempt')}
        </p>
      )}
      <div className="mb-3 flex items-center justify-between text-xs text-ink-faint">
        <span>{t('quiz.questionOf', { a: qi + 1, b: questions.length })}</span>
        <span>{t('quiz.scoreSoFar', { n: score })}</span>
      </div>
      <div className="h-1 w-full overflow-hidden rounded-full bg-line">
        <div
          className={`h-full rounded-full ${accentBg} transition-[width] duration-300 ease-out`}
          style={{ width: `${(answers.length / questions.length) * 100}%` }}
        />
      </div>

      <div className="mt-6 rounded-2xl border border-line bg-card px-6 py-8 sm:px-10 sm:py-10">
        <h3 className="font-serif text-xl font-semibold leading-snug text-ink sm:text-2xl">{q.question}</h3>

        <div className="mt-6 space-y-2.5">
          {q.options.map((opt, i) => {
            const isSelected = answers[qi] === i;
            const isCorrectOpt = i === q.correctIndex;
            let style = 'border-line text-ink-soft hover:border-ink-faint';
            if (answered && isCorrectOpt) style = 'border-emerald-500/50 bg-emerald-50 text-ink';
            else if (answered && isSelected && !isCorrectOpt) style = 'border-mark/50 bg-mark/[0.05] text-ink';
            return (
              <button
                key={i}
                onClick={() => choose(i)}
                disabled={answered || sending}
                data-testid="quiz-option"
                className={`flex min-h-[44px] w-full items-start gap-3 rounded-lg border px-4 py-3 text-left text-[15px] leading-relaxed transition-colors ${style} ${
                  answered || sending ? 'cursor-default' : 'cursor-pointer'
                }`}
              >
                <span className="mt-0.5 shrink-0 rounded-full bg-paper px-2 py-0.5 text-xs font-semibold text-ink-faint">
                  {LETTERS[i]}
                </span>
                <span>{opt}</span>
              </button>
            );
          })}
        </div>

        {error && <p className="mt-4 text-sm text-mark">{error}</p>}

        {answered && (
          <div className="mt-5 rounded-lg border border-line bg-paper px-4 py-3 text-sm leading-relaxed text-ink-soft">
            <span className="font-medium text-ink">
              {answers[qi] === q.correctIndex ? t('quiz.correct') : t('quiz.notQuite')}
            </span>
            {q.explanation}
          </div>
        )}

        {answered && (
          <button
            onClick={advance}
            data-testid="quiz-next"
            className="mt-6 min-h-[44px] rounded-md bg-ink px-5 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
          >
            {qi + 1 < questions.length ? t('quiz.nextQ') : t('quiz.results')}
          </button>
        )}
      </div>
    </div>
  );
}

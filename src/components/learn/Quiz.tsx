'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { fmt, plural } from '@/i18n/format';
import { useLocale } from '@/i18n/LocaleContext';
import type { Messages } from '@/i18n/messages';
import type { CitationView } from '@/lib/content/learning';

/** The quiz's own strings: `learn.quiz` in the page's language. Questions, choices and explanations are content and arrive localized in `questions`. */
export type QuizTerms = Messages['learn']['quiz'];

export interface QuizQuestionView {
  id: string;
  question: string;
  choices: { text: string; correct: boolean; explanation: string }[];
  sources: CitationView[];
}

function Citation({ c }: { c: CitationView }) {
  return c.href ? (
    <a href={c.href} rel="noopener noreferrer" target="_blank">
      {c.text}
    </a>
  ) : (
    <>{c.text}</>
  );
}

function Question({ q, n, onChecked, t, lang }: { q: QuizQuestionView; n: number; onChecked: (id: string, correct: boolean) => void; t: QuizTerms; lang?: string }) {
  const [choice, setChoice] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [hint, setHint] = useState(false);
  const name = useId();
  const result = useRef<HTMLParagraphElement>(null);
  const correctIdx = q.choices.findIndex((c) => c.correct);

  // "Check answer" disappears once used; focus moves to the verdict so keyboard and screen-reader users keep their place.
  useEffect(() => {
    if (checked) result.current?.focus();
  }, [checked]);

  const check = () => {
    if (choice === null) {
      setHint(true);
      return;
    }
    setHint(false);
    setChecked(true);
    onChecked(q.id, choice === correctIdx);
  };

  return (
    <li>
      <fieldset className="quiz__q">
        <legend>
          {n}. <span lang={lang}>{q.question}</span>
        </legend>
        <ul className="quiz__choices">
          {q.choices.map((c, i) => {
            const state = checked ? (i === correctIdx ? 'correct' : i === choice ? 'wrong' : undefined) : undefined;
            return (
              <li key={i}>
                <label className="quiz__choice" data-state={state}>
                  <input type="radio" name={name} value={i} checked={choice === i} disabled={checked} onChange={() => setChoice(i)} />
                  <span lang={lang}>{c.text}</span>
                  {state === 'correct' ? <span className="quiz__mark">{i === choice ? t.yourAnswerCorrect : t.correctAnswer}</span> : null}
                  {state === 'wrong' ? <span className="quiz__mark">{t.yourAnswerWrong}</span> : null}
                </label>
              </li>
            );
          })}
        </ul>
        <div className="quiz__feedback" role="status" aria-live="polite">
          {hint && !checked ? <p>{t.chooseFirst}</p> : null}
        </div>
        {checked && choice !== null ? (
          <div className="quiz__feedback">
            <p className="quiz__result" ref={result} tabIndex={-1}>
              <strong>{choice === correctIdx ? t.correct : t.notQuite}</strong> <span lang={lang}>{q.choices[correctIdx].explanation}</span>
            </p>
            {choice !== correctIdx ? (
              <p>
                <strong>{t.aboutYourAnswer}</strong> <span lang={lang}>{q.choices[choice].explanation}</span>
              </p>
            ) : null}
            <p className="muted" style={{ marginBottom: 0 }}>
              {t.howWeKnow}
            </p>
            <ul className="quiz__sources">
              {q.sources.map((s, i) => (
                <li key={i}>
                  <Citation c={s} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {!checked ? (
          <button type="button" className="btn" style={{ marginTop: 10 }} onClick={check}>
            {t.check}
          </button>
        ) : null}
      </fieldset>
    </li>
  );
}

/**
 * Multiple-choice quiz with client-side scoring. Nothing is sent anywhere or stored.
 * `lang` is the language of the questions' text when it differs from the page's (an untranslated path).
 */
export default function Quiz({ questions, t, lang }: { questions: QuizQuestionView[]; t: QuizTerms; lang?: string }) {
  const locale = useLocale();
  const [results, setResults] = useState<Record<string, boolean>>({});
  const [round, setRound] = useState(0);
  const answered = Object.keys(results).length;
  const right = Object.values(results).filter(Boolean).length;
  const done = answered === questions.length;
  const root = useRef<HTMLDivElement>(null);

  // The restart button disappears with the answers; focus goes to the first choice of the fresh quiz.
  useEffect(() => {
    if (round > 0) root.current?.querySelector<HTMLInputElement>('input[type="radio"]')?.focus();
  }, [round]);

  return (
    <div className="quiz" ref={root}>
      {/* A new key remounts every question, clearing its answer, when the quiz is restarted. */}
      <ol className="quiz__list" key={round}>
        {questions.map((q, i) => (
          <Question key={q.id} q={q} n={i + 1} onChecked={(id, ok) => setResults((r) => (id in r ? r : { ...r, [id]: ok }))} t={t} lang={lang} />
        ))}
      </ol>
      <div className="quiz__actions">
        <p className="quiz__score" role="status" aria-live="polite">
          {answered === 0
            ? plural(locale, questions.length, t.intro)
            : done
              ? fmt(t.result, { right, total: questions.length })
              : plural(locale, answered, t.partial, { right, remaining: questions.length - answered })}
        </p>
        {answered > 0 ? (
          <button
            type="button"
            className="btn"
            onClick={() => {
              setResults({});
              setRound((n) => n + 1);
            }}
          >
            {t.restart}
          </button>
        ) : null}
      </div>
    </div>
  );
}

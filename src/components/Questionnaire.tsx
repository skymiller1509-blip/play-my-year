// Play My Year — questionnaire: 8 steps from QUESTION_STEPS, one question
// per screen, typewriter effect with a blinking block cursor. Reduced
// motion shows the full question at once. Every answer is required
// before Next. Last step turns NEXT into "GENERATE MY YEAR".

import { useEffect, useMemo, useRef, useState } from "react";
import type { Ref } from "react";
import { QUESTION_STEPS, type YearAnswers } from "../lib/year";

const MAX_LEN: Record<keyof YearAnswers, number> = {
  name: 40,
  wins: 500,
  hardMoments: 500,
  almostBroke: 300,
  bestMonth: 120,
  worstMonth: 120,
  learned: 300,
  keptGoing: 300,
  oneWord: 20,
};

const EMPTY: YearAnswers = {
  name: "",
  wins: "",
  hardMoments: "",
  almostBroke: "",
  bestMonth: "",
  worstMonth: "",
  learned: "",
  keptGoing: "",
  oneWord: "",
};

interface QuestionnaireProps {
  onDone: (answers: YearAnswers) => void;
  onCancel: () => void;
  /** Prefill when returning from the generating screen after an error. */
  initial?: YearAnswers;
}

export default function Questionnaire({
  onDone,
  onCancel,
  initial,
}: QuestionnaireProps) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<YearAnswers>(initial ?? EMPTY);
  const [shown, setShown] = useState("");
  const [typing, setTyping] = useState(true);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  const reducedMotion = useMemo(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );

  const current = QUESTION_STEPS[step];
  const isLast = step === QUESTION_STEPS.length - 1;
  const value = answers[current.key].trim();
  const canNext = value.length > 0;

  // Typewriter: reveal the question one character at a time.
  useEffect(() => {
    const full = QUESTION_STEPS[step].question;
    if (reducedMotion) {
      setShown(full);
      setTyping(false);
      return;
    }
    setShown("");
    setTyping(true);
    let i = 0;
    const id = window.setInterval(() => {
      i += 1;
      setShown(full.slice(0, i));
      if (i >= full.length) {
        window.clearInterval(id);
        setTyping(false);
      }
    }, 28);
    return () => window.clearInterval(id);
  }, [step, reducedMotion]);

  // Focus the answer box on each step so the player can type straight away.
  useEffect(() => {
    inputRef.current?.focus();
  }, [step]);

  function setValue(text: string) {
    setAnswers((a) => ({ ...a, [current.key]: text }));
  }

  function next() {
    if (!canNext) return;
    if (isLast) {
      onDone(answers);
    } else {
      setStep((s) => s + 1);
    }
  }

  function back() {
    if (step === 0) {
      onCancel();
    } else {
      setStep((s) => s - 1);
    }
  }

  const isShortInput = current.key === "name" || current.key === "oneWord";

  return (
    <div>
      <p className="steps">
        STEP {step + 1} OF {QUESTION_STEPS.length}
      </p>
      <div className="progress">
        <div
          style={{
            width: `${((step + 1) / QUESTION_STEPS.length) * 100}%`,
          }}
        />
      </div>

      <p
        className={typing ? "question cursor" : "question"}
        onClick={() => {
          setShown(current.question);
          setTyping(false);
        }}
        title="Tap to show the whole question"
      >
        {shown}
      </p>

      {isShortInput ? (
        <input
          ref={inputRef as Ref<HTMLInputElement>}
          type="text"
          value={answers[current.key]}
          maxLength={MAX_LEN[current.key]}
          placeholder={current.placeholder}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") next();
          }}
          aria-label={current.question}
        />
      ) : (
        <textarea
          ref={inputRef as Ref<HTMLTextAreaElement>}
          value={answers[current.key]}
          maxLength={MAX_LEN[current.key]}
          placeholder={current.placeholder}
          onChange={(e) => setValue(e.target.value)}
          aria-label={current.question}
        />
      )}
      <p className="hint">{current.hint}</p>

      <div>
        <button className="btn btn-ghost" type="button" onClick={back}>
          {step === 0 ? "← MENU" : "← BACK"}
        </button>
        <button
          className="btn btn-pink"
          type="button"
          onClick={next}
          disabled={!canNext}
        >
          {isLast ? "GENERATE MY YEAR" : "NEXT →"}
        </button>
      </div>
      {!canNext && <p className="hint">Type something to continue.</p>}
    </div>
  );
}

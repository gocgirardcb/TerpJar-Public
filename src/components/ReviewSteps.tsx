import { t } from "../i18n";

export interface ReviewStepDef<K extends string = string> {
  key: K;
  label: string;
  /** The one thing this step asks. */
  question: string;
}

export type SeshStep = "score" | "palate" | "effects" | "note";
export type BatchStep = "score" | "palate" | "effects" | "trichomes" | "scorecard" | "note";
export type StrainStep = "score" | "palate" | "effects" | "note";

// Every kind of review asks in the same order: smell & taste, effects, score, note.
// The score comes once the rest is fresh in mind; a batch scores its details first.
export const SESH_STEPS: ReviewStepDef<SeshStep>[] = [
  { key: "palate", label: t("Smell & taste"), question: t("What did it smell and taste like?") },
  { key: "effects", label: t("Effects"), question: t("How did it feel?") },
  { key: "score", label: t("Score"), question: t("How was it?") },
  { key: "note", label: t("Note"), question: t("Anything to remember?") },
];

export const BATCH_STEPS: ReviewStepDef<BatchStep>[] = [
  { key: "palate", label: t("Smell & taste"), question: t("What does it smell and taste like?") },
  { key: "effects", label: t("Effects"), question: t("How does it hit, and how's the jar?") },
  { key: "trichomes", label: t("Trichomes"), question: t("What do the trichomes look like? (optional)") },
  { key: "scorecard", label: t("Scorecard"), question: t("Score the details? (optional)") },
  { key: "score", label: t("Score"), question: t("How is this jar right now?") },
  { key: "note", label: t("Note"), question: t("Tasting and cure notes") },
];

/** Trichomes are only asked about where there are some to look at: flower. */
export function batchStepsFor(showTrichomes: boolean): ReviewStepDef<BatchStep>[] {
  return showTrichomes ? BATCH_STEPS : BATCH_STEPS.filter((s) => s.key !== "trichomes");
}

export const STRAIN_STEPS: ReviewStepDef<StrainStep>[] = [
  { key: "palate", label: t("Smell & taste"), question: t("What's its signature smell and taste?") },
  { key: "effects", label: t("Effects"), question: t("How does it usually feel?") },
  { key: "score", label: t("Score"), question: t("What's your verdict on the strain?") },
  { key: "note", label: t("Note"), question: t("What do you think of it overall?") },
];

/** Where you are in a review, and the question for this step. Any step can be opened directly. */
export function StepBar({
  steps,
  index,
  onGo,
}: {
  steps: readonly ReviewStepDef[];
  index: number;
  onGo: (index: number) => void;
}) {
  return (
    <div className="rv-steps">
      <ol className="rv-stepbar" aria-label={t("Review steps")}>
        {steps.map((s, i) => (
          <li key={s.key}>
            <button
              type="button"
              className={`rv-stepbtn ${i === index ? "cur" : i < index ? "done" : ""}`}
              aria-current={i === index ? "step" : undefined}
              onClick={() => onGo(i)}
            >
              <span className="num">{i + 1}</span> <span className="rv-stepbtn-label">{s.label}</span>
            </button>
          </li>
        ))}
      </ol>
      <p className="rv-step-q">{steps[index]?.question}</p>
    </div>
  );
}

/** Back / Next for a dialog footer. Saving stays possible on every step. */
export function StepNav({ count, index, onGo }: { count: number; index: number; onGo: (index: number) => void }) {
  return (
    <div className="rv-stepnav">
      <button type="button" className="btn" disabled={index === 0} onClick={() => onGo(index - 1)}>
        {t("Back")}
      </button>
      {index < count - 1 && (
        <button type="button" className="btn btn-primary" onClick={() => onGo(index + 1)}>
          {t("Next")}
        </button>
      )}
    </div>
  );
}

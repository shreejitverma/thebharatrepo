import type { Grade } from '@/lib/content/labels';

/** The label strings a grade badge and a lens tag need: the `labels` namespace of the message catalogue. */
export interface GradeTerms {
  grade: Record<Grade, string>;
  /** "Grade {grade}: {label}". */
  gradeTitle: string;
  lens: { scholarship: string; tradition: string };
}

/**
 * Evidence grade badge. Shape and letter carry meaning as well as colour.
 * `t` is the page language's labels; the interactive Kaalchakra, not yet translated, passes the English ones.
 */
export default function GradeBadge({ grade, showLabel = true, t }: { grade: Grade; showLabel?: boolean; t: GradeTerms }) {
  const title = t.gradeTitle.replace('{grade}', grade).replace('{label}', t.grade[grade]);
  return (
    <span className={`grade grade--${grade}`} title={title}>
      <span className="grade__letter" aria-hidden="true">
        {grade}
      </span>
      {showLabel ? <span className="grade__label">{t.grade[grade]}</span> : <span className="visually-hidden">{title}</span>}
    </span>
  );
}

export function LensTag({ lens, t }: { lens: 'scholarship' | 'tradition'; t: GradeTerms }) {
  return <span className={`lens-tag lens-tag--${lens}`}>{t.lens[lens]}</span>;
}

import Link from 'next/link';
import type { PersonRef } from '@/lib/epics/view';
import Qualifier from './Qualifier';

/**
 * A person's name, linked to their page, or to their place on a lineage's page; a name with neither is plain text.
 * `qualified` shows the person's qualifier after the name, and the link is then named "Lava, son of Rama and Sita" by its own text, the comma hidden, so that its
 * name is what it shows (WCAG 2.5.3); `described` leaves it to the link's title, where the drawing beside a list already shows it.
 */
export default function PersonLink({ person, className, qualified, described }: { person: PersonRef; className?: string; qualified?: boolean; described?: boolean }) {
  const content = qualified ? (
    <>
      <span>
        {person.name}
        {person.qualifier ? <span className="visually-hidden">, </span> : null}
      </span>
      <Qualifier text={person.qualifier} />
    </>
  ) : (
    person.name
  );
  return person.href ? (
    <Link href={person.href} prefetch={false} lang={person.lang} className={className} title={described ? person.qualifier : undefined}>
      {content}
    </Link>
  ) : (
    <span lang={person.lang} className={className}>
      {content}
    </span>
  );
}

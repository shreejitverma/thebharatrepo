import Link from 'next/link';
import type { PersonRef } from '@/lib/epics/view';

/** A person's name, linked to their page, or to their place on a lineage's page; a name with neither is plain text. */
export default function PersonLink({ person, className }: { person: PersonRef; className?: string }) {
  return person.href ? (
    <Link href={person.href} prefetch={false} lang={person.lang} className={className}>
      {person.name}
    </Link>
  ) : (
    <span lang={person.lang} className={className}>
      {person.name}
    </span>
  );
}

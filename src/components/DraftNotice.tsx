import Link from 'next/link';

/**
 * States the editorial status of all content; shown on every page and in the Kaalchakra panel.
 * Takes its strings as props (the `shared.draftNotice` messages), so client components can render it without the catalogue.
 */
export default function DraftNotice({ className, t, href }: { className: string; t: { text: string; link: string }; href: string }) {
  return (
    <p className={className}>
      {t.text} <Link href={href} prefetch={false}>{t.link}</Link>
    </p>
  );
}

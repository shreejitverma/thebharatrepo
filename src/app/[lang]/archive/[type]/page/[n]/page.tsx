import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import TypeListing, { listedTypes, listingMetadata, listingPageCount, resolveListing } from '@/components/TypeListing';
import { metadataI18n, pageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string; type: string; n: string }>;

export const dynamicParams = false;

/** Pages 2 and up of each record type's A to Z listing; page 1 is the type's own address (../../page.tsx). */
export function generateStaticParams() {
  return listedTypes().flatMap((type) => Array.from({ length: listingPageCount(type) - 1 }, (_, i) => ({ type, n: String(i + 2) })));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { type, n } = await params;
  const { locale } = await metadataI18n(params);
  const at = resolveListing(type, n);
  return at ? listingMetadata(locale, at.type, at.page) : {};
}

export default async function TypeListingNextPage({ params }: { params: Params }) {
  const { type, n } = await params;
  const i18n = await pageI18n(params);
  const at = resolveListing(type, n);
  if (!at) notFound();
  return <TypeListing type={at.type} page={at.page} i18n={i18n} />;
}

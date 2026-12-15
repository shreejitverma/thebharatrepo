import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import TypeListing, { listedTypes, listingMetadata, resolveListing } from '@/components/TypeListing';
import { metadataI18n, pageI18n } from '@/i18n/server';

type Params = Promise<{ lang: string; type: string }>;

export const dynamicParams = false;

/** The first page of each record type's A to Z listing (src/components/TypeListing.tsx); the [lang] layout multiplies these by every language. */
export function generateStaticParams() {
  return listedTypes().map((type) => ({ type }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { type } = await params;
  const { locale } = await metadataI18n(params);
  const at = resolveListing(type);
  return at ? listingMetadata(locale, at.type, at.page) : {};
}

export default async function TypeListingPage({ params }: { params: Params }) {
  const { type } = await params;
  const i18n = await pageI18n(params);
  const at = resolveListing(type);
  if (!at) notFound();
  return <TypeListing type={at.type} page={at.page} i18n={i18n} />;
}

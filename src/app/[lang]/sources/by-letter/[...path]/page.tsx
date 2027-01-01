import { sourceListRoute } from '@/components/SourceListing';

/** The bibliography by the letter a work files under, every page of it (src/lib/content/source-listing.ts). */
const route = sourceListRoute('by-letter');

export const dynamicParams = false;
export const generateStaticParams = route.generateStaticParams;
export const generateMetadata = route.generateMetadata;
export default route.Page;

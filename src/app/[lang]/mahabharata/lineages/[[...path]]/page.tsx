import { lineagesRoute } from '@/components/epics/routes';
import { MAHABHARATA } from '@/lib/epics/hubs';

/** The Mahabharata's recited lineages: the index, each recitation, and each house's recitations compared. */
const route = lineagesRoute(MAHABHARATA);

export const dynamicParams = false;
export const generateStaticParams = route.generateStaticParams;
export const generateMetadata = route.generateMetadata;
export default route.Page;

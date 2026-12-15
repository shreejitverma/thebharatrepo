import { lineagesRoute } from '@/components/epics/routes';
import { RAMAYANA } from '@/lib/epics/hubs';

/** The Ramayana's recited lineages: the index, each recitation, and each house's recitations compared. */
const route = lineagesRoute(RAMAYANA);

export const dynamicParams = false;
export const generateStaticParams = route.generateStaticParams;
export const generateMetadata = route.generateMetadata;
export default route.Page;

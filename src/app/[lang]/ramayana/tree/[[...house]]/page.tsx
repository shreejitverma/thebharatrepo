import { treeRoute } from '@/components/epics/routes';
import { RAMAYANA } from '@/lib/epics/hubs';

/** The Ramayana's family trees: every house together at /ramayana/tree, and each named house below it. */
const route = treeRoute(RAMAYANA);

export const dynamicParams = false;
export const generateStaticParams = route.generateStaticParams;
export const generateMetadata = route.generateMetadata;
export default route.Page;

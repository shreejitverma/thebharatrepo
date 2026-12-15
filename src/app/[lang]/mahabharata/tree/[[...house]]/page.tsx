import { treeRoute } from '@/components/epics/routes';
import { MAHABHARATA } from '@/lib/epics/hubs';

/** The Mahabharata's family trees: every house together at /mahabharata/tree, and each named house below it. */
const route = treeRoute(MAHABHARATA);

export const dynamicParams = false;
export const generateStaticParams = route.generateStaticParams;
export const generateMetadata = route.generateMetadata;
export default route.Page;

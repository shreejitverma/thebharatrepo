import { warRoute } from '@/components/epics/routes';
import { MAHABHARATA } from '@/lib/epics/hubs';

/** The war of the Mahabharata, day by day: its days, commanders, formations and dead, read from the events (war.ts). */
const route = warRoute(MAHABHARATA);

export const generateMetadata = route.generateMetadata;
export default route.Page;

import { hubRoute } from '@/components/epics/routes';
import { MAHABHARATA } from '@/lib/epics/hubs';

/** The Mahabharata hub (docs/mahabharata/design.md); the page is shared by every epic hub (routes.tsx). */
const route = hubRoute(MAHABHARATA);

export const generateMetadata = route.generateMetadata;
export default route.Page;

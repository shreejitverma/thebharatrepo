import { hubRoute } from '@/components/epics/routes';
import { RAMAYANA } from '@/lib/epics/hubs';

/** The Ramayana hub (docs/ramayana/design.md, "Surfaces"); the page is shared by every epic hub (routes.tsx). */
const route = hubRoute(RAMAYANA);

export const generateMetadata = route.generateMetadata;
export default route.Page;

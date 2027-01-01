import { drawingRoute } from '@/components/epics/routes';
import { RAMAYANA } from '@/lib/epics/hubs';

/** The drawings of the Ramayana's family trees, each a static SVG file its tree page reads in. */
const route = drawingRoute(RAMAYANA);

export const dynamic = 'force-static';
export const dynamicParams = false;
export const generateStaticParams = route.generateStaticParams;
export const GET = route.GET;

import { drawingRoute } from '@/components/epics/routes';
import { MAHABHARATA } from '@/lib/epics/hubs';

/** The drawings of the Mahabharata's family trees, each a static SVG file its tree page reads in. */
const route = drawingRoute(MAHABHARATA);

export const dynamic = 'force-static';
export const dynamicParams = false;
export const generateStaticParams = route.generateStaticParams;
export const GET = route.GET;

'use client';

import { useEffect } from 'react';
import type { ModelContext } from '@/lib/agents/webmcp';

/**
 * Registers the site's WebMCP tools (src/lib/agents/webmcp.ts) right after hydration, in a browser that exposes the
 * API: `document.modelContext` (the specification) or `navigator.modelContext` (older Chrome builds). Everywhere else
 * it does nothing and the tools' module is never fetched, so the page's script budget is unchanged. Rendered once, in
 * the root shell, so the tools live as long as the document; leaving the document unregisters them.
 */
export default function WebMcp() {
  useEffect(() => {
    const context = ((document as { modelContext?: unknown }).modelContext ?? (navigator as { modelContext?: unknown }).modelContext) as Partial<ModelContext> | undefined;
    if (!context || typeof context.registerTool !== 'function') return;
    const controller = new AbortController();
    import('@/lib/agents/webmcp')
      .then(({ registerWebMcpTools, browserPage }) => registerWebMcpTools(context as ModelContext, browserPage(), controller.signal))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return null;
}

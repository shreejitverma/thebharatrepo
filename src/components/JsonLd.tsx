import { jsonLdHtml, type JsonLd as Data } from '@/lib/agents/jsonld';

/** A schema.org JSON-LD block (src/lib/agents/jsonld.ts), escaped so no content text can close the script element. */
export default function JsonLd({ data }: { data: Data }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdHtml(data) }} />;
}

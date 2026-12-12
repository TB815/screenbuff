import { jsonLdText, type JsonLd as JsonLdData } from "../../lib/seo";

/**
 * Structured data for search engines. This is the only place that writes raw HTML: the text is
 * JSON with "<" escaped (see jsonLdText), so what people typed can't close the script tag.
 */
export function JsonLd({ data }: { data: JsonLdData }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(data) }} />;
}

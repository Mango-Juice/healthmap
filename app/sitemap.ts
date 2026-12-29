import type { MetadataRoute } from "next"

import { getIndexableSiteUrl } from "../lib/site-url"

// biome-ignore lint/style/noDefaultExport: Next.js metadata convention requires a default export.
export default function sitemap(): MetadataRoute.Sitemap {
  const url = getIndexableSiteUrl()
  return url === null ? [] : [{ url }]
}

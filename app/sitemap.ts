import type { MetadataRoute } from "next"

import { getIndexableSiteUrl } from "../lib/site-url"

export default function sitemap(): MetadataRoute.Sitemap {
  const url = getIndexableSiteUrl()
  return url === null ? [] : [{ url }]
}

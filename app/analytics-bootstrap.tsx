"use client"

import { useEffect } from "react"
import { initializeProductAnalytics } from "../lib/analytics/browser"

type Properties = { readonly endpoint: { readonly key: string; readonly url: string } | null }

export function AnalyticsBootstrap({ endpoint }: Properties) {
  useEffect(() => initializeProductAnalytics(endpoint), [endpoint])
  return null
}

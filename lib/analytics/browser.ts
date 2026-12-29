"use client"

import PostHog from "posthog-js-lite"
import { z } from "zod"
import { type AnalyticsEvent, isAllowedAnalyticsEvent, pickAnalyticsProperties } from "./events"

const ANALYTICS_ANONYMOUS_ID_STORAGE_KEY = "healthmap.analytics.anonymous-id.v1"
const ANALYTICS_OPT_OUT_STORAGE_KEY = "healthmap.analytics.opt-out.v1"
const MAX_QUEUED_EVENTS = 32

type Endpoint = { readonly key: string; readonly url: string }

let client: PostHog | undefined
let endpoint: Endpoint | null = null
/** Holds for as long as the page is open, even when the browser cannot store the choice. */
let withdrawn = false
const queuedEvents: AnalyticsEvent[] = []

const readStorage = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

const writeStorage = (key: string, value: string): void => {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Blocked storage reads back as no consent, so nothing is sent.
  }
}

const readAnonymousId = (): string => {
  const stored = z.uuid().safeParse(readStorage(ANALYTICS_ANONYMOUS_ID_STORAGE_KEY))
  if (stored.success) return stored.data
  const created = crypto.randomUUID()
  writeStorage(ANALYTICS_ANONYMOUS_ID_STORAGE_KEY, created)
  return created
}

export const getProductAnalyticsConsent = (): "granted" | "denied" | null => {
  const stored = readStorage(ANALYTICS_OPT_OUT_STORAGE_KEY)
  return stored === "false" ? "granted" : stored === "true" ? "denied" : null
}

export const getProductAnalyticsOptOut = (): boolean =>
  withdrawn || getProductAnalyticsConsent() !== "granted"

const createClient = ({ key, url }: Endpoint): PostHog =>
  new PostHog(key, {
    autocapture: false,
    bootstrap: { distinctId: readAnonymousId() },
    defaultOptIn: false,
    disableGeoip: true,
    disableRemoteFeatureFlags: true,
    flushAt: 1,
    flushInterval: 0,
    host: url,
    persistence: "memory",
    personProfiles: "never",
    preloadFeatureFlags: false,
    before_send: (event) => {
      if (event === null) return null
      const properties = pickAnalyticsProperties(event.event, event.properties)
      return properties && { ...event, properties: { ...properties, $geoip_disable: true } }
    },
  })

const startAnalytics = (): void => {
  if (endpoint === null || getProductAnalyticsOptOut()) return
  client ??= createClient(endpoint)
  void client.optIn().catch(() => undefined)
  for (const event of queuedEvents.splice(0)) captureProductAnalytics(event)
}

export const initializeProductAnalytics = (configured: Endpoint | null): void => {
  endpoint = configured
  try {
    startAnalytics()
  } catch {
    // A browser that cannot start analytics still gets the map.
  }
}

export const captureProductAnalytics = (event: AnalyticsEvent): void => {
  if (getProductAnalyticsOptOut() || !isAllowedAnalyticsEvent(event)) return
  if (client === undefined) {
    if (queuedEvents.length < MAX_QUEUED_EVENTS) queuedEvents.push(event)
    return
  }
  try {
    client.capture(event.event, event.properties)
  } catch {
    // Analytics must never interrupt the product.
  }
}

export const setProductAnalyticsOptOut = (optedOut: boolean): void => {
  withdrawn = optedOut
  writeStorage(ANALYTICS_OPT_OUT_STORAGE_KEY, String(optedOut))
  if (optedOut) {
    queuedEvents.length = 0
    void client?.optOut().catch(() => undefined)
  } else {
    startAnalytics()
  }
}

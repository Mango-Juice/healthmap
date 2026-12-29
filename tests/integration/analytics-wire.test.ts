import { once } from "node:events"
import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { buffer } from "node:stream/consumers"
import { gunzipSync } from "node:zlib"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const OPT_OUT_KEY = "healthmap.analytics.opt-out.v1"
const MAP_VIEWED = { event: "map_viewed", properties: { source: "direct" } } as const
const SEARCH_USED = { event: "search_used", properties: { result_count_bucket: "1_5" } } as const

const received: string[] = []
const storage = new Map<string, string>()
let server: Server
let storageAcceptsWrites = true

const receivedEvents = () =>
  received.flatMap((body): { readonly event: string }[] => JSON.parse(body).batch)

/** Loads the module as a new page would, for a visitor who has already consented. */
const openConsentedPage = async () => {
  vi.resetModules()
  const analytics = await import("../../lib/analytics/browser")
  const { port } = server.address() as AddressInfo
  const connect = () =>
    analytics.initializeProductAnalytics({
      key: "integration-public-key",
      url: `http://127.0.0.1:${port}`,
    })
  return { ...analytics, connect }
}

beforeEach(async () => {
  received.length = 0
  storage.clear()
  storage.set(OPT_OUT_KEY, "false")
  storageAcceptsWrites = true
  server = createServer(async (request, response) => {
    const body = await buffer(request)
    received.push((body[0] === 0x1f ? gunzipSync(body) : body).toString("utf8"))
    response.setHeader("content-type", "application/json").end('{"status":1}')
  }).listen(0, "127.0.0.1")
  await once(server, "listening")
  vi.stubGlobal("window", {
    document: { referrer: "https://referrer.test/private" },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (!storageAcceptsWrites) throw new DOMException("full", "QuotaExceededError")
        storage.set(key, value)
      },
    },
    location: { host: "healthmap.test", href: "https://healthmap.test/?q=private", pathname: "/" },
    navigator: { userAgent: "SensitiveBrowser", vendor: "SensitiveVendor" },
    screen: { height: 800, width: 1280 },
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  server.close()
})

it("delivers one approved event over HTTP with only its bounded properties", async () => {
  const page = await openConsentedPage()
  page.connect()
  page.captureProductAnalytics(SEARCH_USED)

  await vi.waitFor(() => expect(received).toHaveLength(1))
  expect(receivedEvents()).toEqual([
    expect.objectContaining({
      distinct_id: storage.get("healthmap.analytics.anonymous-id.v1"),
      event: "search_used",
      properties: { $geoip_disable: true, result_count_bucket: "1_5" },
    }),
  ])
  expect(received.join()).not.toMatch(/private|Sensitive|healthmap\.test/u)
})

describe("a withdrawal that the browser cannot store", () => {
  /** The first event to arrive after consent returns proves that nothing was sent before it. */
  const expectNothingSentBefore = async (page: Awaited<ReturnType<typeof openConsentedPage>>) => {
    expect(storage.get(OPT_OUT_KEY)).toBe("false")
    page.setProductAnalyticsOptOut(false)
    page.captureProductAnalytics(SEARCH_USED)
    await vi.waitFor(() => expect(received).not.toHaveLength(0))
    expect(receivedEvents().map(({ event }) => event)).toEqual(["search_used"])
  }

  it("stops a connected page, even when analytics is set up again", async () => {
    const page = await openConsentedPage()
    page.connect()
    storageAcceptsWrites = false

    page.setProductAnalyticsOptOut(true)
    page.captureProductAnalytics(MAP_VIEWED)
    page.connect()
    page.captureProductAnalytics(MAP_VIEWED)

    await expectNothingSentBefore(page)
  })

  it("drops events held before the connection and those that follow", async () => {
    const page = await openConsentedPage()
    storageAcceptsWrites = false
    page.captureProductAnalytics(MAP_VIEWED)

    page.setProductAnalyticsOptOut(true)
    page.captureProductAnalytics(MAP_VIEWED)
    page.connect()

    await expectNothingSentBefore(page)
  })
})

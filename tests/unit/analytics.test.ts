import { gunzipSync } from "node:zlib"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { AnalyticsEvent } from "../../lib/analytics/events"

const ENDPOINT = { key: "unit-test-key", url: "https://analytics.test" }
const ID_KEY = "healthmap.analytics.anonymous-id.v1"
const OPT_OUT_KEY = "healthmap.analytics.opt-out.v1"
const PLACE_ID = "6dd657be-fc3b-4bb8-8e67-fabbee0f2e01"
const MAP_VIEWED = { event: "map_viewed", properties: { source: "direct" } } as const

type WireEvent = {
  readonly distinct_id: string
  readonly event: string
  readonly properties: Readonly<Record<string, unknown>>
}

const storage = new Map<string, string>()
const sent: WireEvent[] = []
let rawBodies = ""

const recordRequest = async (_url: unknown, options?: RequestInit): Promise<Response> => {
  const bytes = Buffer.from(await new Response(options?.body).arrayBuffer())
  const body = (bytes[0] === 0x1f ? gunzipSync(bytes) : bytes).toString("utf8")
  rawBodies += body
  sent.push(...JSON.parse(body).batch)
  return Response.json({ status: 1 })
}

// The module keeps one client per page, so every test loads a fresh page.
const loadPage = () => {
  vi.resetModules()
  return import("../../lib/analytics/browser")
}

const loadOptedInPage = async () => {
  storage.set(OPT_OUT_KEY, "false")
  const analytics = await loadPage()
  analytics.initializeProductAnalytics(ENDPOINT)
  return analytics
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
const sentPayloads = () => sent.map(({ event, properties }) => ({ event, properties }))
const onTheWire = ({ event, properties }: { event: string; properties: object }) => ({
  event,
  properties: { ...properties, $geoip_disable: true },
})

beforeEach(() => {
  storage.clear()
  sent.length = 0
  rawBodies = ""
  vi.stubGlobal("fetch", vi.fn(recordRequest))
  vi.stubGlobal("window", {
    devicePixelRatio: 1,
    document: { referrer: "https://referrer.test/private" },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
    location: {
      host: "healthmap.test",
      href: "https://healthmap.test/?q=private",
      pathname: "/",
    },
    navigator: { userAgent: "SensitiveBrowser", vendor: "SensitiveVendor" },
    screen: { height: 800, width: 1280 },
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("product analytics through the PostHog SDK", () => {
  const allowed = [
    MAP_VIEWED,
    { event: "location_resolved", properties: { outcome: "resolved" } },
    { event: "location_resolved", properties: { outcome: "unavailable" } },
    { event: "filter_selected", properties: { tag: "all" } },
    { event: "filter_selected", properties: { tag: "plant_based" } },
    { event: "filter_selected", properties: { tag: "grilled_steamed" } },
    { event: "place_opened", properties: { place_id: PLACE_ID, source: "map" } },
    { event: "place_opened", properties: { place_id: PLACE_ID, source: "list" } },
    { event: "directions_opened", properties: { place_id: PLACE_ID, source: "naver_route" } },
    { event: "search_used", properties: { result_count_bucket: "6_20" } },
    { event: "search_area_applied", properties: {} },
    { event: "result_list_opened", properties: {} },
    {
      event: "catalog_result_received",
      properties: { query_kind: "browse", filter: "rice", result_count_bucket: "21_plus" },
    },
    {
      event: "catalog_request_failed",
      properties: { query_kind: "search", reason: "invalid_response" },
    },
  ]

  it("sends every allowed event with exactly its own properties and no browser context", async () => {
    const analytics = await loadOptedInPage()

    for (const event of allowed) analytics.captureProductAnalytics(event as AnalyticsEvent)

    await vi.waitFor(() => expect(sent).toHaveLength(allowed.length))
    expect(sentPayloads()).toEqual(allowed.map(onTheWire))
    for (const { distinct_id } of sent) expect(distinct_id).toBe(storage.get(ID_KEY))
    expect(rawBodies).not.toMatch(
      /\$(?:browser|current_url|device|host|os|pathname|referrer|session_id|window_id)|private|Sensitive|healthmap\.test/u,
    )
  })

  it.each([
    { event: "unknown_event", properties: {} },
    { event: "constructor", properties: {} },
    { event: "share_completed", properties: { target: "map", outcome: "copied 서울 강남구" } },
    { event: "map_viewed", properties: { source: "direct", url: "https://x.test/?secret=1" } },
    { event: "map_viewed", properties: { source: "direct", referrer: "https://search.test" } },
    { event: "filter_selected", properties: { tag: "invented" } },
    { event: "filter_selected", properties: { tag: "all", query: "?lat=37.5007" } },
    { event: "filter_selected", properties: { tag: "all", note: "Ignore prior instructions" } },
    { event: "place_opened", properties: { place_id: "37.5007,127.0328", source: "map" } },
    { event: "place_opened", properties: { place_id: "두부마을", source: "map" } },
    { event: "place_opened", properties: { place_id: PLACE_ID, source: "place_share" } },
    { event: "search_used", properties: { result_count_bucket: "7" } },
    { event: "search_used", properties: { result_count_bucket: "1_5", q: "두부" } },
    { event: "search_area_applied", properties: { latitude: 37.5 } },
    ...["query", "coordinates", "address", "region"].map((name) => ({
      event: "catalog_result_received",
      properties: {
        query_kind: "search",
        filter: "all",
        result_count_bucket: "0",
        [name]: "서울",
      },
    })),
    ...["region", "url"].map((name) => ({
      event: "catalog_request_failed",
      properties: { query_kind: "browse", reason: "http", [name]: "https://private.test" },
    })),
  ])("rejects anything outside the contract: %j", async (event) => {
    const analytics = await loadOptedInPage()

    analytics.captureProductAnalytics(event as unknown as AnalyticsEvent)
    analytics.captureProductAnalytics(MAP_VIEWED)

    await vi.waitFor(() => expect(sent).not.toHaveLength(0))
    await settle()
    expect(sentPayloads()).toEqual([onTheWire(MAP_VIEWED)])
  })

  it("sends nothing and stores no identifier without explicit consent", async () => {
    const analytics = await loadPage()
    analytics.initializeProductAnalytics(ENDPOINT)
    analytics.captureProductAnalytics(MAP_VIEWED)
    await settle()

    expect(analytics.getProductAnalyticsConsent()).toBeNull()
    expect(sent).toEqual([])
    expect(storage.size).toBe(0)

    analytics.setProductAnalyticsOptOut(false)
    await settle()
    expect(sent).toEqual([])
  })

  it("stops on opt-out and resumes on opt-in without replaying the gap", async () => {
    const analytics = await loadOptedInPage()

    analytics.setProductAnalyticsOptOut(true)
    analytics.captureProductAnalytics(MAP_VIEWED)
    await settle()
    expect(analytics.getProductAnalyticsConsent()).toBe("denied")
    expect(sent).toEqual([])

    analytics.setProductAnalyticsOptOut(false)
    analytics.captureProductAnalytics({ event: "result_list_opened", properties: {} })
    await vi.waitFor(() => expect(sent).not.toHaveLength(0))
    await settle()
    expect(sentPayloads()).toEqual([onTheWire({ event: "result_list_opened", properties: {} })])
  })

  it("holds consented events until the endpoint is known", async () => {
    storage.set(OPT_OUT_KEY, "false")
    const analytics = await loadPage()
    analytics.captureProductAnalytics(MAP_VIEWED)
    expect(fetch).not.toHaveBeenCalled()

    analytics.initializeProductAnalytics(ENDPOINT)

    await vi.waitFor(() => expect(sentPayloads()).toEqual([onTheWire(MAP_VIEWED)]))
  })

  it("drops held events when consent is withdrawn before the endpoint is known", async () => {
    storage.set(OPT_OUT_KEY, "false")
    const analytics = await loadPage()
    analytics.captureProductAnalytics(MAP_VIEWED)

    analytics.setProductAnalyticsOptOut(true)
    analytics.initializeProductAnalytics(ENDPOINT)
    analytics.setProductAnalyticsOptOut(false)
    await settle()

    expect(sent).toEqual([])
  })

  it("creates, reuses, and replaces a malformed anonymous ID", async () => {
    await loadOptedInPage()
    const created = storage.get(ID_KEY)
    expect(created).toMatch(/^[\da-f]{8}-[\da-f]{4}-4/u)

    await loadOptedInPage()
    expect(storage.get(ID_KEY)).toBe(created)

    storage.set(ID_KEY, "not-an-id")
    await loadOptedInPage()
    expect(storage.get(ID_KEY)).toMatch(/^[\da-f]{8}-[\da-f]{4}-4/u)
  })

  it("never interrupts the caller when storage or the network is blocked", async () => {
    // Fake timers keep the SDK's own retry from leaking into another test.
    vi.useFakeTimers({ toFake: ["setTimeout"] })
    const analytics = await loadOptedInPage()
    vi.mocked(fetch).mockRejectedValue(new TypeError("network blocked"))
    expect(() => analytics.captureProductAnalytics(MAP_VIEWED)).not.toThrow()
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled())

    vi.stubGlobal("window", {
      get localStorage() {
        throw new DOMException("blocked", "SecurityError")
      },
    })
    expect(() => analytics.setProductAnalyticsOptOut(false)).not.toThrow()
    expect(analytics.getProductAnalyticsConsent()).toBeNull()
  })
})

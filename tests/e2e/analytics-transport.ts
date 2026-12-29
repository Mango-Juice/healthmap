import { gunzipSync } from "node:zlib"
import type { Page } from "@playwright/test"
import { z } from "zod"
import { expect, test } from "./map-test"

const BatchSchema = z.object({
  batch: z.array(z.object({ event: z.string(), properties: z.record(z.string(), z.unknown()) })),
})
type Properties = Readonly<Record<string, unknown>>

const forbiddenTransportText = [
  "$current_url",
  "$pathname",
  "$referrer",
  "$referring_domain",
  "coordinates",
  "address",
  "place_name",
  "menu",
  "referrer",
  "test-sprout-square",
  "37.57",
  "126.979",
  "새싹 네모식당",
  "무지개 한그릇 연구소",
]

const allowedProperties = [
  "source",
  "outcome",
  "place_id",
  "result_count_bucket",
  "query_kind",
  "filter",
  "reason",
  "tag",
]

export class AnalyticsTransport {
  readonly events: { readonly event: string; readonly properties: Properties }[] = []
  readonly rawRequests: string[] = []

  /** Properties of every recorded event with this name, oldest first. */
  sent(event: string): readonly Properties[] {
    return this.events.filter((entry) => entry.event === event).map(({ properties }) => properties)
  }

  async waitFor(event: string, properties: Properties): Promise<void> {
    await expect.poll(() => this.sent(event)).toContainEqual(properties)
  }

  async waitForCount(event: string, count: number): Promise<void> {
    await expect.poll(() => this.sent(event).length).toBe(count)
  }

  expectPrivate(): void {
    for (const request of this.rawRequests)
      for (const forbidden of forbiddenTransportText)
        expect(request.toLowerCase()).not.toContain(forbidden.toLowerCase())
    for (const { properties } of this.events)
      expect(allowedProperties).toEqual(expect.arrayContaining(Object.keys(properties)))
  }
}

export const recordAnalyticsTransport = async (page: Page): Promise<AnalyticsTransport> => {
  const transport = new AnalyticsTransport()
  await page.route("http://127.0.0.1:3498/**", async (route) => {
    const body = route.request().postDataBuffer()
    if (body !== null) {
      const text = (body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body) : body).toString()
      transport.rawRequests.push(text)
      for (const { event, properties } of BatchSchema.parse(JSON.parse(text)).batch) {
        const { $geoip_disable: _geoipDisabled, token: _token, ...sent } = properties
        transport.events.push({ event, properties: sent })
      }
    }
    await route.fulfill({ headers: { "access-control-allow-origin": "*" }, json: { status: 1 } })
  })
  return transport
}

/** A returning visitor who allowed analytics. Every case also checks what left the browser. */
export const analyticsTest = test.extend<{ transport: AnalyticsTransport }>({
  transport: async ({ page }, use) => {
    await page.addInitScript(() => localStorage.setItem("healthmap.analytics.opt-out.v1", "false"))
    const transport = await recordAnalyticsTransport(page)
    await use(transport)
    transport.expectPrivate()
  },
})

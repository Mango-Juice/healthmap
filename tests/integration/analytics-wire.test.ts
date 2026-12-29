import { once } from "node:events"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { buffer } from "node:stream/consumers"
import { gunzipSync } from "node:zlib"
import { expect, it, vi } from "vitest"
import { captureProductAnalytics, initializeProductAnalytics } from "../../lib/analytics/browser"

it("delivers one approved event over HTTP with only its bounded properties", async () => {
  const bodies: Buffer[] = []
  const server = createServer(async (request, response) => {
    bodies.push(await buffer(request))
    response.setHeader("content-type", "application/json").end('{"status":1}')
  }).listen(0, "127.0.0.1")
  await once(server, "listening")
  const storage = new Map([["healthmap.analytics.opt-out.v1", "false"]])
  vi.stubGlobal("window", {
    document: { referrer: "https://referrer.test/private" },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
    location: { host: "healthmap.test", href: "https://healthmap.test/?q=private", pathname: "/" },
    navigator: { userAgent: "SensitiveBrowser", vendor: "SensitiveVendor" },
    screen: { height: 800, width: 1280 },
  })
  try {
    const { port } = server.address() as AddressInfo
    initializeProductAnalytics({ key: "integration-public-key", url: `http://127.0.0.1:${port}` })
    captureProductAnalytics({ event: "search_used", properties: { result_count_bucket: "1_5" } })

    await vi.waitFor(() => expect(bodies).toHaveLength(1))
    const [body = Buffer.alloc(0)] = bodies
    const text = (body[0] === 0x1f ? gunzipSync(body) : body).toString("utf8")
    expect(JSON.parse(text).batch).toEqual([
      expect.objectContaining({
        distinct_id: storage.get("healthmap.analytics.anonymous-id.v1"),
        event: "search_used",
        properties: { $geoip_disable: true, result_count_bucket: "1_5" },
      }),
    ])
    expect(text).not.toMatch(/private|Sensitive|healthmap\.test/u)
  } finally {
    vi.unstubAllGlobals()
    server.close()
  }
})

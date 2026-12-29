import { afterEach, describe, expect, it, vi } from "vitest"
import { createCachedDiscoveryReader, type DiscoveryResultCache } from "../../lib/discovery/cache"
import { DiscoveryQuerySchema } from "../../lib/discovery/query-contract"
import { createSupabaseDiscoveryRpcClient, queryDiscovery } from "../../lib/discovery/server"
import { discoveryState, emptyPlaces, rpcClient } from "./discovery-cache-test-support"

const query = DiscoveryQuerySchema.parse({})
const passthrough: DiscoveryResultCache = { read: (_key, load) => load() }
const rpc = (fetchImplementation: typeof fetch) =>
  createSupabaseDiscoveryRpcClient(
    { key: "publishable-test-key", url: "https://db.test" },
    fetchImplementation,
  )
const readerFor = (fetchImplementation: typeof fetch, cache = passthrough) =>
  createCachedDiscoveryReader(rpc(fetchImplementation), "synthetic-provider", { cache })

const useTimeoutClock = () => {
  vi.useFakeTimers()
  vi.spyOn(AbortSignal, "timeout").mockImplementation((duration) => {
    const controller = new AbortController()
    setTimeout(() => controller.abort(new DOMException("Timed out", "TimeoutError")), duration)
    return controller.signal
  })
}

const delayedFetch = (delay: number) =>
  vi.fn<typeof fetch>(
    (_url, options) =>
      new Promise((resolve, reject) => {
        const respond = () => resolve(Response.json({ ...discoveryState(), data: emptyPlaces() }))
        const timer = setTimeout(respond, delay)
        options?.signal?.addEventListener("abort", () => {
          clearTimeout(timer)
          reject(options.signal?.reason)
        })
      }),
  )

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("discovery RPC client", () => {
  it("sends a canonical no-store request", async () => {
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ ...discoveryState(), data: emptyPlaces() }))

    await readerFor(fetchSpy).query(DiscoveryQuerySchema.parse({ query: "  Ａ  B  " }))

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, options] = fetchSpy.mock.calls[0] ?? []
    expect(String(url)).toBe("https://db.test/rest/v1/rpc/query_discovery")
    expect(options).toMatchObject({
      cache: "no-store",
      headers: {
        apikey: "publishable-test-key",
        authorization: "Bearer publishable-test-key",
        "content-type": "application/json",
      },
      method: "POST",
    })
    expect(JSON.parse(String(options?.body))).toEqual({
      p_request: { filter: "all", ingredient: "all", limit: 50, mode: "places", query: "a b" },
    })
  })

  it.each([
    { code: "PT400", error: "invalid_request", kind: "invalid_request" },
    { code: "PT409", error: "stale_state", kind: "stale_state" },
    { code: "PT409", error: "stale_cursor", kind: "stale_cursor" },
    { code: "PT409", error: "invalid_request", kind: "transport" },
    { code: "57014", error: "stale_state", kind: "transport" },
  ])("maps $code $error to $kind", async ({ code, error, kind }) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const message = JSON.stringify({ error, retry: code === "PT409" })
    const fetchImplementation = async () => Response.json({ code, message }, { status: 400 })

    await expect(rpc(fetchImplementation).query(query)).rejects.toMatchObject({ kind })
  })

  it.each([
    { kind: "transport", response: () => new Response("<html>", { status: 502 }) },
    { kind: "invalid_response", response: () => new Response("<html>") },
    { kind: "transport", response: () => Promise.reject(new TypeError("fetch failed")) },
    {
      kind: "timeout",
      response: () => Promise.reject(new DOMException("timed out", "TimeoutError")),
    },
  ])("reports a non-RPC failure as $kind", async ({ kind, response }) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    await expect(rpc(async () => response()).getState()).rejects.toMatchObject({ kind })
  })

  it("fails explicitly without public configuration", async () => {
    await expect(queryDiscovery(query)).rejects.toMatchObject({ kind: "configuration" })
  })
})

describe("discovery request budget", () => {
  it("returns a slow cold query in one roundtrip", async () => {
    useTimeoutClock()
    const fetchImplementation = delayedFetch(2_700)
    const pending = readerFor(fetchImplementation).query(query)
    await vi.advanceTimersByTimeAsync(2_700)

    await expect(pending).resolves.toMatchObject({ total: 0 })
    expect(fetchImplementation).toHaveBeenCalledTimes(1)
  })

  it.each([
    {
      name: "a cancelled statement",
      answer: async () =>
        Response.json(
          { code: "57014", message: "canceling statement due to statement timeout" },
          { status: 500 },
        ),
      logged: { upstreamCode: "57014", upstreamStatus: 500 },
    },
    {
      name: "an unrecognised code",
      answer: async () =>
        Response.json({ code: "secret detail", message: "secret text" }, { status: 500 }),
      logged: { upstreamStatus: 500 },
    },
    {
      name: "a network error",
      answer: () => Promise.reject(new TypeError("fetch failed")),
      logged: {},
    },
  ])("reads once and logs only bounded facts about $name", async ({ answer, logged }) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const fetchImplementation = vi.fn<typeof fetch>(answer)

    await expect(rpc(fetchImplementation).query(query)).rejects.toMatchObject({ kind: "transport" })
    expect(fetchImplementation).toHaveBeenCalledTimes(1)
    expect(log.mock.calls).toEqual([
      [
        "[discovery] read_failed",
        { durationMs: expect.any(Number), kind: "transport", operation: "query_rpc", ...logged },
      ],
    ])
  })

  it("classifies a missed deadline as timeout and lets the next request recover", async () => {
    useTimeoutClock()
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const fetchImplementation = delayedFetch(3_100)
    const reader = readerFor(fetchImplementation)
    const failed = expect(reader.query(query)).rejects.toMatchObject({ kind: "timeout" })
    await vi.advanceTimersByTimeAsync(3_000)
    await failed

    fetchImplementation.mockImplementation(delayedFetch(100))
    const recovered = reader.query(query)
    await vi.advanceTimersByTimeAsync(100)
    await expect(recovered).resolves.toMatchObject({ total: 0 })
  })

  it("bounds a cache read that never settles", async () => {
    useTimeoutClock()
    const reader = readerFor(delayedFetch(100), { read: () => new Promise(() => undefined) })
    const failed = expect(reader.query(query)).rejects.toMatchObject({ kind: "timeout" })
    await vi.advanceTimersByTimeAsync(6_500)
    await failed
  })

  it("stops listening for cancellation once a read has settled", async () => {
    const added = vi.spyOn(EventTarget.prototype, "addEventListener")
    const removed = vi.spyOn(EventTarget.prototype, "removeEventListener")
    const client = rpcClient()
    const reader = createCachedDiscoveryReader(client, "synthetic-provider", { cache: passthrough })

    await reader.query(query, new AbortController().signal)

    const listeners = (calls: typeof added.mock.calls | typeof removed.mock.calls) =>
      calls.filter(([type]) => type === "abort").map(([, listener]) => listener)
    expect(listeners(added.mock.calls)).not.toEqual([])
    expect(listeners(removed.mock.calls)).toEqual(listeners(added.mock.calls))
  })

  it("reads nothing for a caller that already cancelled", async () => {
    const client = rpcClient()
    const reader = createCachedDiscoveryReader(client, "synthetic-provider", { cache: passthrough })

    await expect(reader.query(query, AbortSignal.abort())).rejects.toMatchObject({
      kind: "cancelled",
    })
    expect(client.query).not.toHaveBeenCalled()
  })
})

it("returns a legitimate empty result without an active release", async () => {
  const data = emptyPlaces("empty")
  const state = discoveryState({ releaseId: null })
  const client = rpcClient({ query: vi.fn().mockResolvedValue({ ...state, data }) })
  const reader = createCachedDiscoveryReader(client, "synthetic-provider", { cache: passthrough })

  await expect(reader.query(query)).resolves.toEqual(data)
})

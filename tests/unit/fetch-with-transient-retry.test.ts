import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fetchWithTransientRetry } from "../../lib/http/fetch-with-transient-retry"

describe("bounded transient GET recovery", () => {
  const fetchMock = vi.fn<typeof fetch>()
  const success = Response.json({ results: [] })
  const failure = (status: number, headers = {}) => new Response(null, { status, headers })

  beforeEach(() => {
    vi.useFakeTimers()
    fetchMock.mockReset()
    vi.stubGlobal("fetch", fetchMock)
  })

  afterEach(() => {
    expect(vi.getTimerCount()).toBe(0)
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it.each([
    ["HTTP 502", () => Promise.resolve(failure(502)), 500],
    ["HTTP 503", () => Promise.resolve(failure(503)), 500],
    ["HTTP 504", () => Promise.resolve(failure(504)), 500],
    ["Retry-After: 1", () => Promise.resolve(failure(503, { "Retry-After": "1" })), 1_000],
    ["Retry-After: 60", () => Promise.resolve(failure(503, { "Retry-After": "60" })), 10_000],
    ["Retry-After: ?", () => Promise.resolve(failure(503, { "Retry-After": "?" })), 500],
    ["a network failure", () => Promise.reject(new TypeError("Failed to fetch")), 500],
  ])("recovers from %s once with the same request", async (_name, first, delay) => {
    const { signal } = new AbortController()
    fetchMock.mockImplementationOnce(first).mockResolvedValueOnce(success)

    const pending = fetchWithTransientRetry("/api/places?cursor=next", signal)
    await vi.advanceTimersByTimeAsync(delay - 1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)

    await expect(pending).resolves.toBe(success)
    const request = ["/api/places?cursor=next", { signal }]
    expect(fetchMock.mock.calls).toEqual([request, request])
  })

  it.each([200, 400, 404, 409, 422, 429, 500])("returns HTTP %i at once", async (status) => {
    const response = failure(status)
    fetchMock.mockResolvedValue(response)

    await expect(
      fetchWithTransientRetry("/api/places", new AbortController().signal),
    ).resolves.toBe(response)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("does not retry non-network exceptions", async () => {
    const error = new DOMException("Request aborted", "AbortError")
    fetchMock.mockRejectedValue(error)

    await expect(fetchWithTransientRetry("/api/places", new AbortController().signal)).rejects.toBe(
      error,
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("stops after the second HTTP or network failure", async () => {
    const response = failure(503)
    const error = new TypeError("Failed to fetch")
    fetchMock.mockResolvedValueOnce(response).mockResolvedValueOnce(response)
    fetchMock.mockRejectedValue(error)

    const { signal } = new AbortController()
    const repeatedStatus = fetchWithTransientRetry("/api/places", signal)
    await vi.runAllTimersAsync()
    await expect(repeatedStatus).resolves.toBe(response)

    const repeatedError = expect(fetchWithTransientRetry("/api/places", signal)).rejects.toBe(error)
    await vi.runAllTimersAsync()
    await repeatedError
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it("does not start an already cancelled request", async () => {
    const signal = AbortSignal.abort()

    await expect(fetchWithTransientRetry("/api/places", signal)).rejects.toBe(signal.reason)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("cancels the retry delay when the query changes or unmounts", async () => {
    const controller = new AbortController()
    fetchMock.mockResolvedValue(failure(503))

    const rejected = expect(
      fetchWithTransientRetry("/api/places", controller.signal),
    ).rejects.toMatchObject({ name: "AbortError" })
    await vi.advanceTimersByTimeAsync(250)
    controller.abort()

    await rejected
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

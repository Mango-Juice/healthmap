const RETRY_DELAY_MS = 500
const MAX_RETRY_DELAY_MS = 10_000
const TRANSIENT_STATUSES = new Set([502, 503, 504])

const waitForRetry = (signal: AbortSignal, delayMs: number): Promise<void> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, delayMs)
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer)
        reject(signal.reason)
      },
      { once: true },
    )
  })

/** Retry one transient GET failure within the caller's existing timeout and cancellation. */
export async function fetchWithTransientRetry(url: string, signal: AbortSignal): Promise<Response> {
  signal.throwIfAborted()
  let retryDelayMs = RETRY_DELAY_MS
  try {
    const response = await fetch(url, { signal })
    if (!TRANSIENT_STATUSES.has(response.status)) return response
    const retryAfter = response.headers.get("Retry-After") ?? ""
    if (/^\d+$/u.test(retryAfter))
      retryDelayMs = Math.min(Number(retryAfter) * 1_000, MAX_RETRY_DELAY_MS)
    void response.body?.cancel().catch(() => undefined)
  } catch (error) {
    if (signal.aborted || !(error instanceof TypeError)) throw error
  }
  await waitForRetry(signal, retryDelayMs)
  return fetch(url, { signal })
}

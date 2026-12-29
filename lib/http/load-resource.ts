import type { ZodType } from "zod"
import { fetchWithTransientRetry } from "./fetch-with-transient-retry"

const REQUEST_TIMEOUT_MS = 10_000

export type LoadFailure = "network" | "http" | "invalid_response"

/** Load one validated GET resource. The returned function cancels it without reporting. */
export const loadResource = <Value>(
  url: string,
  schema: ZodType<Value>,
  onLoad: (value: Value) => void,
  onFailure: (reason: LoadFailure) => void,
): (() => void) => {
  const controller = new AbortController()
  const cancel = () => {
    window.clearTimeout(timeout)
    controller.abort()
  }
  const settle = (report: () => void) => {
    if (controller.signal.aborted) return
    cancel()
    report()
  }
  const timeout = window.setTimeout(() => settle(() => onFailure("network")), REQUEST_TIMEOUT_MS)
  void fetchWithTransientRetry(url, controller.signal).then(
    async (response) => {
      if (!response.ok) return settle(() => onFailure("http"))
      const parsed = schema.safeParse(await response.json().catch(() => undefined))
      settle(() => (parsed.success ? onLoad(parsed.data) : onFailure("invalid_response")))
    },
    () => settle(() => onFailure("network")),
  )
  return cancel
}

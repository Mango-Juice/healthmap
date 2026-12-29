import { reportDiscoveryFailure } from "../../../lib/discovery/diagnostics"
import { DiscoveryReadError } from "../../../lib/discovery/server"

const PRIVATE = { "Cache-Control": "private, no-store" }

export const respond = (body: object, status = 200, headers = {}) =>
  Response.json(body, { status, headers: { ...PRIVATE, ...headers } })

export const rejectRequest = () => respond({ error: "invalid_request", retry: false }, 400)

export const respondToFailure = (
  error: unknown,
  operation: "places" | "regions" | "detail",
  startedAt: number,
) => {
  const kind = error instanceof DiscoveryReadError ? error.kind : undefined
  if (kind === "invalid_request") return rejectRequest()
  if (kind === "stale_cursor") return respond({ error: "stale_cursor", retry: true }, 409)
  reportDiscoveryFailure(operation, error, startedAt)
  return respond({ error: "catalog_unavailable", retry: true }, 503, { "Retry-After": "1" })
}

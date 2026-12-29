import { DiscoveryReadError } from "./contracts"

type DiscoveryOperation = "state_rpc" | "query_rpc" | "detail_rpc" | "places" | "regions" | "detail"

// SQLSTATE such as 57014 (statement timeout), or a PostgREST code such as PGRST202.
const UPSTREAM_CODE = /^(?:[0-9A-Z]{5}|PGRST[0-9A-Z]{3})$/u

export const reportDiscoveryFailure = (
  operation: DiscoveryOperation,
  error: unknown,
  startedAt: number,
  status?: number,
): void => {
  if (
    error instanceof DiscoveryReadError &&
    ["cancelled", "invalid_request", "stale_cursor"].includes(error.kind)
  )
    return
  const upstreamCode = error instanceof DiscoveryReadError ? error.upstreamCode : undefined
  // Do not log URLs, query text, coordinates, identifiers, keys, or upstream bodies.
  console.error("[discovery] read_failed", {
    operation,
    kind: error instanceof DiscoveryReadError ? error.kind : "unexpected",
    durationMs: Math.round(performance.now() - startedAt),
    ...(status === undefined ? {} : { upstreamStatus: status }),
    ...(upstreamCode !== undefined && UPSTREAM_CODE.test(upstreamCode) ? { upstreamCode } : {}),
  })
}

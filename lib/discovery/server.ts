import { z } from "zod"
import { parseDevelopmentPublicEnvironment } from "../../app/public-environment"
import type { PlaceId } from "../domain/contracts"
import { createCachedDiscoveryReader, getDiscoveryProviderIdentity } from "./cache"
import { DiscoveryReadError, type DiscoveryReader, type DiscoveryRpcClient } from "./contracts"
import { reportDiscoveryFailure } from "./diagnostics"
import type { DiscoveryQuery } from "./query-contract"

export { DiscoveryReadError } from "./contracts"

// Include initial connection setup and cold database reads.
const RPC_TIMEOUT_MILLISECONDS = 3_000

const OPERATIONS = {
  get_discovery_state: "state_rpc",
  query_discovery: "query_rpc",
  get_discovery_place: "detail_rpc",
} as const

const RPC_ERROR_CODES = {
  invalid_request: "PT400",
  stale_state: "PT409",
  stale_cursor: "PT409",
} as const
const RpcErrorSchema = z.object({ code: z.string(), message: z.string() })
const RpcErrorMessageSchema = z.strictObject({
  error: z.enum(["invalid_request", "stale_state", "stale_cursor"]),
  retry: z.boolean(),
})

const readFailure = async (response: Response): Promise<DiscoveryReadError> => {
  let upstreamCode: string | undefined
  try {
    const { code, message } = RpcErrorSchema.parse(await response.json())
    upstreamCode = code
    const { error } = RpcErrorMessageSchema.parse(JSON.parse(message))
    if (RPC_ERROR_CODES[error] === code) return new DiscoveryReadError(error)
  } catch {
    // Database errors carry a plain message, and a gateway may return HTML instead of JSON.
  }
  return new DiscoveryReadError("transport", upstreamCode)
}

export const createSupabaseDiscoveryRpcClient = (
  endpoint: { readonly key: string; readonly url: string },
  fetchImplementation: typeof fetch = globalThis.fetch,
): DiscoveryRpcClient => {
  const request = async (path: keyof typeof OPERATIONS, body: object): Promise<unknown> => {
    const startedAt = performance.now()
    const signal = AbortSignal.timeout(RPC_TIMEOUT_MILLISECONDS)
    let status: number | undefined
    try {
      const response = await fetchImplementation(new URL(`/rest/v1/rpc/${path}`, endpoint.url), {
        body: JSON.stringify(body),
        cache: "no-store",
        headers: {
          apikey: endpoint.key,
          authorization: `Bearer ${endpoint.key}`,
          "content-type": "application/json",
        },
        method: "POST",
        signal,
      })
      status = response.status
      if (!response.ok) throw await readFailure(response)
      return await response.json().catch(() => {
        throw new DiscoveryReadError("invalid_response")
      })
    } catch (error) {
      const timedOut =
        signal.aborted || (error instanceof DOMException && error.name === "TimeoutError")
      const failure =
        error instanceof DiscoveryReadError && !timedOut
          ? error
          : new DiscoveryReadError(timedOut ? "timeout" : "transport")
      reportDiscoveryFailure(OPERATIONS[path], failure, startedAt, status)
      throw failure
    }
  }

  return {
    getState: () => request("get_discovery_state", {}),
    query: (input) => request("query_discovery", { p_request: input }),
    getPlace: (input) => request("get_discovery_place", { p_request: input }),
  }
}

let configuredReader: DiscoveryReader | undefined

const runtimeReader = (): DiscoveryReader => {
  if (configuredReader !== undefined) return configuredReader
  const endpoint = parseDevelopmentPublicEnvironment({
    HEALTHMAP_ALLOW_LOCAL_DISCOVERY: process.env["HEALTHMAP_ALLOW_LOCAL_DISCOVERY"],
    NODE_ENV: process.env["NODE_ENV"],
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"],
    NEXT_PUBLIC_SUPABASE_URL: process.env["NEXT_PUBLIC_SUPABASE_URL"],
  }).catalog
  if (endpoint === null) throw new DiscoveryReadError("configuration")
  configuredReader = createCachedDiscoveryReader(
    createSupabaseDiscoveryRpcClient(endpoint),
    getDiscoveryProviderIdentity(endpoint.url, endpoint.key),
  )
  return configuredReader
}

export const queryDiscovery = async (query: DiscoveryQuery, signal?: AbortSignal) =>
  runtimeReader().query(query, signal)

export const getDiscoveryPlace = async (id: PlaceId, signal?: AbortSignal) =>
  runtimeReader().getPlace(id, signal)

import { z } from "zod"
import { parseDevelopmentPublicEnvironment } from "../../app/public-environment"
import type { PlaceId } from "../domain/contracts"
import { createCachedDiscoveryReader, getDiscoveryProviderIdentity } from "./cache"
import {
  DiscoveryReadError,
  type DiscoveryReadErrorKind,
  type DiscoveryReader,
  type DiscoveryRpcClient,
} from "./contracts"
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

const readFailureKind = async (response: Response): Promise<DiscoveryReadErrorKind> => {
  try {
    const { code, message } = RpcErrorSchema.parse(await response.json())
    const { error } = RpcErrorMessageSchema.parse(JSON.parse(message))
    return RPC_ERROR_CODES[error] === code ? error : "transport"
  } catch {
    // An upstream gateway may return HTML instead of a JSON RPC error.
    return "transport"
  }
}

export const createSupabaseDiscoveryRpcClient = (
  endpoint: { readonly key: string; readonly url: string },
  fetchImplementation: typeof fetch = globalThis.fetch,
): DiscoveryRpcClient => {
  const request = async (
    path: keyof typeof OPERATIONS,
    body: object,
    retriesLeft = 1,
  ): Promise<unknown> => {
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
      if (!response.ok) throw new DiscoveryReadError(await readFailureKind(response))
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
      // A cold read can exceed the database's 1.5 s statement timeout, which arrives as a 500.
      // These calls only read, and the first one has warmed the data for the second.
      const upstreamFailed = failure.kind === "transport" && status !== undefined && status >= 500
      if (upstreamFailed && retriesLeft > 0) return request(path, body, retriesLeft - 1)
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

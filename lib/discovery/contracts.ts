import { z } from "zod"
import type { PlaceId } from "../domain/contracts"
import {
  type DiscoveryDetailResponse,
  DiscoveryDetailResponseSchema,
  type DiscoveryPlacesResponse,
  DiscoveryPlacesResponseSchema,
  type DiscoveryRegionsResponse,
  DiscoveryRegionsResponseSchema,
} from "./dto"
import type { DiscoveryQuery } from "./query-contract"

const UtcTimestampSchema = z.iso.datetime()

export const DiscoveryStateSchema = z.strictObject({
  schemaVersion: z.literal("discovery-serving-1"),
  releaseId: z.string().min(1).nullable(),
  eligibleEpoch: z.string().regex(/^[a-f0-9]{64}$/u),
  evaluatedAt: UtcTimestampSchema,
  nextBoundary: UtcTimestampSchema.nullable(),
})
export type DiscoveryState = Readonly<z.infer<typeof DiscoveryStateSchema>>

export const DiscoveryQueryEnvelopeSchemas = {
  places: DiscoveryStateSchema.extend({ data: DiscoveryPlacesResponseSchema }),
  regions: DiscoveryStateSchema.extend({ data: DiscoveryRegionsResponseSchema }),
}
export const DiscoveryDetailEnvelopeSchema = DiscoveryStateSchema.extend({
  data: DiscoveryDetailResponseSchema.nullable(),
})

export type DiscoveryReadErrorKind =
  | "cancelled"
  | "configuration"
  | "invalid_request"
  | "invalid_response"
  | "stale_cursor"
  | "stale_state"
  | "timeout"
  | "transport"

export class DiscoveryReadError extends Error {
  readonly name = "DiscoveryReadError"

  constructor(
    readonly kind: DiscoveryReadErrorKind,
    readonly upstreamCode?: string,
  ) {
    super(`Discovery read failed: ${kind}`)
  }
}

type ExpectedState = {
  readonly expectedRelease: string | null
  readonly expectedEpoch: string
}
// The first query omits the expected state and learns it from the response.
export type DiscoveryQueryRequest = DiscoveryQuery & Partial<ExpectedState>
export type DiscoveryDetailRequest = ExpectedState & { readonly id: PlaceId }

export interface DiscoveryRpcClient {
  getState(): Promise<unknown>
  query(request: DiscoveryQueryRequest): Promise<unknown>
  getPlace(request: DiscoveryDetailRequest): Promise<unknown>
}

export interface DiscoveryReader {
  query(
    query: DiscoveryQuery,
    signal?: AbortSignal,
  ): Promise<DiscoveryPlacesResponse | DiscoveryRegionsResponse>
  getPlace(id: PlaceId, signal?: AbortSignal): Promise<DiscoveryDetailResponse | null>
}

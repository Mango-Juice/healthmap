import { z } from "zod"
import { DISCOVERY_FILTERS } from "../discovery/menu-selection"
import { PlaceIdSchema } from "../domain/contracts"

const resultCountBucket = z.enum(["0", "1_5", "6_20", "21_plus"])
const queryKind = z.enum(["browse", "search"])
const filter = z.enum(DISCOVERY_FILTERS.map(({ value }) => value))

const EVENT_PROPERTIES = {
  map_viewed: z.object({ source: z.literal("direct") }),
  location_resolved: z.object({
    outcome: z.enum(["resolved", "denied", "unavailable", "timeout", "unsupported"]),
  }),
  filter_selected: z.object({ tag: filter }),
  place_opened: z.object({ place_id: PlaceIdSchema, source: z.enum(["map", "list"]) }),
  directions_opened: z.object({ place_id: PlaceIdSchema, source: z.literal("naver_route") }),
  search_used: z.object({ result_count_bucket: resultCountBucket }),
  search_area_applied: z.object({}),
  result_list_opened: z.object({}),
  catalog_result_received: z.object({
    query_kind: queryKind,
    filter,
    result_count_bucket: resultCountBucket,
  }),
  catalog_request_failed: z.object({
    query_kind: queryKind,
    reason: z.enum(["network", "http", "invalid_response"]),
  }),
}

type EventName = keyof typeof EVENT_PROPERTIES
export type AnalyticsEvent = {
  [Name in EventName]: {
    readonly event: Name
    readonly properties: Readonly<z.infer<(typeof EVENT_PROPERTIES)[Name]>>
  }
}[EventName]

const isEventName = (event: string): event is EventName => Object.hasOwn(EVENT_PROPERTIES, event)

/** Reject a product event that carries anything outside the bounded contract. */
export const isAllowedAnalyticsEvent = ({ event, properties }: AnalyticsEvent): boolean =>
  isEventName(event) && EVENT_PROPERTIES[event].strict().safeParse(properties).success

/** Drop whatever the SDK added and keep only the contract's own properties. */
export const pickAnalyticsProperties = (
  event: string,
  properties: unknown,
): Record<string, string> | null =>
  isEventName(event) ? (EVENT_PROPERTIES[event].safeParse(properties).data ?? null) : null

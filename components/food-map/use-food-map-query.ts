import { useEffect, useMemo, useRef, useState } from "react"
import { captureProductAnalytics } from "../../lib/analytics/browser"
import {
  type DiscoveryPlacesResponse,
  DiscoveryPlacesResponseSchema,
  type DiscoveryRegionsResponse,
  DiscoveryRegionsResponseSchema,
} from "../../lib/discovery/dto"
import type { DiscoveryFilter } from "../../lib/discovery/menu-selection"
import { normalizeDiscoveryQuery } from "../../lib/discovery/query-contract"
import type { ViewportBounds } from "../../lib/domain/geo"
import { loadResource } from "../../lib/http/load-resource"
import { summarizeResults } from "./result-summary"

type Query = {
  readonly bounds: ViewportBounds | undefined
  readonly region: string
  readonly query: string
  readonly filter: DiscoveryFilter
}

/** One shared array, so an empty list does not look like a new result on every render. */
const NO_RESULTS: DiscoveryPlacesResponse["results"] = []

const resultCountBucket = (count: number) =>
  count === 0 ? "0" : count <= 5 ? "1_5" : count <= 20 ? "6_20" : "21_plus"

export function useFoodMapQuery({ bounds, region, query, filter }: Query) {
  const [regions, setRegions] = useState<DiscoveryRegionsResponse>()
  const [regionsStatus, setRegionsStatus] = useState<"loading" | "ready" | "failed">("loading")
  const [page, setPage] = useState<DiscoveryPlacesResponse>()
  const [loading, setLoading] = useState(true)
  const [failedRequestId, setFailedRequestId] = useState<string>()
  const [retry, setRetry] = useState(0)
  const [cursor, setCursor] = useState<{ readonly key: string; readonly value: string }>()
  const search = useRef({ query: "", captured: false })

  const nationwide = new URLSearchParams({ filter, ingredient: "all" })
  if (query.trim()) nationwide.set("query", query)
  const regionsUrl = `/api/places?mode=regions&${nationwide}`
  // A new object on each retry is what sends the same request again.
  const regionsRequest = useMemo(() => ({ url: regionsUrl, retry }), [regionsUrl, retry])

  const nearby = new URLSearchParams(nationwide)
  if (region) nearby.set("region", region)
  if (bounds) {
    nearby.set("south", String(bounds.southWest.latitude))
    nearby.set("west", String(bounds.southWest.longitude))
    nearby.set("north", String(bounds.northEast.latitude))
    nearby.set("east", String(bounds.northEast.longitude))
  }
  const key = `mode=places&limit=50&${nearby}`
  const [loadedKey, setLoadedKey] = useState(key)
  const requestId = `${key}\u0000${retry}`
  const requestCursor = cursor?.key === key ? cursor.value : undefined
  const failed = failedRequestId === requestId

  useEffect(() => {
    setRegions(undefined)
    setRegionsStatus("loading")
    return loadResource(
      regionsRequest.url,
      DiscoveryRegionsResponseSchema,
      (value) => {
        setRegions(value)
        setRegionsStatus("ready")
      },
      () => setRegionsStatus("failed"),
    )
  }, [regionsRequest])

  useEffect(() => {
    const normalizedQuery = normalizeDiscoveryQuery(query)
    const query_kind = normalizedQuery ? "search" : "browse"
    if (search.current.query !== normalizedQuery)
      search.current = { query: normalizedQuery, captured: false }
    if (!requestCursor) setCursor(undefined)
    setLoading(true)
    setFailedRequestId(undefined)
    return loadResource(
      `/api/places?${key}${requestCursor ? `&cursor=${encodeURIComponent(requestCursor)}` : ""}`,
      DiscoveryPlacesResponseSchema,
      (next) => {
        setPage((previous) =>
          requestCursor && previous
            ? { ...next, results: [...previous.results, ...next.results] }
            : next,
        )
        setLoadedKey(key)
        setLoading(false)
        if (requestCursor) return
        const result_count_bucket = resultCountBucket(next.total)
        captureProductAnalytics({
          event: "catalog_result_received",
          properties: { query_kind, filter, result_count_bucket },
        })
        if (!normalizedQuery || search.current.captured) return
        search.current.captured = true
        captureProductAnalytics({ event: "search_used", properties: { result_count_bucket } })
      },
      (reason) => {
        setFailedRequestId(requestId)
        setLoading(false)
        if (!requestCursor)
          captureProductAnalytics({
            event: "catalog_request_failed",
            properties: { query_kind, reason },
          })
      },
    )
  }, [filter, key, query, requestCursor, requestId])

  const loaded = loadedKey === key ? page : undefined
  const nextCursor = loaded?.nextCursor
  const results = loaded?.results ?? NO_RESULTS
  // A retry renders once before its request starts, and that must not look like an empty answer.
  const busy = !failed && (loading || loaded === undefined)
  return {
    summary: summarizeResults({
      failed,
      loading: busy,
      shown: results.length,
      total: loaded?.total ?? 0,
    }),
    sortBasis: loaded?.sortBasis,
    sortOrigin: loaded?.sortOrigin,
    results,
    loading: busy,
    failed,
    loadMore: nextCursor ? () => setCursor({ key, value: nextCursor }) : undefined,
    retry: () => {
      setCursor(undefined)
      setRetry((value) => value + 1)
    },
    regions,
    regionsStatus,
    retryRegions: () => setRetry((value) => value + 1),
  }
}

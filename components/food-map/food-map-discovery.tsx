"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { captureProductAnalytics, getProductAnalyticsOptOut } from "../../lib/analytics/browser"
import type { DiscoveryPlaceDto, DiscoveryRegionDto } from "../../lib/discovery/dto"
import { type DiscoveryFilter, markerIconForMenus } from "../../lib/discovery/menu-selection"
import { AnalyticsSettings } from "../analytics/analytics-settings"
import { ApplicationMasthead } from "../ui/application-masthead"
import { Icon } from "../ui/health-map-icons"
import { FoodMapAreaRecovery } from "./food-map-area-recovery"
import { FoodMapControls } from "./food-map-controls"
import { FoodMapDetail } from "./food-map-detail"
import styles from "./food-map-discovery.module.css"
import { FoodMapDock } from "./food-map-dock"
import { FoodMapDrawerHandle } from "./food-map-drawer-handle"
import { FoodMapFilters } from "./food-map-filters"
import { FoodMapResults } from "./food-map-results"
import { FoodMapSearchControls } from "./food-map-search-controls"
import { useFoodMapGesture } from "./use-food-map-gesture"
import { useFoodMapLocation } from "./use-food-map-location"
import { useFoodMapQuery } from "./use-food-map-query"
import { compactSheetQuery, useFoodMapSheetMotion } from "./use-food-map-sheet-motion"
import { useFoodMapViewport } from "./use-food-map-viewport"
import { useNaverMapAdapter } from "./use-naver-map-adapter"

const DRAWER_TOGGLE = "[data-testid='food-map-drawer-handle'] button"

type PlaceId = DiscoveryPlaceDto["id"]
type Selection = {
  readonly origin: "list" | "map"
  readonly scrollTop: number
  readonly trigger: Element | null
}

const isVisible = (target: Element | null | undefined): target is HTMLElement =>
  target instanceof HTMLElement &&
  target.isConnected &&
  target.getClientRects().length > 0 &&
  getComputedStyle(target).visibility !== "hidden"

export function FoodMap({ clientId }: { readonly clientId: string | undefined }) {
  const [filter, setFilter] = useState<DiscoveryFilter>("all")
  const [query, setQuery] = useState("")
  const [selectedId, setSelectedId] = useState<PlaceId>()
  const [trayExpanded, setTrayExpanded] = useState(false)
  const [locationRequest, setLocationRequest] = useState(0)
  const [compactMarkers, setCompactMarkers] = useState(false)
  const [recoveryOpen, setRecoveryOpen] = useState(false)
  const [focusRecoveredResults, setFocusRecoveredResults] = useState(false)
  const detailTitle = useRef<HTMLHeadingElement>(null)
  const recoveryHeading = useRef<HTMLHeadingElement>(null)
  const resultsHeading = useRef<HTMLHeadingElement>(null)
  const resultsScroll = useRef<HTMLDivElement>(null)
  const mapViewCaptured = useRef(false)
  const pendingRecovery = useRef<string>(undefined)
  const selection = useRef<Selection>({ origin: "map", scrollTop: 0, trigger: null })
  const pendingReturn = useRef<Selection & { placeId: PlaceId; queryKey: string }>(undefined)

  const captureMapView = useCallback(() => {
    if (mapViewCaptured.current || getProductAnalyticsOptOut()) return
    mapViewCaptured.current = true
    captureProductAnalytics({ event: "map_viewed", properties: { source: "direct" } })
  }, [])
  useEffect(captureMapView, [captureMapView])
  useEffect(() => {
    const phone = window.matchMedia("(max-width: 767px)")
    const update = () => setCompactMarkers(phone.matches)
    update()
    phone.addEventListener("change", update)
    return () => phone.removeEventListener("change", update)
  }, [])

  const expireLocationFailure = useCallback(() => setLocationRequest(0), [])
  const location = useFoodMapLocation()
  const viewport = useFoodMapViewport(location.point)
  const catalog = useFoodMapQuery({
    bounds: viewport.bounds,
    region: viewport.region,
    query,
    filter,
  })
  const queryKey = JSON.stringify([query, filter, viewport.region, viewport.bounds])
  const empty = !catalog.loading && !catalog.failed && catalog.total === 0
  const outsideRegions = catalog.regions?.regions ?? []
  const outsideCount = empty ? catalog.regions?.total : undefined
  const emptyHint = query.trim()
    ? "검색어를 바꿔보세요."
    : filter !== "all"
      ? "필터를 바꿔보세요."
      : "지도를 옮겨보세요."
  useEffect(() => {
    if (empty) setTrayExpanded(false)
  }, [empty])

  const selectedResult = catalog.results.find((result) => result.place.id === selectedId)
  const selectedPlace = selectedResult?.place
  const sheet = useFoodMapSheetMotion({
    expanded: trayExpanded,
    onExpandedChange: (expanded) => {
      if (expanded && !trayExpanded && selectedPlace === undefined)
        captureProductAnalytics({ event: "result_list_opened", properties: {} })
      setTrayExpanded(expanded)
    },
    selectedId: selectedPlace?.id,
  })
  const openPlace = useCallback(
    (placeId: PlaceId, origin: Selection["origin"], trigger = document.activeElement): void => {
      viewport.interact()
      const scrollTop = origin === "list" ? (resultsScroll.current?.scrollTop ?? 0) : 0
      selection.current = { origin, scrollTop, trigger }
      setTrayExpanded(false)
      setSelectedId(placeId)
      captureProductAnalytics({
        event: "place_opened",
        properties: { place_id: placeId, source: origin },
      })
    },
    [viewport.interact],
  )
  const closePlace = useCallback((): void => {
    if (selectedId !== undefined)
      pendingReturn.current = { ...selection.current, placeId: selectedId, queryKey }
    setSelectedId(undefined)
    setTrayExpanded(selection.current.origin === "list")
  }, [queryKey, selectedId])

  const markers = useMemo(
    () =>
      catalog.results.map(({ place, menus }) => {
        const selected = place.id === selectedId
        return {
          compactIcon: compactMarkers,
          id: place.id,
          iconUrl: markerIconForMenus(menus, selected, filter, place.brandId),
          label: place.name,
          latitude: place.latitude,
          longitude: place.longitude,
          onSelect: () => openPlace(place.id, "map"),
          zIndex: selected ? 1000 : undefined,
        }
      }),
    [catalog.results, compactMarkers, filter, openPlace, selectedId],
  )
  const map = useNaverMapAdapter({
    clientId,
    markers,
    onViewportChanged: viewport.onViewportChanged,
    view: viewport.view,
  })
  const mapGesture = useFoodMapGesture({
    interact: viewport.interact,
    move: () => {
      viewport.markUserMovement()
      setTrayExpanded(false)
    },
  })

  useEffect(() => {
    if (
      pendingRecovery.current === undefined ||
      pendingRecovery.current !== viewport.region ||
      catalog.loading ||
      catalog.failed
    )
      return
    pendingRecovery.current = undefined
    const mapRect = map.containerRef.current?.getBoundingClientRect()
    const panelRect = sheet.panelRef.current?.getBoundingClientRect()
    const panelOverlap =
      mapRect && panelRect && window.matchMedia(compactSheetQuery).matches
        ? Math.min(mapRect.height, panelRect.height)
        : 0
    if (catalog.results.length > 0 && map.state === "ready")
      map.adapterRef.current?.fitBounds(
        catalog.results.map((result) => result.place),
        { top: 24, right: 24, bottom: Math.max(24, panelOverlap + 12), left: 24 },
      )
    setTrayExpanded(true)
    setFocusRecoveredResults(true)
  }, [
    catalog.failed,
    catalog.loading,
    catalog.results,
    map.adapterRef,
    map.containerRef,
    map.state,
    sheet.panelRef,
    viewport.region,
  ])
  useEffect(() => {
    if (!focusRecoveredResults || !trayExpanded) return
    const timer = window.setTimeout(() => {
      const target = window.matchMedia(compactSheetQuery).matches
        ? document.querySelector<HTMLElement>(DRAWER_TOGGLE)
        : resultsHeading.current
      target?.focus({ preventScroll: true })
      setFocusRecoveredResults(false)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [focusRecoveredResults, trayExpanded])

  const selectRecoveryRegion = (region: DiscoveryRegionDto): void => {
    pendingRecovery.current = region.id
    setRecoveryOpen(false)
    viewport.chooseRegion(region.id, region.bounds)
    setSelectedId(undefined)
  }
  const openOutsideResults = (): void => {
    const [onlyRegion, ...others] = outsideRegions
    if (onlyRegion && others.length === 0) {
      selectRecoveryRegion(onlyRegion)
      return
    }
    setRecoveryOpen(true)
    setTrayExpanded(true)
    window.requestAnimationFrame(() => recoveryHeading.current?.focus({ preventScroll: true }))
  }
  const leaveCurrentResults = (): void => {
    viewport.interact()
    setSelectedId(undefined)
    setRecoveryOpen(false)
    pendingRecovery.current = undefined
  }
  const changeQuery = (value: string): void => {
    leaveCurrentResults()
    setQuery(value)
    setTrayExpanded(true)
  }
  const changeFilter = (value: DiscoveryFilter): void => {
    leaveCurrentResults()
    setFilter(value)
    captureProductAnalytics({ event: "filter_selected", properties: { tag: value } })
  }

  useEffect(() => {
    if (selectedPlace !== undefined) detailTitle.current?.focus({ preventScroll: true })
  }, [selectedPlace])
  useEffect(() => {
    if (selectedPlace === undefined) return
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return
      event.preventDefault()
      closePlace()
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [closePlace, selectedPlace])
  useEffect(() => {
    if (selectedPlace !== undefined || pendingReturn.current === undefined) return
    const { origin, placeId, scrollTop, trigger, ...returned } = pendingReturn.current
    pendingReturn.current = undefined
    let frame = window.requestAnimationFrame(() => {
      const target =
        origin === "list"
          ? document.querySelector(`[data-food-map-place-id="${CSS.escape(placeId)}"]`)
          : trigger
      const visibleTarget = isVisible(target)
        ? target
        : document.querySelector<HTMLElement>(DRAWER_TOGGLE)
      visibleTarget?.focus({ preventScroll: true })
      if (origin === "list" && returned.queryKey === queryKey)
        frame = window.requestAnimationFrame(() => {
          if (resultsScroll.current) resultsScroll.current.scrollTop = scrollTop
        })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [queryKey, selectedPlace])

  return (
    <section aria-label="건강식 지도" className={styles["shell"]}>
      <ApplicationMasthead
        action={
          <>
            <AnalyticsSettings onOptIn={captureMapView} />
            <Link className={styles["suggestAction"]} href="/suggest">
              <Icon name="plus" />
              <span>제안하기</span>
            </Link>
          </>
        }
      />
      <div className={styles["exploreHeader"]}>
        <FoodMapSearchControls query={query} onQueryChange={changeQuery} />
        <FoodMapFilters onSelect={changeFilter} selected={filter} />
      </div>
      <div className={styles["workspace"]}>
        <div className={styles["panelStack"]} ref={sheet.stackRef}>
          <FoodMapDock
            emptyHint={empty ? emptyHint : undefined}
            locationFailure={
              locationRequest > 0 && location.status === "unavailable" ? locationRequest : undefined
            }
            onLocationFailureExpire={expireLocationFailure}
            pending={map.state === "ready" && viewport.pending}
            onArea={() => {
              viewport.applyArea()
              captureProductAnalytics({ event: "search_area_applied", properties: {} })
            }}
            outsideCount={outsideCount}
            onOutside={openOutsideResults}
          />
          <section
            ref={sheet.panelRef}
            aria-label="건강식 검색 결과"
            className={styles["panel"]}
            data-expanded={trayExpanded}
            data-selected={selectedPlace !== undefined}
          >
            <FoodMapDrawerHandle
              count={catalog.total}
              loading={catalog.loading}
              expanded={trayExpanded}
              toggleProps={sheet.toggleProps}
              onClose={closePlace}
              selectedName={selectedPlace?.name}
              selectedStoreOnly={selectedPlace?.listingKind === "store_only"}
            />
            <div className={styles["panelContent"]} id="food-map-panel-content">
              {selectedResult ? (
                <FoodMapDetail
                  key={selectedResult.place.id}
                  expanded={trayExpanded}
                  onClose={closePlace}
                  result={selectedResult}
                  titleRef={detailTitle}
                />
              ) : (
                <FoodMapResults
                  headingRef={resultsHeading}
                  scrollRef={resultsScroll}
                  sortBasis={catalog.sortBasis}
                  sortOrigin={catalog.sortOrigin}
                  filter={filter}
                  onFilterChange={changeFilter}
                  onClearArea={
                    viewport.bounds || viewport.region
                      ? () => {
                          viewport.chooseRegion("")
                          setSelectedId(undefined)
                        }
                      : undefined
                  }
                  onQueryChange={changeQuery}
                  onSelect={(placeId, trigger) => openPlace(placeId, "list", trigger)}
                  total={catalog.total}
                  loading={catalog.loading}
                  failed={catalog.failed}
                  onRetry={catalog.retry}
                  onLoadMore={catalog.loadMore}
                  results={catalog.results}
                  query={query}
                  recovery={
                    empty && (recoveryOpen || catalog.regionsStatus !== "ready") ? (
                      <FoodMapAreaRecovery
                        headingRef={recoveryHeading}
                        onRetry={catalog.retryRegions}
                        onSelect={selectRecoveryRegion}
                        regions={outsideRegions}
                        status={catalog.regionsStatus}
                      />
                    ) : undefined
                  }
                />
              )}
            </div>
          </section>
        </div>
        <div
          className={styles["map"]}
          data-adapter-state={map.state}
          data-testid="food-map-stage"
          {...mapGesture}
        >
          <div
            aria-label="NAVER 건강식 지도"
            className={styles["sdkMap"]}
            data-testid="food-map-naver-map"
            ref={map.containerRef}
            role="application"
          />
          <FoodMapControls
            state={map.state}
            onRetry={map.load}
            locating={location.status === "requesting"}
            onLocate={() => {
              setLocationRequest((attempt) => attempt + 1)
              viewport.requestLocation()
              location.request()
              setSelectedId(undefined)
              setTrayExpanded(false)
            }}
          />
        </div>
      </div>
    </section>
  )
}

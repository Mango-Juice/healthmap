"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { captureProductAnalytics, getProductAnalyticsOptOut } from "../../lib/analytics/browser"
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
import { FoodMapNoMatches } from "./food-map-no-matches"
import { FoodMapResults } from "./food-map-results"
import { FoodMapSearchControls } from "./food-map-search-controls"
import { useAreaRecovery } from "./use-area-recovery"
import { useFoodMapGesture } from "./use-food-map-gesture"
import { useFoodMapLocation } from "./use-food-map-location"
import { useFoodMapQuery } from "./use-food-map-query"
import { useFoodMapSheetMotion } from "./use-food-map-sheet-motion"
import { useFoodMapViewport } from "./use-food-map-viewport"
import { useMediaQuery } from "./use-media-query"
import { useNaverMapAdapter } from "./use-naver-map-adapter"
import { usePlaceSelection } from "./use-place-selection"

export function FoodMap({ clientId }: { readonly clientId: string | undefined }) {
  const [filter, setFilter] = useState<DiscoveryFilter>("all")
  const [query, setQuery] = useState("")
  const [trayExpanded, setTrayExpanded] = useState(false)
  const [locationRequest, setLocationRequest] = useState(0)
  const compactMarkers = useMediaQuery("(max-width: 767px)")
  const resultsScroll = useRef<HTMLElement>(null)
  const mapViewCaptured = useRef(false)

  const captureMapView = useCallback(() => {
    if (mapViewCaptured.current || getProductAnalyticsOptOut()) return
    mapViewCaptured.current = true
    captureProductAnalytics({ event: "map_viewed", properties: { source: "direct" } })
  }, [])
  useEffect(captureMapView, [captureMapView])

  const location = useFoodMapLocation()
  const viewport = useFoodMapViewport(location.point)
  const { bounds, region } = viewport
  const catalog = useFoodMapQuery({ bounds, region, query, filter })
  const empty = !catalog.loading && !catalog.failed && catalog.total === 0
  useEffect(() => {
    if (empty) setTrayExpanded(false)
  }, [empty])

  const selection = usePlaceSelection({
    onOpen: viewport.interact,
    queryKey: JSON.stringify([query, filter, region, bounds]),
    results: catalog.results,
    resultsScroll,
    setTrayExpanded,
  })
  const { selected, selectedId, open: openPlace } = selection
  const sheet = useFoodMapSheetMotion({
    expanded: trayExpanded,
    onExpandedChange: (expanded) => {
      if (expanded && !trayExpanded && selected === undefined)
        captureProductAnalytics({ event: "result_list_opened", properties: {} })
      setTrayExpanded(expanded)
    },
    selectedId: selected?.place.id,
  })

  const markers = useMemo(
    () =>
      catalog.results.map(({ place, menus }) => {
        const isSelected = place.id === selectedId
        return {
          compactIcon: compactMarkers,
          id: place.id,
          iconUrl: markerIconForMenus(menus, isSelected, filter, place.brandId),
          label: place.name,
          latitude: place.latitude,
          longitude: place.longitude,
          onSelect: () => openPlace(place.id, "map"),
          zIndex: isSelected ? 1000 : undefined,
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
  const outsideRegions = catalog.regions?.regions ?? []
  const recovery = useAreaRecovery({
    chooseRegion: viewport.chooseRegion,
    clearSelection: selection.clear,
    fitPlaces: map.fitPlaces,
    panelRef: sheet.panelRef,
    region,
    results: catalog.loading || catalog.failed ? undefined : catalog.results,
    outsideRegions,
    setTrayExpanded,
    trayExpanded,
  })

  const leaveCurrentResults = (): void => {
    viewport.interact()
    selection.clear()
    recovery.cancel()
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
  const searchWholeCountry = (): void => {
    viewport.chooseRegion("")
    selection.clear()
  }
  const searchVisibleArea = (): void => {
    viewport.applyArea()
    captureProductAnalytics({ event: "search_area_applied", properties: {} })
  }
  const locateVisitor = (): void => {
    setLocationRequest((attempt) => attempt + 1)
    viewport.requestLocation()
    location.request()
    selection.clear()
    setTrayExpanded(false)
  }
  const expireLocationFailure = useCallback(() => setLocationRequest(0), [])
  const emptyHint = query.trim()
    ? "검색어를 바꿔보세요."
    : filter !== "all"
      ? "필터를 바꿔보세요."
      : "지도를 옮겨보세요."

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
      <div
        className={styles["workspace"]}
        // Showing a card or focusing one must not scroll the map away: see the workspace styles.
        onScroll={(event) => {
          event.currentTarget.scrollTop = 0
        }}
      >
        <div className={styles["panelStack"]} ref={sheet.stackRef}>
          <FoodMapDock
            emptyHint={empty ? emptyHint : undefined}
            locationFailure={
              locationRequest > 0 && location.status === "unavailable" ? locationRequest : undefined
            }
            onLocationFailureExpire={expireLocationFailure}
            pending={map.state === "ready" && viewport.pending}
            onArea={searchVisibleArea}
            outsideCount={empty ? catalog.regions?.total : undefined}
            onOutside={recovery.showOutsideResults}
          />
          <section
            ref={sheet.panelRef}
            aria-label="건강식 검색 결과"
            className={styles["panel"]}
            data-expanded={trayExpanded}
            data-selected={selected !== undefined}
          >
            <FoodMapDrawerHandle
              count={catalog.total}
              loading={catalog.loading}
              expanded={trayExpanded}
              toggleProps={sheet.toggleProps}
              onClose={selection.close}
              selectedName={selected?.place.name}
              selectedStoreOnly={selected?.place.listingKind === "store_only"}
            />
            <div className={styles["panelContent"]} id="food-map-panel-content">
              {selected ? (
                <FoodMapDetail
                  key={selected.place.id}
                  expanded={trayExpanded}
                  onClose={selection.close}
                  result={selected}
                  titleRef={selection.titleRef}
                />
              ) : (
                <FoodMapResults
                  headingRef={recovery.resultsHeading}
                  scrollRef={resultsScroll}
                  sortBasis={catalog.sortBasis}
                  sortOrigin={catalog.sortOrigin}
                  onSelect={(placeId, trigger) => openPlace(placeId, "list", trigger)}
                  total={catalog.total}
                  loading={catalog.loading}
                  failed={catalog.failed}
                  onRetry={catalog.retry}
                  onLoadMore={catalog.loadMore}
                  results={catalog.results}
                  whenEmpty={
                    empty && (recovery.choosing || catalog.regionsStatus !== "ready") ? (
                      <FoodMapAreaRecovery
                        headingRef={recovery.regionsHeading}
                        onRetry={catalog.retryRegions}
                        onSelect={recovery.selectRegion}
                        regions={outsideRegions}
                        status={catalog.regionsStatus}
                      />
                    ) : (
                      <FoodMapNoMatches
                        onClearArea={bounds || region ? searchWholeCountry : undefined}
                        onClearFilter={filter === "all" ? undefined : () => changeFilter("all")}
                        onClearQuery={query ? () => changeQuery("") : undefined}
                      />
                    )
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
            onRetry={map.retry}
            locating={location.status === "requesting"}
            onLocate={locateVisitor}
          />
        </div>
      </div>
    </section>
  )
}

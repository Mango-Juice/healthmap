"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { captureProductAnalytics, getProductAnalyticsOptOut } from "../../lib/analytics/browser"
import { type DiscoveryFilter, markerIconForMenus } from "../../lib/discovery/menu-selection"
import { AnalyticsSettings } from "../analytics/analytics-settings"
import { useAnalyticsConsent } from "../analytics/use-analytics-consent"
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
import { compactSheetQuery, useFoodMapSheetMotion } from "./use-food-map-sheet-motion"
import { useFoodMapViewport } from "./use-food-map-viewport"
import { useMediaQuery } from "./use-media-query"
import { useNaverMapAdapter } from "./use-naver-map-adapter"
import { usePlaceSelection } from "./use-place-selection"
import { useRevealSelectedPlace } from "./use-reveal-selected-place"

/** Too short to hold the consent card above the sheet, so there it floats over both. */
const shortSheetQuery = `${compactSheetQuery} and (max-height: 449px)`

/** Shown only after the visitor asked for their location. */
const LOCATION_NOTICES = {
  available: undefined,
  denied: "위치 권한이 꺼져 있어요. 브라우저 설정에서 허용하거나 지도를 옮겨 찾아보세요.",
  requesting: undefined,
  unavailable: "위치를 확인하지 못했어요. ‘내 위치’를 다시 누르거나 지도를 옮겨 찾아보세요.",
} as const

export function FoodMap({ clientId }: { readonly clientId: string | undefined }) {
  const [filter, setFilter] = useState<DiscoveryFilter>("all")
  const [query, setQuery] = useState("")
  const [trayExpanded, setTrayExpanded] = useState(false)
  const [locationAsked, setLocationAsked] = useState(false)
  const [consentSlot, setConsentSlot] = useState<HTMLDivElement | null>(null)
  const consentFloats = useMediaQuery(shortSheetQuery)
  const compactMarkers = useMediaQuery("(max-width: 767px)")
  const resultsScroll = useRef<HTMLElement>(null)
  const locateButton = useRef<HTMLButtonElement>(null)
  const mapViewCaptured = useRef(false)

  const captureMapView = useCallback(() => {
    if (mapViewCaptured.current || getProductAnalyticsOptOut()) return
    mapViewCaptured.current = true
    captureProductAnalytics({ event: "map_viewed", properties: { source: "direct" } })
  }, [])
  useEffect(captureMapView, [captureMapView])
  const consent = useAnalyticsConsent(captureMapView)

  const location = useFoodMapLocation()
  const viewport = useFoodMapViewport(location.point)
  const { bounds, region } = viewport
  const catalog = useFoodMapQuery({ bounds, region, query, filter })
  const empty = catalog.summary.state === "empty"
  // The ways out of an empty result are in the sheet.
  useEffect(() => {
    if (empty) setTrayExpanded(true)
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
          selected: isSelected,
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
  useRevealSelectedPlace({
    consentOpen: consent.unanswered,
    forgetAppMoves: viewport.forgetAppMoves,
    mapReady: map.state === "ready",
    readCover: sheet.readCover,
    revealPlace: map.revealPlace,
    selected: selected?.place,
    selectedId,
    shiftRequestedView: viewport.shiftRequestedView,
  })
  const mapGesture = useFoodMapGesture({
    collapseSheet: () => setTrayExpanded(false),
    interact: viewport.interact,
    markUserMovement: viewport.markUserMovement,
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
    setLocationAsked(true)
    viewport.requestLocation()
    location.request()
    selection.clear()
    setTrayExpanded(false)
  }
  const closeLocationNotice = (): void => {
    setLocationAsked(false)
    locateButton.current?.focus({ preventScroll: true })
  }

  return (
    <section aria-label="건강식 지도" className={styles["shell"]}>
      <ApplicationMasthead
        action={
          <>
            <AnalyticsSettings
              bannerSlot={consentFloats ? null : consentSlot}
              preference={consent}
            />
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
          <div className={styles["mapCards"]} ref={sheet.cardsRef}>
            <FoodMapDock
              notice={locationAsked ? LOCATION_NOTICES[location.status] : undefined}
              onCloseNotice={closeLocationNotice}
              pending={map.state === "ready" && viewport.pending}
              onArea={searchVisibleArea}
              outsideCount={empty ? catalog.regions?.total : undefined}
              onOutside={recovery.showOutsideResults}
            />
            <div className={styles["consentSlot"]} ref={setConsentSlot} />
          </div>
          <section
            ref={sheet.panelRef}
            aria-label="건강식 검색 결과"
            className={styles["panel"]}
            data-expanded={trayExpanded}
            data-selected={selected !== undefined}
          >
            <FoodMapDrawerHandle
              summary={catalog.summary}
              loading={catalog.loading}
              expanded={trayExpanded}
              toggleProps={sheet.toggleProps}
              onClose={selection.close}
              onRetry={catalog.retry}
              selectedName={selected?.place.name}
              selectedStoreOnly={selected?.place.listingKind === "store_only"}
            />
            <div className={styles["panelContent"]} id="food-map-panel-content">
              {selected ? (
                <FoodMapDetail
                  key={selected.place.id}
                  expanded={trayExpanded}
                  filtered={query.trim() !== "" || filter !== "all"}
                  onClose={selection.close}
                  result={selected}
                  titleRef={selection.titleRef}
                />
              ) : (
                <FoodMapResults
                  focusResults={recovery.focusResults}
                  headingRef={recovery.resultsHeading}
                  scrollRef={resultsScroll}
                  sortBasis={catalog.sortBasis}
                  sortOrigin={catalog.sortOrigin}
                  onSelect={(placeId, trigger) => openPlace(placeId, "list", trigger)}
                  summary={catalog.summary}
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
            locateRef={locateButton}
            locating={location.status === "requesting"}
            onLocate={locateVisitor}
          />
        </div>
      </div>
    </section>
  )
}

import { type RefObject, useEffect, useRef, useState } from "react"
import type { DiscoveryRegionDto } from "../../lib/discovery/dto"
import { findDrawerToggle } from "./food-map-drawer-handle"
import type { useFoodMapQuery } from "./use-food-map-query"
import { compactSheetQuery } from "./use-food-map-sheet-motion"
import type { useFoodMapViewport } from "./use-food-map-viewport"
import type { useNaverMapAdapter } from "./use-naver-map-adapter"

const MAP_MARGIN = 24
/** Focus moves only after the sheet has finished opening. */
const SHEET_SETTLE_MS = 300

type Properties = {
  readonly catalog: ReturnType<typeof useFoodMapQuery>
  readonly chooseRegion: ReturnType<typeof useFoodMapViewport>["chooseRegion"]
  readonly clearSelection: () => void
  readonly map: ReturnType<typeof useNaverMapAdapter>
  readonly panelRef: RefObject<HTMLElement | null>
  readonly region: string
  readonly setTrayExpanded: (expanded: boolean) => void
  readonly trayExpanded: boolean
}

/** Moves the search to matches outside the visible map, then fits and focuses the new results. */
export function useAreaRecovery({
  catalog,
  chooseRegion,
  clearSelection,
  map: { adapterRef, containerRef, state: mapState },
  panelRef,
  region,
  setTrayExpanded,
  trayExpanded,
}: Properties) {
  const [choosing, setChoosing] = useState(false)
  const [focusResults, setFocusResults] = useState(false)
  const pendingRegion = useRef<string>(undefined)
  const regionsHeading = useRef<HTMLHeadingElement>(null)
  const resultsHeading = useRef<HTMLHeadingElement>(null)
  const { failed, loading, results } = catalog
  const regions = catalog.regions?.regions ?? []

  useEffect(() => {
    const recovered = pendingRegion.current !== undefined && pendingRegion.current === region
    if (!recovered || loading || failed) return
    pendingRegion.current = undefined
    const mapRect = containerRef.current?.getBoundingClientRect()
    const panelRect = panelRef.current?.getBoundingClientRect()
    const panelOverlap =
      mapRect && panelRect && window.matchMedia(compactSheetQuery).matches
        ? Math.min(mapRect.height, panelRect.height)
        : 0
    if (results.length > 0 && mapState === "ready")
      adapterRef.current?.fitBounds(
        results.map((result) => result.place),
        {
          top: MAP_MARGIN,
          right: MAP_MARGIN,
          bottom: Math.max(MAP_MARGIN, panelOverlap + 12),
          left: MAP_MARGIN,
        },
      )
    setTrayExpanded(true)
    setFocusResults(true)
  }, [
    adapterRef,
    containerRef,
    failed,
    loading,
    mapState,
    panelRef,
    region,
    results,
    setTrayExpanded,
  ])
  useEffect(() => {
    if (!focusResults || !trayExpanded) return
    const timer = window.setTimeout(() => {
      const target = window.matchMedia(compactSheetQuery).matches
        ? findDrawerToggle()
        : resultsHeading.current
      target?.focus({ preventScroll: true })
      setFocusResults(false)
    }, SHEET_SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [focusResults, trayExpanded])

  const cancel = (): void => {
    pendingRegion.current = undefined
    setChoosing(false)
  }
  const selectRegion = (next: DiscoveryRegionDto): void => {
    pendingRegion.current = next.id
    setChoosing(false)
    chooseRegion(next.id, next.bounds)
    clearSelection()
  }
  const showOutsideResults = (): void => {
    const [onlyRegion, ...others] = regions
    if (onlyRegion && others.length === 0) {
      selectRegion(onlyRegion)
      return
    }
    setChoosing(true)
    setTrayExpanded(true)
    window.requestAnimationFrame(() => regionsHeading.current?.focus({ preventScroll: true }))
  }

  return {
    cancel,
    choosing,
    regions,
    regionsHeading,
    resultsHeading,
    selectRegion,
    showOutsideResults,
  }
}

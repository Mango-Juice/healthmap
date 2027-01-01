import { type RefObject, useCallback, useEffect, useRef, useState } from "react"
import type { DiscoveryPlaceResultDto, DiscoveryRegionDto } from "../../lib/discovery/dto"
import { findDrawerToggle } from "./food-map-drawer-handle"
import { compactSheetQuery } from "./use-food-map-sheet-motion"
import type { useFoodMapViewport } from "./use-food-map-viewport"
import type { useNaverMapAdapter } from "./use-naver-map-adapter"

/** Focus moves only after the sheet has finished opening. */
const SHEET_SETTLE_MS = 300

type Properties = {
  readonly chooseRegion: ReturnType<typeof useFoodMapViewport>["chooseRegion"]
  readonly clearSelection: () => void
  readonly fitPlaces: ReturnType<typeof useNaverMapAdapter>["fitPlaces"]
  readonly panelRef: RefObject<HTMLElement | null>
  /** The region being searched, and its results once that search has succeeded. */
  readonly region: string
  readonly results: readonly DiscoveryPlaceResultDto[] | undefined
  readonly outsideRegions: readonly DiscoveryRegionDto[]
  readonly setTrayExpanded: (expanded: boolean) => void
  readonly trayExpanded: boolean
}

/** Moves the search to matches outside the visible map, then fits and focuses the new results. */
export function useAreaRecovery({
  chooseRegion,
  clearSelection,
  fitPlaces,
  panelRef,
  region,
  results,
  outsideRegions,
  setTrayExpanded,
  trayExpanded,
}: Properties) {
  const [choosing, setChoosing] = useState(false)
  const [focusPending, setFocusPending] = useState(false)
  const [pendingRegion, setPendingRegion] = useState<string>()
  const regionsHeading = useRef<HTMLHeadingElement>(null)
  const resultsHeading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (pendingRegion === undefined || pendingRegion !== region || results === undefined) return
    setPendingRegion(undefined)
    fitPlaces(
      results.map((result) => result.place),
      panelRef.current,
    )
    setTrayExpanded(true)
    setFocusPending(true)
  }, [fitPlaces, panelRef, pendingRegion, region, results, setTrayExpanded])
  /** The sheet hides the heading, and its toggle carries the count instead. */
  const focusResults = useCallback((): void => {
    const compact = window.matchMedia(compactSheetQuery).matches
    const target = compact ? findDrawerToggle() : resultsHeading.current
    target?.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    if (!focusPending || !trayExpanded) return
    const timer = window.setTimeout(() => {
      focusResults()
      setFocusPending(false)
    }, SHEET_SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [focusPending, focusResults, trayExpanded])

  const cancel = (): void => {
    setPendingRegion(undefined)
    setChoosing(false)
  }
  const selectRegion = (next: DiscoveryRegionDto): void => {
    setPendingRegion(next.id)
    setChoosing(false)
    chooseRegion(next.id, next.bounds)
    clearSelection()
  }
  const showOutsideResults = (): void => {
    const [onlyRegion, ...others] = outsideRegions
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
    focusResults,
    regionsHeading,
    resultsHeading,
    selectRegion,
    showOutsideResults,
  }
}

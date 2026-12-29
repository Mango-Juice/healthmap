import { type RefObject, useCallback, useEffect, useRef, useState } from "react"
import { captureProductAnalytics } from "../../lib/analytics/browser"
import type { DiscoveryPlaceDto, DiscoveryPlaceResultDto } from "../../lib/discovery/dto"
import { findDrawerToggle } from "./food-map-drawer-handle"

type PlaceId = DiscoveryPlaceDto["id"]
type Opening = {
  readonly origin: "list" | "map"
  readonly scrollTop: number
  readonly trigger: Element | null
}

type Properties = {
  readonly onOpen: () => void
  /** Changes whenever the listed places may differ, which makes a saved scroll position stale. */
  readonly queryKey: string
  readonly results: readonly DiscoveryPlaceResultDto[]
  readonly resultsScroll: RefObject<HTMLDivElement | null>
  readonly setTrayExpanded: (expanded: boolean) => void
}

const isVisible = (target: Element | null): target is HTMLElement =>
  target instanceof HTMLElement &&
  target.isConnected &&
  target.getClientRects().length > 0 &&
  getComputedStyle(target).visibility !== "hidden"

/** Opens one place, and on close returns focus and scroll to where the visitor came from. */
export function usePlaceSelection({
  onOpen,
  queryKey,
  results,
  resultsScroll,
  setTrayExpanded,
}: Properties) {
  const [selectedId, setSelectedId] = useState<PlaceId>()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const opening = useRef<Opening>({ origin: "map", scrollTop: 0, trigger: null })
  const pendingReturn = useRef<Opening & { placeId: PlaceId; queryKey: string }>(undefined)
  const selected = results.find((result) => result.place.id === selectedId)
  const place = selected?.place

  const open = useCallback(
    (placeId: PlaceId, origin: Opening["origin"], trigger = document.activeElement): void => {
      onOpen()
      const scrollTop = origin === "list" ? (resultsScroll.current?.scrollTop ?? 0) : 0
      opening.current = { origin, scrollTop, trigger }
      setTrayExpanded(false)
      setSelectedId(placeId)
      captureProductAnalytics({
        event: "place_opened",
        properties: { place_id: placeId, source: origin },
      })
    },
    [onOpen, resultsScroll, setTrayExpanded],
  )
  const close = useCallback((): void => {
    if (selectedId !== undefined)
      pendingReturn.current = { ...opening.current, placeId: selectedId, queryKey }
    setSelectedId(undefined)
    setTrayExpanded(opening.current.origin === "list")
  }, [queryKey, selectedId, setTrayExpanded])

  useEffect(() => {
    if (place !== undefined) titleRef.current?.focus({ preventScroll: true })
  }, [place])
  useEffect(() => {
    if (place === undefined) return
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return
      event.preventDefault()
      close()
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [close, place])
  useEffect(() => {
    if (place !== undefined || pendingReturn.current === undefined) return
    const { origin, placeId, scrollTop, trigger, ...returned } = pendingReturn.current
    pendingReturn.current = undefined
    let frame = window.requestAnimationFrame(() => {
      const target =
        origin === "list"
          ? document.querySelector(`[data-food-map-place-id="${CSS.escape(placeId)}"]`)
          : trigger
      const visibleTarget = isVisible(target) ? target : findDrawerToggle()
      visibleTarget?.focus({ preventScroll: true })
      if (origin === "list" && returned.queryKey === queryKey)
        frame = window.requestAnimationFrame(() => {
          if (resultsScroll.current) resultsScroll.current.scrollTop = scrollTop
        })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [place, queryKey, resultsScroll])

  const clear = useCallback(() => setSelectedId(undefined), [])
  return { clear, close, open, selected, selectedId, titleRef }
}

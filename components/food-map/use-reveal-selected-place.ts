import { useEffect, useEffectEvent } from "react"
import type { DiscoveryPlaceDto } from "../../lib/discovery/dto"
import type { useFoodMapSheetMotion } from "./use-food-map-sheet-motion"
import type { useFoodMapViewport } from "./use-food-map-viewport"
import type { useNaverMapAdapter } from "./use-naver-map-adapter"

type Properties = {
  readonly consentOpen: boolean
  readonly forgetAppMoves: ReturnType<typeof useFoodMapViewport>["forgetAppMoves"]
  readonly mapReady: boolean
  readonly readCover: ReturnType<typeof useFoodMapSheetMotion>["readCover"]
  readonly revealPlace: ReturnType<typeof useNaverMapAdapter>["revealPlace"]
  readonly selected: DiscoveryPlaceDto | undefined
  /** Stays the same while the results reload, so a reload never moves the map. */
  readonly selectedId: DiscoveryPlaceDto["id"] | undefined
  readonly shiftRequestedView: ReturnType<typeof useFoodMapViewport>["shiftRequestedView"]
}

/**
 * Moves the map only when a card hides the selected pin: once per selection, and once more after
 * the consent card has gone.
 */
export function useRevealSelectedPlace({
  consentOpen,
  forgetAppMoves,
  mapReady,
  readCover,
  revealPlace,
  selected,
  selectedId,
  shiftRequestedView,
}: Properties) {
  const reveal = useEffectEvent(() => {
    const cover = readCover()
    const moved = selected && cover && revealPlace(selected, cover)
    if (moved) shiftRequestedView(moved)
  })
  const forgetMoves = useEffectEvent(forgetAppMoves)
  useEffect(() => {
    if (!mapReady) forgetMoves()
    else if (selectedId !== undefined) reveal()
  }, [mapReady, selectedId])
  // On a small screen the consent card can leave no room for the pin until it is answered.
  useEffect(() => {
    if (!consentOpen) reveal()
  }, [consentOpen])
}

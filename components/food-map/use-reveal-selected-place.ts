import { useEffect, useEffectEvent } from "react"
import type { DiscoveryPlaceDto } from "../../lib/discovery/dto"
import type { useFoodMapSheetMotion } from "./use-food-map-sheet-motion"
import type { useFoodMapViewport } from "./use-food-map-viewport"
import type { useNaverMapAdapter } from "./use-naver-map-adapter"

type Properties = {
  readonly allowMove: ReturnType<typeof useFoodMapViewport>["allowMove"]
  readonly consentOpen: boolean
  readonly mapReady: boolean
  readonly readCover: ReturnType<typeof useFoodMapSheetMotion>["readCover"]
  readonly revealPlace: ReturnType<typeof useNaverMapAdapter>["revealPlace"]
  readonly selected: DiscoveryPlaceDto | undefined
  /** Stays the same while the results reload, so a reload never moves the map. */
  readonly selectedId: DiscoveryPlaceDto["id"] | undefined
}

/** Moves the map once per selection, and only when a card hides the selected pin. */
export function useRevealSelectedPlace({
  allowMove,
  consentOpen,
  mapReady,
  readCover,
  revealPlace,
  selected,
  selectedId,
}: Properties) {
  const reveal = useEffectEvent(() => {
    const cover = readCover()
    const moved = selected && cover && revealPlace(selected, cover)
    if (moved) allowMove(moved)
  })
  useEffect(() => {
    if (mapReady && selectedId !== undefined) reveal()
  }, [mapReady, selectedId])
  // On a small screen the consent card can leave no room for the pin until it is answered.
  useEffect(() => {
    if (!consentOpen) reveal()
  }, [consentOpen])
}

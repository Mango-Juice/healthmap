import { useCallback, useEffect, useRef, useState } from "react"
import type { GeoPoint, MapView } from "../../lib/domain/geo"
import {
  cancelNaverMapsLoad,
  createNaverMapAdapter,
  loadNaverMaps,
  type MapAdapter,
  type MapAdapterState,
  type MapCover,
  type MapViewportSnapshot,
  subscribeToNaverMapsAuthFailure,
} from "../../lib/map/adapter"
import type { MapMarkerSpec } from "../../lib/map/marker-registry"
import { compactSheetQuery } from "./use-food-map-sheet-motion"

const READINESS_TIMEOUT_MS = 10_000
const FIT_MARGIN = 24

type Properties = {
  readonly clientId: string | undefined
  readonly markers: readonly MapMarkerSpec[]
  readonly onViewportChanged: (snapshot: MapViewportSnapshot) => void
  readonly view: MapView
}

export function useNaverMapAdapter({ clientId, markers, onViewportChanged, view }: Properties) {
  const [state, setState] = useState<MapAdapterState>(clientId ? "loading" : "error")
  const containerRef = useRef<HTMLDivElement>(null)
  const adapterRef = useRef<MapAdapter>(undefined)
  const viewRef = useRef(view)
  const stopRef = useRef<() => void>(undefined)

  const load = useCallback((): void => {
    stopRef.current?.()
    const container = containerRef.current
    if (!clientId || !container) return
    // False once this attempt has failed or been replaced, so a late SDK callback changes nothing.
    let active = true
    let readinessTimer: number | undefined
    const release = (nativeListenersAreValid = true): void => {
      window.clearTimeout(readinessTimer)
      const adapter = adapterRef.current
      adapterRef.current = undefined
      adapter?.destroy(nativeListenersAreValid)
      container.replaceChildren()
      cancelNaverMapsLoad()
    }
    const fail = (nativeListenersAreValid = true): void => {
      active = false
      // First, because cleaning up after a failed SDK can throw.
      setState("error")
      try {
        release(nativeListenersAreValid)
      } finally {
        // A failed SDK leaves unusable globals behind, so a retry must load it again.
        delete window.naver
      }
    }
    // Stays subscribed after a failure: a cancelled script can still run, fail, and leave globals.
    const unsubscribe = subscribeToNaverMapsAuthFailure(() => fail(false))
    stopRef.current = () => {
      active = false
      unsubscribe()
      release()
    }
    setState("loading")
    const onReady = () => {
      if (!active) return
      window.clearTimeout(readinessTimer)
      setState("ready")
    }
    loadNaverMaps(clientId)
      .then((maps) => {
        if (!active) return
        readinessTimer = window.setTimeout(fail, READINESS_TIMEOUT_MS)
        adapterRef.current = createNaverMapAdapter(
          maps,
          container,
          viewRef.current,
          onReady,
          onViewportChanged,
        )
      })
      .catch(() => {
        if (active) fail()
      })
  }, [clientId, onViewportChanged])

  const retry = useCallback((): void => {
    // A cancelled script can run after the failure and put its unusable globals back.
    delete window.naver
    load()
  }, [load])

  useEffect(() => {
    viewRef.current = view
  }, [view])
  useEffect(() => {
    load()
    return () => stopRef.current?.()
  }, [load])
  useEffect(() => {
    if (state === "ready") adapterRef.current?.recenter(view)
  }, [state, view])
  useEffect(() => {
    if (state === "ready") adapterRef.current?.syncMarkers(markers)
  }, [markers, state])

  /** Shows every place within the part of the map that the sheet leaves uncovered. */
  const fitPlaces = useCallback(
    (places: readonly GeoPoint[], sheet: Element | null): void => {
      const map = containerRef.current
      if (state !== "ready" || !map || places.length === 0) return
      const covered =
        sheet && window.matchMedia(compactSheetQuery).matches
          ? Math.min(map.getBoundingClientRect().height, sheet.getBoundingClientRect().height)
          : 0
      adapterRef.current?.fitBounds(places, {
        top: FIT_MARGIN,
        right: FIT_MARGIN,
        bottom: Math.max(FIT_MARGIN, covered + FIT_MARGIN / 2),
        left: FIT_MARGIN,
      })
    },
    [state],
  )

  /** Shows a selected place that the cards hide, and returns how far the map moves for it. */
  const revealPlace = (place: GeoPoint, cover: MapCover): GeoPoint | undefined =>
    state === "ready"
      ? adapterRef.current?.reveal(
          place,
          cover,
          !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        )
      : undefined

  return { containerRef, fitPlaces, revealPlace, retry, state }
}

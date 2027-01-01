import type { GeoPoint, MapView, ViewportBounds } from "../domain/geo"
import { createMarkerRegistry, type MapMarkerSpec, SELECTED_PIN_HEIGHT } from "./marker-registry"

export type MapAdapterState = "loading" | "ready" | "error"

type NaverLatLng = { readonly lat: () => number; readonly lng: () => number }
type NaverListener = object
type NaverPoint = { readonly x: number; readonly y: number }
type NaverSdkPoint = NaverPoint & { readonly clone: () => NaverSdkPoint }
type NaverKeyEvent = { readonly keyboardEvent: KeyboardEvent }
type NaverMarkerIcon =
  | string
  | {
      readonly anchor: NaverPoint
      readonly content: HTMLElement
      readonly size: { readonly height: number; readonly width: number }
    }
type FitBoundsMargin = {
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly left: number
}
export type NaverMap = {
  readonly destroy: () => void
  readonly fitBounds: (
    bounds: readonly NaverLatLng[],
    options: FitBoundsMargin & { readonly maxZoom: number },
  ) => void
  readonly getBounds: () => { readonly getNE: () => NaverLatLng; readonly getSW: () => NaverLatLng }
  readonly getCenter: () => NaverLatLng
  /** Offsets count pixels from a fixed origin, so only their differences place things on screen. */
  readonly getProjection: () => {
    readonly fromCoordToOffset: (point: NaverLatLng) => NaverPoint
    /** Throws for a plain object, so this needs a point that the SDK made. */
    readonly fromOffsetToCoord: (offset: NaverSdkPoint) => NaverLatLng
  }
  readonly getSize: () => { readonly height: number; readonly width: number }
  readonly getZoom: () => number
  readonly panTo: (point: NaverLatLng, transition: { readonly duration: number }) => void
  readonly setCenter: (point: NaverLatLng) => void
  readonly setZoom: (zoom: number, animated?: boolean) => void
}
export type NaverMarker = {
  readonly setMap: (map: NaverMap | null) => void
  readonly setOptions: (options: {
    readonly icon?: NaverMarkerIcon
    readonly position?: NaverLatLng
    readonly title?: string
    readonly zIndex?: number
  }) => void
}
export type NaverMapsApi = {
  readonly Event: {
    readonly addListener: (
      target: object,
      name: string,
      listener: (event: NaverKeyEvent) => void,
    ) => NaverListener
    readonly removeListener: (listener: NaverListener) => void
  }
  readonly LatLng: new (latitude: number, longitude: number) => NaverLatLng
  readonly Map: new (
    container: HTMLElement,
    options: {
      readonly center: NaverLatLng
      readonly keyboardShortcuts: boolean
      readonly zoom: number
      readonly zoomControl: boolean
      readonly zoomControlOptions: { readonly style: number }
    },
  ) => NaverMap
  readonly Marker: new (options: {
    readonly clickable: boolean
    readonly icon: NaverMarkerIcon
    readonly map: NaverMap
    readonly position: NaverLatLng
    readonly title: string
    readonly zIndex?: number
  }) => NaverMarker
  readonly Point: new (x: number, y: number) => NaverSdkPoint
  readonly ZoomControlStyle: { readonly SMALL: number }
}

declare global {
  interface Window {
    naver?: { readonly maps?: NaverMapsApi }
    navermap_authFailure?: (() => void) | undefined
  }
}

export type MapViewportSnapshot = { readonly bounds: ViewportBounds; readonly view: MapView }

/** Heights in pixels from the top of the map. */
export type MapCover = {
  /** Where the cards that hide the lower map begin. */
  readonly top: number
  /** Where the buttons above those cards begin, or the cards themselves without any. */
  readonly clearTop: number
}

/** Together with one of these, a key belongs to the browser or the system. */
export const hasCommandKey = ({
  altKey,
  ctrlKey,
  metaKey,
}: Pick<KeyboardEvent, "altKey" | "ctrlKey" | "metaKey">): boolean => altKey || ctrlKey || metaKey

const ZOOM_STEPS: Readonly<Record<string, number>> = { "+": 1, "=": 1, "-": -1 }
const REVEAL_GAP = 12
const REVEAL_DURATION_MS = 240

let pendingLoad: Promise<NaverMapsApi> | undefined

const findSdkScript = () =>
  document.querySelector<HTMLScriptElement>('script[data-health-map-sdk="naver"]')

export const cancelNaverMapsLoad = (): void => {
  pendingLoad = undefined
  findSdkScript()?.remove()
}

export const loadNaverMaps = (clientId: string): Promise<NaverMapsApi> => {
  if (window.naver?.maps) return Promise.resolve(window.naver.maps)
  if (pendingLoad) return pendingLoad
  findSdkScript()?.remove()
  const script = document.createElement("script")
  script.dataset["healthMapSdk"] = "naver"
  script.src = `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(clientId)}`
  script.async = true
  const load = new Promise<NaverMapsApi>((resolve, reject) => {
    const fail = () => {
      if (pendingLoad !== load) return
      cancelNaverMapsLoad()
      reject(new Error("NAVER Maps SDK failed to load"))
    }
    script.addEventListener("load", () =>
      window.naver?.maps ? resolve(window.naver.maps) : fail(),
    )
    script.addEventListener("error", fail)
  })
  pendingLoad = load
  document.head.append(script)
  return load
}

const toGeoPoint = (point: NaverLatLng): GeoPoint => ({
  latitude: point.lat(),
  longitude: point.lng(),
})

export type MapAdapter = ReturnType<typeof createNaverMapAdapter>

export const createNaverMapAdapter = (
  maps: NaverMapsApi,
  container: HTMLElement,
  view: MapView,
  onReady: () => void,
  onViewportChanged: (snapshot: MapViewportSnapshot) => void,
) => {
  const toLatLng = ({ latitude, longitude }: GeoPoint) => new maps.LatLng(latitude, longitude)
  const map = new maps.Map(container, {
    center: toLatLng(view),
    keyboardShortcuts: true,
    zoom: view.zoom,
    zoomControl: true,
    zoomControlOptions: { style: maps.ZoomControlStyle.SMALL },
  })
  /** Where a running reveal will end. */
  let destination: NaverLatLng | undefined
  const markers = createMarkerRegistry(maps, map)
  const listeners = [
    maps.Event.addListener(map, "idle", () => {
      destination = undefined
      const bounds = map.getBounds()
      onViewportChanged({
        bounds: { northEast: toGeoPoint(bounds.getNE()), southWest: toGeoPoint(bounds.getSW()) },
        view: { ...toGeoPoint(map.getCenter()), zoom: map.getZoom() },
      })
    }),
    maps.Event.addListener(map, "tilesloaded", onReady),
    // The SDK sends keys only while the map has focus, and moves the map by arrow key itself.
    maps.Event.addListener(map, "keydown", ({ keyboardEvent }) => {
      const step = ZOOM_STEPS[keyboardEvent.key]
      if (step === undefined || hasCommandKey(keyboardEvent)) return
      map.setZoom(map.getZoom() + step, true)
    }),
  ]
  const moveAboveCards = (
    place: GeoPoint,
    cover: MapCover,
    animated: boolean,
  ): GeoPoint | undefined => {
    const projection = map.getProjection()
    const size = map.getSize()
    const pin = projection.fromCoordToOffset(toLatLng(place))
    const start = destination ?? map.getCenter()
    const center = projection.fromCoordToOffset(start)
    const x = pin.x - center.x + size.width / 2
    const y = pin.y - center.y + size.height / 2
    const target = cover.clearTop - REVEAL_GAP
    const hidden = y > cover.top && y - SELECTED_PIN_HEIGHT < size.height
    const fits = target >= SELECTED_PIN_HEIGHT
    if (!hidden || !fits || x < 0 || x > size.width) return undefined
    const next = projection.fromOffsetToCoord(new maps.Point(center.x, center.y + y - target))
    destination = next
    if (animated) map.panTo(next, { duration: REVEAL_DURATION_MS })
    else map.setCenter(next)
    return {
      latitude: next.lat() - start.lat(),
      longitude: next.lng() - start.lng(),
    }
  }
  return {
    /** After an authorization failure the SDK can no longer remove its own listeners. */
    destroy: (nativeListenersAreValid = true): void => {
      markers.clear(nativeListenersAreValid)
      if (nativeListenersAreValid) for (const entry of listeners) maps.Event.removeListener(entry)
      map.destroy()
    },
    fitBounds: (points: readonly GeoPoint[], margin: FitBoundsMargin): void =>
      map.fitBounds(points.map(toLatLng), { ...margin, maxZoom: 15 }),
    recenter: (next: MapView): void => {
      map.setCenter(toLatLng(next))
      map.setZoom(next.zoom)
    },
    /**
     * Moves the map up just far enough to show a selected place that the cards hide. Returns how
     * far the center moves, or nothing when the map stays. A failure leaves the map as it is,
     * because the place itself is already open.
     */
    reveal: (place: GeoPoint, cover: MapCover, animated: boolean): GeoPoint | undefined => {
      try {
        return moveAboveCards(place, cover, animated)
      } catch (error) {
        // Only the kind, because an SDK message can hold coordinates.
        console.error("[map] reveal_failed", {
          kind: error instanceof Error ? error.name : "unknown",
        })
        destination = undefined
        return undefined
      }
    },
    syncMarkers: (specs: readonly MapMarkerSpec[]): void => markers.sync(specs),
  }
}

export const subscribeToNaverMapsAuthFailure = (listener: () => void): (() => void) => {
  window.navermap_authFailure = listener
  return () => {
    if (window.navermap_authFailure === listener) delete window.navermap_authFailure
  }
}

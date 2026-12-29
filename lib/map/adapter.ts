import type { GeoPoint, MapView, ViewportBounds } from "../domain/geo"
import { createMarkerRegistry, type MapMarkerSpec } from "./marker-registry"

export type MapAdapterState = "loading" | "ready" | "error"

type NaverLatLng = { readonly lat: () => number; readonly lng: () => number }
type NaverListener = object
type NaverMarkerIcon =
  | string
  | {
      readonly anchor: { readonly x: number; readonly y: number }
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
  readonly getZoom: () => number
  readonly setCenter: (point: NaverLatLng) => void
  readonly setZoom: (zoom: number) => void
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
    readonly addListener: (target: object, name: string, listener: () => void) => NaverListener
    readonly removeListener: (listener: NaverListener) => void
  }
  readonly LatLng: new (latitude: number, longitude: number) => NaverLatLng
  readonly Map: new (
    container: HTMLElement,
    options: { readonly center: NaverLatLng; readonly zoom: number },
  ) => NaverMap
  readonly Marker: new (options: {
    readonly clickable: boolean
    readonly icon: NaverMarkerIcon
    readonly map: NaverMap
    readonly position: NaverLatLng
    readonly title: string
    readonly zIndex?: number
  }) => NaverMarker
}

declare global {
  interface Window {
    naver?: { readonly maps?: NaverMapsApi }
    navermap_authFailure?: (() => void) | undefined
  }
}

export type MapViewportSnapshot = { readonly bounds: ViewportBounds; readonly view: MapView }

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
  const map = new maps.Map(container, { center: toLatLng(view), zoom: view.zoom })
  const markers = createMarkerRegistry(maps, map)
  const listeners = [
    maps.Event.addListener(map, "idle", () => {
      const bounds = map.getBounds()
      onViewportChanged({
        bounds: { northEast: toGeoPoint(bounds.getNE()), southWest: toGeoPoint(bounds.getSW()) },
        view: { ...toGeoPoint(map.getCenter()), zoom: map.getZoom() },
      })
    }),
    maps.Event.addListener(map, "tilesloaded", onReady),
  ]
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
    syncMarkers: (specs: readonly MapMarkerSpec[]): void => markers.sync(specs),
  }
}

export const subscribeToNaverMapsAuthFailure = (listener: () => void): (() => void) => {
  window.navermap_authFailure = listener
  return () => {
    if (window.navermap_authFailure === listener) delete window.navermap_authFailure
  }
}

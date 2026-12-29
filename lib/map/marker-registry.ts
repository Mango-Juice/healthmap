import type { NaverMap, NaverMapsApi, NaverMarker } from "./adapter"

export type MapMarkerSpec = {
  readonly compactIcon: boolean
  readonly id: string
  readonly iconUrl: string
  readonly label: string
  readonly latitude: number
  readonly longitude: number
  readonly onSelect: () => void
  readonly zIndex: number | undefined
}

type MarkerEntry = {
  readonly marker: NaverMarker
  readonly listener: object
  spec: MapMarkerSpec
}

const markerIcon = ({ iconUrl, compactIcon }: MapMarkerSpec) => {
  if (!compactIcon) return iconUrl
  const image = document.createElement("img")
  image.alt = ""
  image.ariaHidden = "true"
  image.src = iconUrl
  image.style.cssText = "display:block;height:43px;width:36px"
  const content = document.createElement("span")
  content.style.cssText =
    "align-items:flex-end;display:flex;height:48px;justify-content:center;width:44px"
  content.append(image)
  return { anchor: { x: 22, y: 48 }, content, size: { height: 48, width: 44 } }
}

/** Keeps native markers across updates so pins and focus survive a new result list. */
export function createMarkerRegistry(maps: NaverMapsApi, map: NaverMap) {
  const entries = new Map<string, MarkerEntry>()
  const position = (spec: MapMarkerSpec) => new maps.LatLng(spec.latitude, spec.longitude)
  const remove = (id: string, entry: MarkerEntry, nativeListenersAreValid: boolean): void => {
    if (nativeListenersAreValid) maps.Event.removeListener(entry.listener)
    entry.marker.setMap(null)
    entries.delete(id)
  }
  const add = (spec: MapMarkerSpec): void => {
    const marker = new maps.Marker({
      clickable: true,
      icon: markerIcon(spec),
      map,
      position: position(spec),
      title: spec.label,
      ...(spec.zIndex === undefined ? {} : { zIndex: spec.zIndex }),
    })
    const listener = maps.Event.addListener(marker, "click", () =>
      entries.get(spec.id)?.spec.onSelect(),
    )
    entries.set(spec.id, { listener, marker, spec })
  }
  const update = (entry: MarkerEntry, spec: MapMarkerSpec): void => {
    const previous = entry.spec
    const options = {
      ...(previous.iconUrl !== spec.iconUrl || previous.compactIcon !== spec.compactIcon
        ? { icon: markerIcon(spec) }
        : {}),
      ...(previous.zIndex !== spec.zIndex ? { zIndex: spec.zIndex ?? 0 } : {}),
      ...(previous.label !== spec.label ? { title: spec.label } : {}),
      ...(previous.latitude !== spec.latitude || previous.longitude !== spec.longitude
        ? { position: position(spec) }
        : {}),
    }
    if (Object.keys(options).length > 0) entry.marker.setOptions(options)
    entry.spec = spec
  }
  return {
    clear: (nativeListenersAreValid: boolean): void => {
      for (const [id, entry] of entries) remove(id, entry, nativeListenersAreValid)
    },
    sync: (specs: readonly MapMarkerSpec[]): void => {
      const retained = new Set(specs.map((spec) => spec.id))
      for (const [id, entry] of entries) if (!retained.has(id)) remove(id, entry, true)
      for (const spec of specs) {
        const entry = entries.get(spec.id)
        if (entry) update(entry, spec)
        else add(spec)
      }
    },
  }
}

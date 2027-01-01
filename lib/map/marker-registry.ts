import type { NaverMap, NaverMapsApi, NaverMarker } from "./adapter"

export type MapMarkerSpec = {
  readonly compactIcon: boolean
  readonly id: string
  readonly iconUrl: string
  readonly label: string
  readonly latitude: number
  readonly longitude: number
  readonly onSelect: () => void
  readonly selected: boolean
}

type MarkerEntry = {
  readonly marker: NaverMarker
  readonly listener: object
  spec: MapMarkerSpec
}

const TARGET = { height: 48, width: 44 }
const SELECTED_SCALE = 1.5
const SELECTED_Z_INDEX = 1000
/** The marker images leave this share of their height empty below the tip of the pin. */
const SPACE_BELOW_TIP = 5 / 48
/** The height of the tallest selected pin. */
export const SELECTED_PIN_HEIGHT = 48 * SELECTED_SCALE

const markerIcon = ({ iconUrl, compactIcon, selected }: MapMarkerSpec) => {
  if (!compactIcon && !selected) return iconUrl
  const base = compactIcon ? { height: 43, width: 36 } : { height: 48, width: 40 }
  const scale = selected ? SELECTED_SCALE : 1
  const pin = { height: base.height * scale, width: base.width * scale }
  const size = {
    height: Math.max(TARGET.height, pin.height),
    width: Math.max(TARGET.width, pin.width),
  }
  const image = document.createElement("img")
  image.alt = ""
  image.ariaHidden = "true"
  image.src = iconUrl
  image.style.cssText = `display:block;height:${pin.height}px;width:${pin.width}px`
  const content = document.createElement("span")
  content.style.cssText = `align-items:flex-end;display:flex;height:${size.height}px;justify-content:center;width:${size.width}px`
  content.append(image)
  // The space below the tip grows with the pin, so lower the pin by the difference.
  const lowered = Math.round((pin.height - base.height) * SPACE_BELOW_TIP)
  return { anchor: { x: size.width / 2, y: size.height - lowered }, content, size }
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
      ...(spec.selected ? { zIndex: SELECTED_Z_INDEX } : {}),
    })
    const listener = maps.Event.addListener(marker, "click", () =>
      entries.get(spec.id)?.spec.onSelect(),
    )
    entries.set(spec.id, { listener, marker, spec })
  }
  const update = (entry: MarkerEntry, spec: MapMarkerSpec): void => {
    const previous = entry.spec
    const options = {
      ...(previous.iconUrl !== spec.iconUrl ||
      previous.compactIcon !== spec.compactIcon ||
      previous.selected !== spec.selected
        ? { icon: markerIcon(spec) }
        : {}),
      ...(previous.selected !== spec.selected
        ? { zIndex: spec.selected ? SELECTED_Z_INDEX : 0 }
        : {}),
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

import { useCallback, useEffect, useRef, useState } from "react"
import type { GeoPoint, MapView, ViewportBounds } from "../../lib/domain/geo"
import type { MapViewportSnapshot } from "../../lib/map/adapter"

const START_VIEW: MapView = { latitude: 37.57, longitude: 126.979, zoom: 14 }
const NATIONAL_VIEW: MapView = { latitude: 36.3, longitude: 127.8, zoom: 7 }
const NO_SHIFT: GeoPoint = { latitude: 0, longitude: 0 }
/** Share of the visible span the map may drift before a new search is offered. */
const MOVEMENT_TOLERANCE = 0.08

const boundsAround = ({ latitude, longitude }: GeoPoint): ViewportBounds => ({
  southWest: { latitude: latitude - 0.018, longitude: longitude - 0.023 },
  northEast: { latitude: latitude + 0.018, longitude: longitude + 0.023 },
})

const spanOf = ({ southWest, northEast }: ViewportBounds): GeoPoint => ({
  latitude: northEast.latitude - southWest.latitude,
  longitude: northEast.longitude - southWest.longitude,
})

const viewOf = (area: ViewportBounds): MapView => {
  const span = spanOf(area)
  return {
    latitude: (area.southWest.latitude + area.northEast.latitude) / 2,
    longitude: (area.southWest.longitude + area.northEast.longitude) / 2,
    zoom: Math.max(span.latitude, span.longitude) < 0.2 ? 13 : 11,
  }
}

export function useFoodMapViewport(point: GeoPoint | undefined) {
  const [view, setView] = useState(START_VIEW)
  const [bounds, setBounds] = useState<ViewportBounds | undefined>(boundsAround(START_VIEW))
  const [region, setRegion] = useState("")
  const [pending, setPending] = useState(false)
  const followLocation = useRef(true)
  const userMoved = useRef(false)
  const requestedView = useRef(view)
  /** How far the app itself has moved the map away from the requested view. */
  const appShift = useRef(NO_SHIFT)
  const currentViewport = useRef<MapViewportSnapshot>(undefined)

  const interact = useCallback(() => {
    followLocation.current = false
  }, [])
  const settle = useCallback((next: MapView) => {
    requestedView.current = next
    appShift.current = NO_SHIFT
    userMoved.current = false
    setPending(false)
  }, [])

  useEffect(() => {
    if (!point || !followLocation.current) return
    const next = { ...point, zoom: 14 }
    setRegion("")
    setBounds(boundsAround(point))
    settle(next)
    setView(next)
  }, [point, settle])

  const onViewportChanged = useCallback((snapshot: MapViewportSnapshot) => {
    currentViewport.current = snapshot
    if (!userMoved.current) return
    const expected = requestedView.current
    const span = spanOf(snapshot.bounds)
    const moved = (axis: keyof GeoPoint) =>
      Math.abs(snapshot.view[axis] - expected[axis] - appShift.current[axis]) >
      span[axis] * MOVEMENT_TOLERANCE
    setPending(snapshot.view.zoom !== expected.zoom || moved("latitude") || moved("longitude"))
  }, [])

  return {
    view,
    bounds,
    region,
    pending,
    interact,
    onViewportChanged,
    markUserMovement: () => {
      interact()
      userMoved.current = true
    },
    /** Keeps a move that the app makes from looking like a search of a new area. */
    shiftRequestedView: ({ latitude, longitude }: GeoPoint) => {
      appShift.current = {
        latitude: appShift.current.latitude + latitude,
        longitude: appShift.current.longitude + longitude,
      }
    },
    /** A new map starts at the requested view again. */
    forgetAppMoves: () => {
      appShift.current = NO_SHIFT
    },
    requestLocation: () => {
      followLocation.current = true
      userMoved.current = false
      setPending(false)
    },
    applyArea: () => {
      if (!currentViewport.current) return
      interact()
      setRegion("")
      setBounds(currentViewport.current.bounds)
      settle(currentViewport.current.view)
    },
    /** Search one region, or the whole country when no area is given. */
    chooseRegion: (id: string, area?: ViewportBounds) => {
      const next = area ? viewOf(area) : NATIONAL_VIEW
      interact()
      setRegion(id)
      setBounds(undefined)
      settle(next)
      setView(next)
    },
  }
}

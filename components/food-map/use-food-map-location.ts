import { useCallback, useEffect, useRef, useState } from "react"
import { captureProductAnalytics } from "../../lib/analytics/browser"
import type { GeoPoint } from "../../lib/domain/geo"

const LOCATION_OPTIONS = { enableHighAccuracy: false, timeout: 5_000, maximumAge: 300_000 }

export function useFoodMapLocation() {
  const started = useRef(false)
  const latestAttempt = useRef(0)
  const [status, setStatus] = useState<"requesting" | "available" | "denied" | "unavailable">(
    "requesting",
  )
  const [point, setPoint] = useState<GeoPoint>()

  const request = useCallback(() => {
    const attempt = ++latestAttempt.current
    setStatus("requesting")
    setPoint(undefined)
    const settle = (
      outcome: "resolved" | "denied" | "timeout" | "unavailable" | "unsupported",
      next?: GeoPoint,
    ) => {
      if (attempt !== latestAttempt.current) return
      captureProductAnalytics({ event: "location_resolved", properties: { outcome } })
      setStatus(next ? "available" : outcome === "denied" ? "denied" : "unavailable")
      setPoint(next)
    }
    if (!navigator.geolocation) return settle("unsupported")
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        settle("resolved", { latitude: coords.latitude, longitude: coords.longitude }),
      ({ code }) => settle(code === 1 ? "denied" : code === 3 ? "timeout" : "unavailable"),
      LOCATION_OPTIONS,
    )
  }, [])

  useEffect(() => {
    if (started.current) return
    started.current = true
    request()
  }, [request])

  return { point, request, status }
}

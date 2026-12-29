import { useCallback, useEffect, useRef, useState } from "react"
import type { MapView } from "../../lib/domain/geo"
import {
  cancelNaverMapsLoad,
  createNaverMapAdapter,
  loadNaverMaps,
  type MapAdapter,
  type MapAdapterState,
  type MapViewportSnapshot,
  subscribeToNaverMapsAuthFailure,
} from "../../lib/map/adapter"
import type { MapMarkerSpec } from "../../lib/map/marker-registry"

const READINESS_TIMEOUT_MS = 10_000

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
    let current = true
    let readinessTimer: number | undefined
    const release = (nativeListenersAreValid = true): void => {
      window.clearTimeout(readinessTimer)
      adapterRef.current?.destroy(nativeListenersAreValid)
      adapterRef.current = undefined
      container.replaceChildren()
      cancelNaverMapsLoad()
    }
    const fail = (nativeListenersAreValid = true): void => {
      release(nativeListenersAreValid)
      // A failed SDK leaves unusable globals behind, so a retry must load it again.
      delete window.naver
      setState("error")
    }
    // Stays subscribed after a failure: a cancelled script can still run, fail, and leave globals.
    const unsubscribe = subscribeToNaverMapsAuthFailure(() => fail(false))
    stopRef.current = () => {
      current = false
      unsubscribe()
      release()
    }
    setState("loading")
    loadNaverMaps(clientId).then(
      (maps) => {
        if (!current) return
        readinessTimer = window.setTimeout(fail, READINESS_TIMEOUT_MS)
        const onReady = () => {
          window.clearTimeout(readinessTimer)
          if (adapterRef.current) setState("ready")
        }
        adapterRef.current = createNaverMapAdapter(
          maps,
          container,
          viewRef.current,
          onReady,
          onViewportChanged,
        )
      },
      () => {
        if (current) fail()
      },
    )
  }, [clientId, onViewportChanged])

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

  return { adapterRef, containerRef, load, state }
}

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  cancelNaverMapsLoad,
  createNaverMapAdapter,
  loadNaverMaps,
  type NaverMapsApi,
} from "../../lib/map/adapter"

const VIEW = { latitude: 37.5007, longitude: 127.0328, zoom: 15 }
const SPEC = {
  compactIcon: false,
  iconUrl: "/pin.svg",
  id: "a",
  label: "실제 장소",
  latitude: 37.5042,
  longitude: 127.0411,
  onSelect: vi.fn(),
  zIndex: undefined,
}

type Listener = { readonly name: string; readonly listener: () => void }

const createProvider = () => {
  const listeners: Listener[] = []
  const latLng = (latitude: number, longitude: number) => ({
    lat: () => latitude,
    lng: () => longitude,
    key: `${latitude},${longitude}`,
  })
  const map = {
    destroy: vi.fn(),
    fitBounds: vi.fn(),
    getBounds: () => ({ getNE: () => latLng(38, 128), getSW: () => latLng(37, 127) }),
    getCenter: () => latLng(37.5, 127.5),
    getZoom: () => 12,
    setCenter: vi.fn(),
    setZoom: vi.fn(),
  }
  const markers: { options: unknown; setMap: () => void; setOptions: () => void }[] = []
  const removeListener = vi.fn()
  const maps = {
    Event: {
      addListener: (_target: object, name: string, listener: () => void) => {
        const entry = { name, listener }
        listeners.push(entry)
        return entry
      },
      removeListener,
    },
    LatLng: vi.fn(function createLatLng(latitude: number, longitude: number) {
      return latLng(latitude, longitude)
    }),
    Map: vi.fn(function createMap() {
      return map
    }),
    Marker: vi.fn(function createMarker(options: unknown) {
      const marker = { options, setMap: vi.fn(), setOptions: vi.fn() }
      markers.push(marker)
      return marker
    }),
  }
  const fire = (name: string) =>
    listeners
      .filter((entry) => entry.name === name)
      .at(-1)
      ?.listener()
  return { fire, listeners, map, maps: maps as unknown as NaverMapsApi, markers, removeListener }
}

const createAdapter = () => {
  const provider = createProvider()
  const onReady = vi.fn()
  const onViewportChanged = vi.fn()
  const container = {} as HTMLElement
  const adapter = createNaverMapAdapter(provider.maps, container, VIEW, onReady, onViewportChanged)
  return { ...provider, adapter, onReady, onViewportChanged }
}

describe("NAVER SDK loading", () => {
  let scripts: (EventTarget & { dataset: DOMStringMap; src: string; remove: () => void })[] = []

  beforeEach(() => {
    scripts = []
    vi.stubGlobal("window", {})
    vi.stubGlobal("document", {
      createElement: () =>
        Object.assign(new EventTarget(), {
          dataset: {},
          remove() {
            scripts = scripts.filter((script) => script !== this)
          },
          src: "",
        }),
      head: { append: (script: (typeof scripts)[number]) => scripts.push(script) },
      querySelector: () => scripts.at(-1) ?? null,
    })
  })
  afterEach(() => {
    cancelNaverMapsLoad()
    vi.unstubAllGlobals()
  })

  it("shares one pending load and reuses a loaded SDK", async () => {
    const { maps } = createProvider()
    const load = loadNaverMaps("client id")
    expect(loadNaverMaps("client id")).toBe(load)
    expect(scripts).toHaveLength(1)
    expect(scripts[0]?.src).toBe(
      "https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=client%20id",
    )

    window.naver = { maps }
    scripts[0]?.dispatchEvent(new Event("load"))

    await expect(load).resolves.toBe(maps)
    await expect(loadNaverMaps("client id")).resolves.toBe(maps)
    expect(scripts).toHaveLength(1)
  })

  it.each(["load", "error"])(
    "rejects a %s event without the SDK and lets a retry start over",
    async (event) => {
      const failed = loadNaverMaps("client")
      scripts[0]?.dispatchEvent(new Event(event))
      await expect(failed).rejects.toThrow("failed to load")
      expect(scripts).toEqual([])

      expect(loadNaverMaps("client")).not.toBe(failed)
      expect(scripts).toHaveLength(1)
    },
  )

  it("ignores a script that finishes after cancellation", async () => {
    const settled = vi.fn()
    void loadNaverMaps("client").then(settled, settled)
    const [script] = scripts
    cancelNaverMapsLoad()
    script?.dispatchEvent(new Event("error"))
    await Promise.resolve()
    expect(settled).not.toHaveBeenCalled()
    expect(scripts).toEqual([])
  })
})

describe("NAVER map adapter", () => {
  it("reports readiness and viewport changes and moves the map", () => {
    const { adapter, fire, map, onReady, onViewportChanged } = createAdapter()

    fire("tilesloaded")
    expect(onReady).toHaveBeenCalledOnce()
    fire("idle")
    expect(onViewportChanged).toHaveBeenCalledWith({
      bounds: {
        northEast: { latitude: 38, longitude: 128 },
        southWest: { latitude: 37, longitude: 127 },
      },
      view: { latitude: 37.5, longitude: 127.5, zoom: 12 },
    })
    adapter.recenter({ latitude: 37.5, longitude: 127.03, zoom: 13 })
    expect(map.setCenter).toHaveBeenCalledWith(expect.objectContaining({ key: "37.5,127.03" }))
    expect(map.setZoom).toHaveBeenCalledWith(13)
  })

  it("detaches everything on teardown", () => {
    const { adapter, listeners, map, markers, removeListener } = createAdapter()
    adapter.syncMarkers([SPEC])

    adapter.destroy()

    expect(new Set(removeListener.mock.calls.flat())).toEqual(new Set(listeners))
    expect(markers[0]?.setMap).toHaveBeenCalledExactlyOnceWith(null)
    expect(map.destroy).toHaveBeenCalledOnce()
  })

  it("leaves native listeners alone after an authorization failure invalidates them", () => {
    const { adapter, map, markers, removeListener } = createAdapter()
    adapter.syncMarkers([SPEC])

    adapter.destroy(false)

    expect(removeListener).not.toHaveBeenCalled()
    expect(markers[0]?.setMap).toHaveBeenCalledExactlyOnceWith(null)
    expect(map.destroy).toHaveBeenCalledOnce()
  })

  it("keeps pins and click listeners while selection, order, and place details change", () => {
    const { adapter, listeners, markers, removeListener } = createAdapter()
    const initialClick = vi.fn()
    const nextClick = vi.fn()
    const a = { ...SPEC, onSelect: initialClick }
    const b = { ...SPEC, id: "b" }
    adapter.syncMarkers([a, b])
    const [first, second] = markers
    expect(first?.options).toMatchObject({
      icon: "/pin.svg",
      position: { key: "37.5042,127.0411" },
      title: "실제 장소",
    })

    adapter.syncMarkers([b, { ...a, iconUrl: "/selected.svg", zIndex: 1000, onSelect: nextClick }])

    expect(second?.setOptions).not.toHaveBeenCalled()
    expect(first?.setOptions).toHaveBeenLastCalledWith({ icon: "/selected.svg", zIndex: 1000 })
    const clicks = listeners.filter(({ name }) => name === "click")
    expect(clicks).toHaveLength(2)
    clicks[0]?.listener()
    expect(nextClick).toHaveBeenCalledOnce()
    expect(initialClick).not.toHaveBeenCalled()

    adapter.syncMarkers([{ ...a, label: "새 이름", latitude: 37.6 }, b])
    expect(markers).toHaveLength(2)
    expect(first?.setOptions).toHaveBeenLastCalledWith({
      icon: "/pin.svg",
      position: expect.objectContaining({ key: "37.6,127.0411" }),
      title: "새 이름",
      zIndex: 0,
    })

    adapter.syncMarkers([b])
    expect(first?.setMap).toHaveBeenCalledExactlyOnceWith(null)
    expect(second?.setMap).not.toHaveBeenCalled()
    expect(removeListener).toHaveBeenCalledExactlyOnceWith(clicks[0])
  })
})

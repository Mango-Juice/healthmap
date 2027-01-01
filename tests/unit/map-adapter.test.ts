import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  cancelNaverMapsLoad,
  createNaverMapAdapter,
  loadNaverMaps,
  type MapCover,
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
  selected: false,
}

type Key = {
  readonly key: string
  readonly altKey?: boolean
  readonly ctrlKey?: boolean
  readonly metaKey?: boolean
}
type Listener = {
  readonly name: string
  readonly listener: (event?: { readonly keyboardEvent: Key }) => void
}
type Icon = {
  readonly anchor: { readonly x: number; readonly y: number }
  readonly size: { readonly height: number; readonly width: number }
}

/** One pixel of the 390 by 600 map, measured from an origin that is not its corner. */
const DEGREES_PER_PIXEL = 0.0001
const SIZE = { height: 600, width: 390 }

const stubDocument = () =>
  vi.stubGlobal("document", { createElement: () => ({ append: vi.fn(), style: {} }) })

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
    getProjection: () => ({
      fromCoordToOffset: (point: ReturnType<typeof latLng>) => ({
        x: (point.lng() - 127) / DEGREES_PER_PIXEL,
        y: (38 - point.lat()) / DEGREES_PER_PIXEL,
      }),
      fromOffsetToCoord: (offset: { clone: () => { x: number; y: number } }) => {
        const { x, y } = offset.clone()
        return latLng(38 - y * DEGREES_PER_PIXEL, 127 + x * DEGREES_PER_PIXEL)
      },
    }),
    getSize: () => SIZE,
    getZoom: () => 12,
    panTo: vi.fn(),
    setCenter: vi.fn(),
    setZoom: vi.fn(),
  }
  const markers: { options: unknown; setMap: () => void; setOptions: () => void }[] = []
  const removeListener = vi.fn()
  const maps = {
    Event: {
      addListener: (_target: object, name: string, listener: Listener["listener"]) => {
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
    Point: vi.fn(function createPoint(x: number, y: number) {
      return { clone: () => ({ x, y }), x, y }
    }),
    ZoomControlStyle: { SMALL: 2 },
  }
  const fire = (name: string, keyboardEvent?: Key) =>
    listeners
      .filter((entry) => entry.name === name)
      .at(-1)
      ?.listener(keyboardEvent && { keyboardEvent })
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
  beforeEach(stubDocument)
  afterEach(() => vi.unstubAllGlobals())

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

    adapter.syncMarkers([
      b,
      { ...a, iconUrl: "/selected.svg", selected: true, onSelect: nextClick },
    ])

    expect(second?.setOptions).not.toHaveBeenCalled()
    expect(first?.setOptions).toHaveBeenLastCalledWith({
      icon: expect.objectContaining({ size: { height: 72, width: 60 } }),
      zIndex: 1000,
    })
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

  it("turns on the map's own keys and zoom links and zooms one step per key", () => {
    const { fire, map, maps } = createAdapter()
    expect(maps.Map).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        keyboardShortcuts: true,
        zoomControl: true,
        zoomControlOptions: { style: 2 },
      }),
    )
    for (const key of ["+", "=", "-"]) fire("keydown", { key })
    expect(map.setZoom.mock.calls).toEqual([
      [13, true],
      [13, true],
      [11, true],
    ])
  })

  it.each([
    { key: "+", ctrlKey: true },
    { key: "-", metaKey: true },
    { key: "=", altKey: true },
    { key: "a" },
    { key: "ArrowUp" },
  ])("leaves %o to the browser or the SDK", (key) => {
    const { fire, map } = createAdapter()
    fire("keydown", key)
    expect(map.setZoom).not.toHaveBeenCalled()
  })

  it.each([
    { compactIcon: false, height: 72, emptyBelowTip: 7.5, emptyBelowUnselectedTip: 5 },
    { compactIcon: true, height: 64.5, emptyBelowTip: 6.72, emptyBelowUnselectedTip: 4.48 },
  ])("enlarges only the selected pin and keeps its tip (compact: $compactIcon)", (pin) => {
    const { adapter, markers } = createAdapter()
    adapter.syncMarkers([{ ...SPEC, compactIcon: pin.compactIcon, selected: true }])
    const options = markers[0]?.options as { icon: Icon; zIndex: number } | undefined
    if (!options) throw new Error("The selected place has no marker")
    const { icon, zIndex } = options

    expect(icon.size.height).toBe(pin.height)
    expect(zIndex).toBe(1000)
    const tipBelowPosition = icon.size.height - icon.anchor.y - pin.emptyBelowTip
    expect(Math.abs(tipBelowPosition + pin.emptyBelowUnselectedTip)).toBeLessThanOrEqual(0.5)
  })
})

describe("revealing a selected place", () => {
  beforeEach(stubDocument)
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  /** A place by its pixel position on the map. */
  const at = (x: number, y: number) => ({
    latitude: 37.5 - (y - SIZE.height / 2) * DEGREES_PER_PIXEL,
    longitude: 127.5 + (x - SIZE.width / 2) * DEGREES_PER_PIXEL,
  })
  const COVER: MapCover = { clearTop: 340, top: 400 }

  it("moves a covered pin straight up to just above the cards", () => {
    const { adapter, map } = createAdapter()
    const moved = adapter.reveal(at(100, 450), COVER, true)

    // From 450 to 12 pixels above 340, so the center moves 122 pixels south.
    expect(moved?.latitude).toBeCloseTo(-122 * DEGREES_PER_PIXEL, 8)
    expect(moved?.longitude).toBeCloseTo(0, 8)
    const [center] = map.panTo.mock.calls[0] ?? []
    expect(center.lat()).toBeCloseTo(37.5 - 122 * DEGREES_PER_PIXEL, 8)
    expect(map.setCenter).not.toHaveBeenCalled()
  })

  it("jumps instead of gliding when motion is unwanted", () => {
    const { adapter, map } = createAdapter()
    adapter.reveal(at(100, 450), COVER, false)
    expect(map.setCenter).toHaveBeenCalledOnce()
    expect(map.panTo).not.toHaveBeenCalled()
  })

  it.each([
    { name: "already above the cards", place: at(100, 399), cover: COVER },
    { name: "left of the map", place: at(-10, 450), cover: COVER },
    { name: "right of the map", place: at(400, 450), cover: COVER },
    { name: "wholly below the map", place: at(100, 700), cover: COVER },
    { name: "without room above the cards", place: at(100, 450), cover: { clearTop: 80, top: 80 } },
  ])("stays for a pin $name", ({ place, cover }) => {
    const { adapter, map } = createAdapter()
    expect(adapter.reveal(place, cover, true)).toBeUndefined()
    expect(map.panTo).not.toHaveBeenCalled()
  })

  it.each(["getProjection", "panTo"] as const)(
    "leaves the map alone when %s fails, and reveals the next place",
    (broken) => {
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
      const { adapter, map } = createAdapter()
      vi.spyOn(map, broken).mockImplementationOnce(() => {
        throw new TypeError("No projection at 37.5,127.5")
      })
      expect(adapter.reveal(at(100, 450), COVER, true)).toBeUndefined()
      expect(log).toHaveBeenCalledExactlyOnceWith("[map] reveal_failed", { kind: "TypeError" })
      expect(adapter.reveal(at(100, 450), COVER, true)?.latitude).toBeCloseTo(
        -122 * DEGREES_PER_PIXEL,
        8,
      )
    },
  )

  it("measures a second place from where a running move will end", () => {
    const { adapter, fire, map } = createAdapter()
    adapter.reveal(at(100, 450), COVER, true)
    // 122 pixels higher once the first move ends, so it will be in view.
    expect(adapter.reveal(at(200, 500), COVER, true)).toBeUndefined()

    fire("idle")
    expect(adapter.reveal(at(200, 500), COVER, true)).toBeDefined()
    expect(map.panTo).toHaveBeenCalledTimes(2)
  })
})

import { type BrowserContext, test as base, expect, type Page } from "@playwright/test"

const NAVER_MAP_TEST_SDK = `(() => {
  const markerPosition = (map, point) => {
    const south = map.bounds.sw.latitude; const north = map.bounds.ne.latitude
    const west = map.bounds.sw.longitude; const east = map.bounds.ne.longitude
    return { left: 15 + ((point.longitude - west) / (east - west)) * 70, top: 25 + ((north - point.latitude) / (north - south)) * 50 }
  }
  class LatLng {
    constructor(latitude, longitude) { this.latitude = latitude; this.longitude = longitude }
    lat() { return this.latitude }
    lng() { return this.longitude }
  }
  class Map {
    constructor(element, options) {
      this.element = element; this.center = options.center; this.zoom = options.zoom
      this.bounds = { sw: new LatLng(options.center.latitude - .018, options.center.longitude - .023), ne: new LatLng(options.center.latitude + .018, options.center.longitude + .023) }
      this.listeners = {}; element.style.position = "relative"
      element.innerHTML = '<canvas data-test-naver-map width="20" height="20"></canvas>'
      window.__healthMapTestMaps ??= []; window.__healthMapTestMaps.push(this)
    }
    setCenter(center) { this.center = center }
    setZoom(zoom) { this.zoom = zoom }
    getCenter() { return this.center }
    getZoom() { return this.zoom }
    getBounds() { return { getSW: () => this.bounds.sw, getNE: () => this.bounds.ne } }
    setTestBounds(sw, ne) {
      this.bounds = { sw: new LatLng(sw.latitude, sw.longitude), ne: new LatLng(ne.latitude, ne.longitude) }
      this.center = new LatLng((sw.latitude + ne.latitude) / 2, (sw.longitude + ne.longitude) / 2)
      this.listeners.idle?.()
    }
    fitBounds(points, options) {
      const latitudes = points.map((point) => point.latitude); const longitudes = points.map((point) => point.longitude)
      this.zoom = Math.min(this.zoom, options.maxZoom)
      this.element.dataset.fitBounds = JSON.stringify({ count: points.length, options })
      this.setTestBounds(new LatLng(Math.min(...latitudes), Math.min(...longitudes)), new LatLng(Math.max(...latitudes), Math.max(...longitudes)))
    }
    destroy() {}
  }
  class Marker {
    setIcon(icon) {
      const src = typeof icon === "string" ? icon : icon?.content?.querySelector("img")?.getAttribute("src") ?? ""
      this.element.dataset.markerIcon = src
      let image = this.element.querySelector("img[data-test-marker-icon]")
      if (!image && src) { image = document.createElement("img"); image.dataset.testMarkerIcon = "true"; this.element.prepend(image) }
      if (image) image.setAttribute("src", src)
    }
    constructor(options) {
      this.map = options.map; this.element = document.createElement("button"); this.element.type = "button"
      this.element.setAttribute("aria-label", options.title); this.element.dataset.testNaverMarker = "true"; this.setIcon(options.icon)
      if (options.zIndex !== undefined) { this.element.dataset.markerZIndex = String(options.zIndex); this.element.style.zIndex = String(options.zIndex) }
      this.element.dataset.latitude = String(options.position.latitude); this.element.dataset.longitude = String(options.position.longitude)
      const position = markerPosition(options.map, options.position); this.element.style.position = "absolute"; this.element.style.left = String(position.left) + "%"
      this.element.style.top = String(position.top) + "%"; this.element.append("핀"); options.map.element.append(this.element)
    }
    setOptions(options) {
      if (options.title !== undefined) this.element.setAttribute("aria-label", options.title)
      if (options.icon !== undefined) this.setIcon(options.icon)
      if (options.zIndex !== undefined) { this.element.dataset.markerZIndex = String(options.zIndex); this.element.style.zIndex = String(options.zIndex) }
      if (options.position) { this.element.dataset.latitude = String(options.position.latitude); this.element.dataset.longitude = String(options.position.longitude); const position = markerPosition(this.map, options.position); this.element.style.left = String(position.left) + "%"; this.element.style.top = String(position.top) + "%" }
    }
    setMap(map) { if (map === null) this.element.remove() }
  }
  const Event = {
    addListener(target, name, listener) { target.listeners && (target.listeners[name] = listener); if (name === "tilesloaded") queueMicrotask(listener); if (name === "click" && target.element) target.element.addEventListener("click", listener); return { target, name, listener } },
    removeListener(entry) { if (entry.target.listeners) delete entry.target.listeners[entry.name]; if (entry.name === "click" && entry.target.element) entry.target.element.removeEventListener("click", entry.listener) },
  }
  window.naver = { maps: { LatLng, Map, Marker, Event } }
})()`

const installMapSdk = (context: BrowserContext) =>
  context.route("https://oapi.map.naver.com/**", (route) =>
    route.fulfill({ contentType: "text/javascript", body: NAVER_MAP_TEST_SDK }),
  )

/** "held" leaves every request unanswered until the test calls answerLocation. */
type Coordinates = { readonly latitude: number; readonly longitude: number }
type VisitorLocation = Coordinates | "denied" | "held"

const installLocation = (page: Page, location: VisitorLocation) =>
  page.addInitScript((visitor) => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (
          success: (position: { coords: object }) => void,
          failure: (error: { code: number }) => void,
        ) => {
          const { dataset } = document.documentElement
          dataset["locationCalls"] = String(Number(dataset["locationCalls"] ?? 0) + 1)
          if (visitor === "held")
            window.addEventListener(`test:location-${dataset["locationCalls"]}`, (event) =>
              success({ coords: (event as CustomEvent).detail }),
            )
          else if (visitor === "denied") failure({ code: 1 })
          else success({ coords: visitor })
        },
      },
    })
  }, location)

/** Answers the nth location request of a "held" visitor. */
export const answerLocation = (page: Page, call: number, coordinates: Coordinates) =>
  page.evaluate(([name, detail]) => window.dispatchEvent(new CustomEvent(name, { detail })), [
    `test:location-${call}`,
    coordinates,
  ] as const)

/** A first visit, so the analytics choice is still open. */
export const firstVisitTest = base.extend<{ location: VisitorLocation }>({
  location: [{ latitude: 37.57, longitude: 126.979 }, { option: true }],
  page: async ({ context, location, page }, use) => {
    await installMapSdk(context)
    await installLocation(page, location)
    await use(page)
  },
})

/** A returning visitor who already declined analytics. */
export const test = firstVisitTest.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      const key = "healthmap.analytics.opt-out.v1"
      if (localStorage.getItem(key) === null) localStorage.setItem(key, "true")
    })
    await use(page)
  },
})

export { expect }

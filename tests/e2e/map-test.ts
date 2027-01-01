import { type BrowserContext, test as base, expect, type Page } from "@playwright/test"

/** Follows what was measured on the real SDK: anchors, offsets, panning, keys, and zoom links. */
const NAVER_MAP_TEST_SDK = `(() => {
  class LatLng {
    constructor(latitude, longitude) { this.latitude = latitude; this.longitude = longitude }
    lat() { return this.latitude }
    lng() { return this.longitude }
  }
  class Point {
    constructor(x, y) { this.x = x; this.y = y }
    clone() { return new Point(this.x, this.y) }
  }
  class Map {
    constructor(element, options) {
      this.element = element; this.center = options.center; this.zoom = options.zoom; this.markers = new Set()
      this.bounds = { sw: new LatLng(options.center.latitude - .018, options.center.longitude - .023), ne: new LatLng(options.center.latitude + .018, options.center.longitude + .023) }
      this.origin = this.bounds
      this.listeners = {}; element.style.position = "relative"; element.tabIndex = 0
      element.innerHTML = '<canvas data-test-naver-map width="20" height="20"></canvas>'
      if (options.zoomControl) this.addZoomLinks()
      document.addEventListener("keydown", (event) => {
        if (document.activeElement === element) this.listeners.keydown?.({ keyboardEvent: event })
      })
      window.__healthMapTestMaps ??= []; window.__healthMapTestMaps.push(this)
    }
    addZoomLinks() {
      const control = document.createElement("div"); control.style.cssText = "position:absolute;top:10px;left:10px;width:28px"
      for (const [name, step] of [["지도 확대", 1], ["지도 축소", -1]]) {
        const link = document.createElement("a"); link.href = "#"; link.setAttribute("aria-label", name); link.textContent = step > 0 ? "+" : "-"
        link.style.cssText = "display:block;width:28px;height:28px;background:#fff;text-align:center"
        link.addEventListener("click", (event) => event.preventDefault()); link.addEventListener("mousedown", () => this.setZoom(this.zoom + step))
        control.append(link)
      }
      this.element.append(control)
    }
    // The bounds fill the middle of the element, so that no marker sits on its edge.
    offsetIn(bounds, point) {
      const share = (value, from, to) => (value - from) / (to - from)
      return {
        x: this.element.clientWidth * (.15 + .7 * share(point.longitude, bounds.sw.longitude, bounds.ne.longitude)),
        y: this.element.clientHeight * (.25 + .5 * share(point.latitude, bounds.ne.latitude, bounds.sw.latitude)),
      }
    }
    getProjection() {
      const { ne, sw } = this.origin
      return {
        fromCoordToOffset: (point) => this.offsetIn(this.origin, point),
        fromOffsetToCoord: (offset) => {
          const { x, y } = offset.clone()
          return new LatLng(
            ne.latitude + (sw.latitude - ne.latitude) * (y / this.element.clientHeight - .25) / .5,
            sw.longitude + (ne.longitude - sw.longitude) * (x / this.element.clientWidth - .15) / .7,
          )
        },
      }
    }
    getSize() { return { height: this.element.clientHeight, width: this.element.clientWidth } }
    setCenter(center) {
      const latitude = center.latitude - this.center.latitude; const longitude = center.longitude - this.center.longitude
      if (latitude === 0 && longitude === 0) return
      const move = (point) => new LatLng(point.latitude + latitude, point.longitude + longitude)
      this.center = center; this.bounds = { sw: move(this.bounds.sw), ne: move(this.bounds.ne) }
      for (const marker of this.markers) marker.place()
      queueMicrotask(() => this.listeners.idle?.())
    }
    panTo(center) { this.element.dataset.pans = String(Number(this.element.dataset.pans ?? 0) + 1); this.setCenter(center) }
    setZoom(zoom) { if (zoom === this.zoom) return; this.zoom = zoom; this.element.dataset.zoom = String(zoom); queueMicrotask(() => this.listeners.idle?.()) }
    getCenter() { return this.center }
    getZoom() { return this.zoom }
    getBounds() { return { getSW: () => this.bounds.sw, getNE: () => this.bounds.ne } }
    setTestBounds(sw, ne) {
      this.bounds = { sw: new LatLng(sw.latitude, sw.longitude), ne: new LatLng(ne.latitude, ne.longitude) }; this.origin = this.bounds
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
    constructor(options) {
      this.map = options.map; this.element = document.createElement("button"); this.element.type = "button"
      this.element.dataset.testNaverMarker = "true"; this.element.style.cssText = "position:absolute;padding:0;border:0;background:none"
      options.map.element.append(this.element); options.map.markers.add(this); this.setOptions(options)
    }
    setOptions(options) {
      if (options.title !== undefined) this.element.setAttribute("aria-label", options.title)
      if (options.zIndex !== undefined) this.element.style.zIndex = String(options.zIndex)
      if (options.icon !== undefined) this.setIcon(options.icon)
      if (options.position !== undefined) this.position = options.position
      this.place()
    }
    setIcon(icon) {
      const image = typeof icon === "string" ? document.createElement("img") : icon.content.querySelector("img")
      if (typeof icon === "string") { image.src = icon; image.alt = ""; image.style.cssText = "display:block;width:40px;height:48px" }
      image.dataset.testMarkerIcon = "true"; this.element.dataset.markerIcon = image.getAttribute("src")
      this.anchor = typeof icon === "string" ? { x: 20, y: 48 } : icon.anchor
      this.element.replaceChildren(typeof icon === "string" ? image : icon.content)
    }
    place() {
      const { x, y } = this.map.offsetIn(this.map.bounds, this.position)
      this.element.style.left = String(Math.round(x - this.anchor.x)) + "px"; this.element.style.top = String(Math.round(y - this.anchor.y)) + "px"
    }
    setMap(map) { if (map === null) { this.element.remove(); this.map.markers.delete(this) } }
  }
  const Event = {
    addListener(target, name, listener) { target.listeners && (target.listeners[name] = listener); if (name === "tilesloaded") queueMicrotask(listener); if (name === "click" && target.element) target.element.addEventListener("click", listener); return { target, name, listener } },
    removeListener(entry) { if (entry.target.listeners) delete entry.target.listeners[entry.name]; if (entry.name === "click" && entry.target.element) entry.target.element.removeEventListener("click", entry.listener) },
  }
  window.naver = { maps: { LatLng, Map, Marker, Event, Point, ZoomControlStyle: { SMALL: 2 } } }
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

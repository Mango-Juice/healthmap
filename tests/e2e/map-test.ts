import { type BrowserContext, test as base, expect, type Page } from "@playwright/test"

const installMapSdk = (context: BrowserContext) =>
  context.route("https://oapi.map.naver.com/**", (route) =>
    route.fulfill({ path: "tests/fixtures/naver-map-sdk.js" }),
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

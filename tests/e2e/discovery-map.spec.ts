import type { Page } from "@playwright/test"
import { answerLocation, expect, test } from "./map-test"
import {
  collapseResults,
  expandResults,
  MOBILE,
  openMap,
  placeCards,
  resultCount,
  search,
} from "./places-support"

test.describe("a visitor in Busan", () => {
  test.use({ location: { latitude: 35.18, longitude: 129.07 } })

  test("initial location is requested once and scopes a place request", async ({ page }) => {
    const aroundVisitor = page.waitForRequest((request) => {
      const params = new URL(request.url()).searchParams
      const within = (low: string, value: number, high: string) =>
        Number(params.get(low)) < value && value < Number(params.get(high))
      return (
        params.get("mode") === "places" &&
        within("south", 35.18, "north") &&
        within("west", 129.07, "east")
      )
    })
    await page.goto("/")
    await aroundVisitor
    await expect(page.locator("html")).toHaveAttribute("data-location-calls", "1")
  })
})

test.describe("a visitor who denies location", () => {
  test.use({ location: "denied" })

  test("a requested location that fails says what to do until it is closed", async ({ page }) => {
    await page.setViewportSize(MOBILE)
    await page.goto("/")
    const locate = page.getByRole("button", { name: "내 위치", exact: true })
    const notice = page.getByTestId("food-map-dock").getByRole("alert")
    await expect(locate).toBeEnabled()
    await expect(notice).toHaveCount(0)

    for (const { message, unsupported } of [
      { message: "브라우저 설정에서 허용하거나 지도를 옮겨 찾아보세요.", unsupported: false },
      { message: "‘내 위치’를 다시 누르거나 지도를 옮겨 찾아보세요.", unsupported: true },
    ]) {
      if (unsupported)
        await page.evaluate(() =>
          Object.defineProperty(navigator, "geolocation", { value: undefined }),
        )
      await locate.click()
      await expect(notice).toContainText(message)
      await expect(notice).toBeInViewport()
      await page.getByRole("button", { name: "위치 안내 닫기" }).click()
      await expect(notice).toHaveCount(0)
      await expect(locate).toBeFocused()
    }
  })
})

test.describe("a visitor whose location is slow", () => {
  test.use({ location: "held" })
  const BUSAN = { latitude: 35.18, longitude: 129.07 }
  const DAEGU = { latitude: 35.87, longitude: 128.6 }

  /** Records the southern edge of every place search. */
  const recordSearches = (page: Page) => {
    const souths: number[] = []
    page.on("request", (request) => {
      const { pathname, searchParams } = new URL(request.url())
      if (pathname === "/api/places" && searchParams.get("mode") === "places")
        souths.push(Number(searchParams.get("south")))
    })
    return souths
  }

  /** Long enough for an accepted location to have started its own search. */
  const settle = async (page: Page) => {
    await expect(page.getByRole("button", { name: "내 위치", exact: true })).toBeEnabled()
    await page.waitForTimeout(300)
  }

  test("a late location does not move a search the visitor already started", async ({ page }) => {
    const souths = recordSearches(page)
    await openMap(page)
    await search(page).fill("새싹")
    await expect(resultCount(page)).toHaveText("1곳")
    const before = [...souths]

    await answerLocation(page, 1, BUSAN)
    await settle(page)
    expect(souths).toEqual(before)
  })

  test("the location button keeps keyboard focus while it works", async ({ page }) => {
    await openMap(page)
    await answerLocation(page, 1, BUSAN)
    const locate = page.getByRole("button", { name: /^내 위치/u })
    await expect(locate).toBeEnabled()
    await locate.press("Enter")
    await expect(locate).toBeDisabled()
    await expect(locate).toBeFocused()
    await locate.press("Enter")
    await answerLocation(page, 2, BUSAN)
    await expect(locate).toBeEnabled()
    await expect(page.locator("html")).toHaveAttribute("data-location-calls", "2")
  })

  test("an older location request cannot replace a newer one", async ({ page }) => {
    const souths = recordSearches(page)
    const locate = page.getByRole("button", { name: "내 위치", exact: true })
    await openMap(page)
    await answerLocation(page, 1, BUSAN)
    await expect.poll(() => souths.at(-1)).toBeCloseTo(BUSAN.latitude, 1)
    await locate.click()
    await expect(page.locator("html")).toHaveAttribute("data-location-calls", "2")
    await answerLocation(page, 2, DAEGU)
    await expect.poll(() => souths.at(-1)).toBeCloseTo(DAEGU.latitude, 1)

    await answerLocation(page, 1, BUSAN)
    await settle(page)
    expect(souths.at(-1)).toBeCloseTo(DAEGU.latitude, 1)
  })
})

test("keys and zoom links work on the map, and typing leaves it alone", async ({ page }) => {
  await openMap(page)
  const map = page.getByTestId("food-map-naver-map")
  const zoomIn = map.getByRole("link", { name: "지도 확대" })
  const areaSearch = page.getByRole("button", { name: "이 지역 재검색" })
  await expect(zoomIn).toBeVisible()
  await search(page).focus()
  for (const key of ["+", "-", "=", "ArrowUp", "ArrowLeft"]) await page.keyboard.press(key)
  await expect(search(page)).toHaveValue("+-=")
  await expect(map).not.toHaveAttribute("data-zoom")
  await expect(areaSearch).toHaveCount(0)

  await map.focus()
  await page.keyboard.press("+")
  await expect(map).toHaveAttribute("data-zoom", "15")
  await expect(areaSearch).toBeVisible()
  await page.keyboard.press("-")
  await expect(map).toHaveAttribute("data-zoom", "14")
  await expect(areaSearch).toHaveCount(0)

  await zoomIn.click()
  await expect(map).toHaveAttribute("data-zoom", "15")
  await expect(areaSearch).toBeVisible()
  await zoomIn.press("Enter")
  await expect(map).toHaveAttribute("data-zoom", "16")
  await map.getByRole("link", { name: "지도 축소" }).press("Enter")
  await expect(map).toHaveAttribute("data-zoom", "15")
})

test("a key with a modifier leaves the open sheet alone, though it moves the map", async ({
  page,
}) => {
  await openMap(page, MOBILE)
  await expect(page.getByTestId("food-map-stage")).toHaveAttribute("data-adapter-state", "ready")
  await expandResults(page).click()
  await page.getByTestId("food-map-naver-map").focus()
  for (const modifier of ["Alt", "Control", "Meta"]) {
    await page.keyboard.press(`${modifier}+ArrowUp`)
    await expect(page.getByRole("button", { name: "이 지역 재검색" })).toBeAttached()
    await expect(collapseResults(page)).toBeVisible()
  }
  await page.keyboard.press("ArrowUp")
  await expect(expandResults(page)).toBeVisible()
})

test("map provider failure leaves the result list usable", async ({ page }) => {
  await page.route("https://oapi.map.naver.com/**", (route) =>
    route.fulfill({ status: 503, contentType: "text/plain", body: "unavailable" }),
  )
  await openMap(page)
  await expect(page.getByText("지도를 불러오지 못했어요.")).toBeVisible()
  await placeCards(page).first().click()
  await expect(page.getByRole("region", { name: "메뉴", exact: true })).toBeVisible()
})

test("NAVER authorization failure shows an error and removes the unusable map", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("isArray"))
      errors.push(message.text())
  })
  // After an authorization failure the real SDK throws when its listeners are removed.
  await page.route("https://oapi.map.naver.com/**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `(() => {
        let invalidated = false
        const Event = {
          addListener: () => ({}),
          removeListener() {
            if (invalidated) throw new TypeError("Cannot read properties of null (reading 'isArray')")
          },
        }
        class Map {
          constructor(element) { element.innerHTML = "<canvas width='20' height='20'></canvas>" }
          setCenter() {}
          setZoom() {}
          destroy() {}
        }
        window.naver = { maps: { LatLng: class {}, Event, Map, ZoomControlStyle: {} } }
        setTimeout(() => { invalidated = true; window.navermap_authFailure?.() }, 0)
      })()`,
    }),
  )
  await page.goto("/")

  const alert = page.locator('[role="alert"][data-tone="error"]')
  await expect(alert).toContainText("지도를 불러오지 못했어요.")
  await expect(page.getByTestId("food-map-naver-map").locator(":scope > *")).toHaveCount(0)
  await page.getByRole("button", { name: "다시 시도" }).click()
  await expect(alert).toContainText("지도를 불러오지 못했어요.")
  expect(errors).toEqual([])
})

const serveSdkOnce = async (page: Page, body: string) => {
  let served = false
  await page.route("https://oapi.map.naver.com/**", (route) => {
    if (served) return route.fallback()
    served = true
    return route.fulfill({ contentType: "text/javascript", body })
  })
}

test("a map that cannot be created shows the error at once and recovers on retry", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  const brokenSdk = `window.naver = { maps: {
    LatLng: class {},
    ZoomControlStyle: {},
    Event: { addListener: () => ({}), removeListener() {} },
    Map: class { constructor() { throw new Error("map creation failed") } },
  } }`
  await serveSdkOnce(page, brokenSdk)
  await openMap(page)

  // Well inside the ten seconds a map without tiles is given.
  await expect(page.getByText("지도를 불러오지 못했어요.")).toBeVisible({ timeout: 4_000 })
  // A cancelled script that runs late leaves the same broken globals behind.
  await page.evaluate(brokenSdk)
  await page.getByRole("button", { name: "다시 시도" }).click()
  await expect(page.getByTestId("food-map-stage")).toHaveAttribute("data-adapter-state", "ready")
  expect(errors).toEqual([])
})

test("a failed map that cannot be cleaned up still offers a retry that works", async ({ page }) => {
  await serveSdkOnce(
    page,
    `window.naver = { maps: {
      LatLng: class {},
      ZoomControlStyle: {},
      Marker: class { setMap() {} setOptions() {} },
      Event: { addListener: () => ({}), removeListener() {} },
      Map: class { destroy() { throw new Error("map cleanup failed") } },
    } }
    setTimeout(() => window.navermap_authFailure?.(), 500)`,
  )
  await openMap(page)

  await expect(page.getByText("지도를 불러오지 못했어요.")).toBeVisible()
  await page.getByRole("button", { name: "다시 시도" }).click()
  await expect(page.getByTestId("food-map-stage")).toHaveAttribute("data-adapter-state", "ready")
})

test("tiles from a failed map change neither the error nor the next attempt", async ({ page }) => {
  // The test itself decides when each map reports its tiles.
  await page.route("https://oapi.map.naver.com/**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `window.naver = { maps: {
        LatLng: class {},
        ZoomControlStyle: {},
        Marker: class { setMap() {} setOptions() {} },
        Map: class { setCenter() {} setZoom() {} destroy() {} },
        Event: {
          addListener(target, name, listener) {
            if (name === "tilesloaded") (window.testTiles ??= []).push(listener)
            return {}
          },
          removeListener() {},
        },
      } }`,
    }),
  )
  const mapCount = () =>
    page.evaluate(() => (window as unknown as { testTiles?: unknown[] }).testTiles?.length ?? 0)
  const showTiles = (map: number) =>
    page.evaluate((index) => {
      ;(window as unknown as { testTiles: (() => void)[] }).testTiles[index]?.()
    }, map)
  const stage = page.getByTestId("food-map-stage")
  await openMap(page)
  await expect.poll(mapCount).toBe(1)

  await page.evaluate(() =>
    (window as unknown as { navermap_authFailure: () => void }).navermap_authFailure(),
  )
  await expect(stage).toHaveAttribute("data-adapter-state", "error")
  await showTiles(0)
  await expect(stage).toHaveAttribute("data-adapter-state", "error")
  expect(await mapCount()).toBe(1)

  await page.getByRole("button", { name: "다시 시도" }).click()
  await expect.poll(mapCount).toBe(2)
  await showTiles(0)
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)))
  await expect(stage).toHaveAttribute("data-adapter-state", "loading")
  await showTiles(1)
  await expect(stage).toHaveAttribute("data-adapter-state", "ready")
})

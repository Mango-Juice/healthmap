import type { Page } from "@playwright/test"
import { expect, firstVisitTest, test } from "./map-test"
import {
  collapseResults,
  createGate,
  DESKTOP,
  expandResults,
  fetchCatalog,
  MOBILE,
  placeCard,
  placeCards,
  routeCatalog,
} from "./places-support"

/** Where each test place sits, as a share of the map from its left and top edges. */
const PLACES = {
  "위쪽 식당": { left: 0.5, top: 0.3 },
  "가려진 식당": { left: 0.3, top: 0.7 },
  "가려진 이웃": { left: 0.7, top: 0.75 },
  "화면 밖 식당": { left: 1.2, top: 0.7 },
} as const
type PlaceName = keyof typeof PLACES

const naverMap = (page: Page) => page.getByTestId("food-map-naver-map")
const areaSearch = (page: Page) => page.getByRole("button", { name: "이 지역 재검색" })
const pin = (page: Page, name: PlaceName) =>
  naverMap(page).getByRole("button", { name, exact: true })

/** Opens the map around the test places and counts the searches it sends. */
const openPins = async (page: Page, viewport = MOBILE) => {
  const { catalog, first } = await fetchCatalog(page.request)
  const results = Object.entries(PLACES).map(([name, { left, top }], index) => ({
    ...first,
    place: {
      ...first.place,
      id: `40000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      // The reverse of how the test map turns coordinates into pixels.
      latitude: 37.588 - ((top - 0.25) / 0.5) * 0.036,
      longitude: 126.956 + ((left - 0.15) / 0.7) * 0.046,
      name,
    },
  }))
  const searches: string[] = []
  await routeCatalog(page, "places", (route) => {
    searches.push(route.request().url())
    return route.fulfill({
      json: { ...catalog, nextCursor: null, results, total: results.length },
    })
  })
  await page.route("**/api/places/*", (route) => {
    const result = results.find(({ place }) => route.request().url().includes(place.id))
    return route.fulfill({
      json: { catalogVersion: catalog.catalogVersion, menus: first.menus, place: result?.place },
    })
  })
  await page.setViewportSize(viewport)
  // A test that holds the SDK script back also holds back the load event.
  await page.goto("/", { waitUntil: "domcontentloaded" })
  await expect(placeCards(page)).toHaveCount(results.length)
  return searches
}

const openFromList = async (page: Page, name: PlaceName) => {
  await expandResults(page).click()
  await placeCard(page, name).click()
}

/** Lets a move of the map and the sheet finish, from the next frame on. */
const settle = (page: Page) =>
  page.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const moves = document.getAnimations().filter((move) => move instanceof CSSTransition)
    await Promise.allSettled(moves.map((move) => move.finished))
  })

const panCount = async (page: Page) =>
  Number((await naverMap(page).getAttribute("data-pans")) ?? "0")

const pinPosition = (page: Page, name: PlaceName) =>
  pin(page, name).evaluate((element) => {
    const { bottom, left, width } = element.getBoundingClientRect()
    return { bottom, center: left + width / 2 }
  })

/** True while neither a card nor another pin covers the pin. */
const isPinOnTop = (page: Page, name: PlaceName) =>
  pin(page, name).evaluate((element) => {
    const box = element.getBoundingClientRect()
    return [0.25, 0.5, 0.8].every((share) =>
      element.contains(
        document.elementFromPoint(box.left + box.width / 2, box.top + box.height * share),
      ),
    )
  })

/** A drag that the test map follows by the given share of its height. */
const dragMap = async (page: Page, share: number) => {
  const box = await naverMap(page).boundingBox()
  if (box === null) throw new Error("The map is not visible")
  await page.mouse.move(box.x + 100, box.y + 100)
  await page.mouse.down()
  await page.mouse.move(box.x + 100, box.y + 130)
  await page.mouse.up()
  await page.evaluate((latitudeShare) => {
    type Point = { lat: () => number; lng: () => number }
    const { __healthMapTestMaps: maps, naver } = window as unknown as {
      __healthMapTestMaps: { getCenter: () => Point; setCenter: (point: Point) => void }[]
      naver: { maps: { LatLng: new (latitude: number, longitude: number) => Point } }
    }
    const map = maps.at(-1)
    if (!map) throw new Error("The test map is missing")
    const center = map.getCenter()
    map.setCenter(new naver.maps.LatLng(center.lat() + latitudeShare * 0.072, center.lng()))
  }, share)
}

for (const origin of ["list", "map"] as const) {
  test(`a pin under the cards moves above them once when opened from the ${origin}`, async ({
    page,
  }) => {
    const searches = await openPins(page)
    const before = await pinPosition(page, "가려진 식당")
    const sent = searches.length
    if (origin === "list") await openFromList(page, "가려진 식당")
    else await pin(page, "가려진 식당").click()

    await expect.poll(() => isPinOnTop(page, "가려진 식당")).toBe(true)
    await settle(page)
    const moved = await pinPosition(page, "가려진 식당")
    expect(moved.bottom).toBeLessThan(before.bottom)
    expect(Math.abs(moved.center - before.center)).toBeLessThanOrEqual(1)
    expect(await panCount(page)).toBe(1)
    await expect(areaSearch(page)).toHaveCount(0)

    // Opening the sheet, closing it, and closing the place all leave the map where it is.
    await page.getByRole("button", { name: "메뉴 펼치기", exact: true }).click()
    await page.getByRole("button", { name: "메뉴 접기", exact: true }).click()
    await settle(page)
    expect(await pinPosition(page, "가려진 식당")).toEqual(moved)
    const neighbor = await pinPosition(page, "위쪽 식당")
    await page.getByRole("button", { name: "장소 닫기", exact: true }).click()
    await settle(page)
    expect(await pinPosition(page, "위쪽 식당")).toEqual(neighbor)
    expect(await panCount(page)).toBe(1)
    await expect(areaSearch(page)).toHaveCount(0)
    expect(searches).toHaveLength(sent)
  })
}

for (const { name, viewport, why } of [
  { name: "위쪽 식당", viewport: MOBILE, why: "a pin above the cards" },
  { name: "화면 밖 식당", viewport: MOBILE, why: "a place outside the map" },
  { name: "가려진 식당", viewport: DESKTOP, why: "any pin beside the desktop panel" },
  { name: "화면 밖 식당", viewport: DESKTOP, why: "a place outside the desktop map" },
] as const) {
  test(`the map stays for ${why}`, async ({ page }) => {
    const searches = await openPins(page, viewport)
    const other = await pinPosition(page, "가려진 이웃")
    const sent = searches.length
    if (viewport === MOBILE) await openFromList(page, name)
    else await placeCard(page, name).click()
    await expect(page.getByRole("heading", { level: 2, name })).toBeFocused()
    await settle(page)
    expect(await pinPosition(page, "가려진 이웃")).toEqual(other)

    await page.keyboard.press("Escape")
    await settle(page)
    expect(await pinPosition(page, "가려진 이웃")).toEqual(other)
    expect(await panCount(page)).toBe(0)
    await expect(areaSearch(page)).toHaveCount(0)
    expect(searches).toHaveLength(sent)
  })
}

test("a second covered place moves the map again, and a visible one does not", async ({ page }) => {
  await openPins(page)
  await openFromList(page, "가려진 식당")
  await expect.poll(() => isPinOnTop(page, "가려진 식당")).toBe(true)
  await settle(page)
  await pin(page, "위쪽 식당").click()
  await settle(page)
  expect(await panCount(page)).toBe(1)

  await page.keyboard.press("Escape")
  // The first move lifted this pin too, so bring it back under the cards.
  await dragMap(page, 0.25)
  await openFromList(page, "가려진 이웃")
  await expect.poll(() => isPinOnTop(page, "가려진 이웃")).toBe(true)
  await settle(page)
  expect(await panCount(page)).toBe(2)
})

test("a visitor's own move still offers a new search before and after a reveal", async ({
  page,
}) => {
  const searches = await openPins(page)
  const sent = searches.length
  await dragMap(page, 0.1)
  await expect(areaSearch(page)).toBeVisible()
  await openFromList(page, "가려진 식당")
  await expect.poll(() => isPinOnTop(page, "가려진 식당")).toBe(true)
  await settle(page)
  await expect(areaSearch(page)).toBeVisible()
  // The button sits above the card, and the pin has to clear both.
  const button = await areaSearch(page).boundingBox()
  expect((await pinPosition(page, "가려진 식당")).bottom).toBeLessThan((button?.y ?? 0) + 8)

  // Back to the searched area, apart from the move that the app made itself.
  await dragMap(page, -0.1)
  await expect(areaSearch(page)).toHaveCount(0)
  await dragMap(page, 0.1)
  await expect(areaSearch(page)).toBeVisible()
  expect(searches).toHaveLength(sent)
})

test("a place opened before the map is ready is revealed once it is", async ({ page }) => {
  const sdk = createGate()
  await page.route("https://oapi.map.naver.com/**", async (route) => {
    await sdk.opened
    await route.fallback()
  })
  await openPins(page)
  await openFromList(page, "가려진 식당")
  await expect(page.getByRole("heading", { level: 2, name: "가려진 식당" })).toBeVisible()
  sdk.open()
  await expect(pin(page, "가려진 식당")).toBeAttached()
  await expect.poll(() => isPinOnTop(page, "가려진 식당")).toBe(true)
  await expect(areaSearch(page)).toHaveCount(0)
})

test("the map jumps instead of gliding when the visitor prefers less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await openPins(page)
  await openFromList(page, "가려진 식당")
  await expect.poll(() => isPinOnTop(page, "가려진 식당")).toBe(true)
  expect(await panCount(page)).toBe(0)
})

test("a move that the SDK refuses keeps the map and the opened place", async ({ page }) => {
  await openPins(page)
  const before = await pinPosition(page, "가려진 이웃")
  await page.evaluate(() => {
    const { __healthMapTestMaps: maps } = window as unknown as {
      __healthMapTestMaps: { getProjection: () => unknown }[]
    }
    for (const map of maps)
      map.getProjection = () => {
        throw new Error("The projection is missing")
      }
  })
  await openFromList(page, "가려진 식당")
  await expect(page.getByRole("heading", { level: 2, name: "가려진 식당" })).toBeFocused()
  await settle(page)
  expect(await pinPosition(page, "가려진 이웃")).toEqual(before)
  await expect(areaSearch(page)).toHaveCount(0)
})

test("a rebuilt map forgets how far the app had moved the last one", async ({ page }) => {
  await openPins(page)
  // Too short to offer a new search, but from here on every move is compared.
  await dragMap(page, 0.01)
  await openFromList(page, "가려진 식당")
  await expect.poll(() => isPinOnTop(page, "가려진 식당")).toBe(true)
  await expect(areaSearch(page)).toHaveCount(0)

  await page.evaluate(() =>
    (window as unknown as { navermap_authFailure: () => void }).navermap_authFailure(),
  )
  await page.getByRole("button", { name: "다시 시도", exact: true }).click()
  await expect.poll(() => isPinOnTop(page, "가려진 식당")).toBe(true)
  await settle(page)
  await expect(areaSearch(page)).toHaveCount(0)
})

firstVisitTest(
  "the pin clears the unanswered consent card, or waits for the answer",
  async ({ page }) => {
    for (const viewport of [MOBILE, { width: 320, height: 568 }]) {
      await openPins(page, viewport)
      await openFromList(page, "가려진 식당")
      const banner = page.getByRole("region", { name: "익명 이용 통계" })
      await expect(banner).toBeVisible()
      if (viewport === MOBILE) await expect.poll(() => isPinOnTop(page, "가려진 식당")).toBe(true)
      await banner.getByRole("button", { name: "거부", exact: true }).click()
      await expect(banner).toBeHidden()
      await expect.poll(() => isPinOnTop(page, "가려진 식당")).toBe(true)
      await expect(areaSearch(page)).toHaveCount(0)
      await expect(collapseResults(page)).toHaveCount(0)
      await page.evaluate(() => localStorage.clear())
    }
  },
)

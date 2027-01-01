import type { Page } from "@playwright/test"
import type { DiscoveryPlaceResultDto, DiscoveryPlacesResponse } from "../../lib/discovery/dto"
import { expect, test } from "./map-test"
import {
  collapseResults,
  DESKTOP,
  expandResults,
  fetchCatalog,
  MOBILE,
  openMap,
  paginateCatalog,
  placeCard,
  placeCards,
  resultCount,
  routeCatalog,
  search,
} from "./places-support"

const matchingMenus = (page: Page) => page.getByRole("region", { name: "메뉴", exact: true })
const placeTitle = (page: Page, name: string) => page.getByRole("heading", { level: 2, name })
const closePlace = (page: Page) => page.getByRole("button", { name: "장소 닫기", exact: true })
const leavePlace = (page: Page) =>
  page.getByRole("button", { name: "장소에서 돌아가기", exact: true })
const markerFor = (page: Page, name: string) =>
  page.getByTestId("food-map-naver-map").getByRole("button", { name })

/** Serves one replaced place, in both the result list and its detail. */
const servePlace = async (
  page: Page,
  catalog: DiscoveryPlacesResponse,
  result: DiscoveryPlaceResultDto,
  others: readonly DiscoveryPlaceResultDto[] = [],
) => {
  await routeCatalog(page, "places", (route) =>
    route.fulfill({
      json: {
        ...catalog,
        nextCursor: null,
        results: [result, ...others],
        total: 1 + others.length,
      },
    }),
  )
  await page.route("**/api/places/*", (route) =>
    route.fulfill({
      json: {
        catalogVersion: catalog.catalogVersion,
        menus: result.menus,
        place: result.place,
      },
    }),
  )
}

const serveMenus = async (page: Page, count: number) => {
  const { catalog, first } = await fetchCatalog(page.request)
  const [menu] = first.menus
  if (menu === undefined) throw new Error("The test place has no menu")
  const menus = Array.from({ length: count }, (_, index) => ({
    ...menu,
    id: `10000000-0000-4000-8000-${String(index + 20).padStart(12, "0")}` as typeof menu.id,
    name: `검증 메뉴 ${index + 1}`,
  }))
  const result = { ...first, matchingMenuIds: menus.map(({ id }) => id), menus }
  await servePlace(page, catalog, result, catalog.results.slice(1))
  return result
}

const serveLongList = async (page: Page) => {
  const { catalog, first } = await fetchCatalog(page.request)
  const others = Array.from({ length: 29 }, (_, index) => ({
    ...first,
    place: {
      ...first.place,
      id: `30000000-0000-4000-8000-${String(index).padStart(12, "0")}` as typeof first.place.id,
      name: `검증 식당 ${index + 2}`,
    },
  }))
  await servePlace(page, catalog, first, others)
}

/**
 * The list position now, or at the next click, because clicking a card may itself scroll the list.
 * Measures whichever element really scrolls, so a layout change cannot hide a miss.
 */
const listScrollTop = (page: Page, when: "now" | "at click") =>
  page.evaluate((moment) => {
    const read = (start: Element | null) => {
      let scroller = start
      while (scroller && !["auto", "scroll"].includes(getComputedStyle(scroller).overflowY))
        scroller = scroller.parentElement
      if (scroller === null) throw new Error("The list has no scrolling ancestor")
      return scroller.scrollTop
    }
    if (moment === "now") return read(document.querySelector("[data-food-map-place-id]"))
    return new Promise<number>((resolve) => {
      const report = (event: Event) => resolve(read(event.target as Element))
      document.addEventListener("click", report, { capture: true, once: true })
    })
  }, when)

test("discovery, place actions, and suggestion context connect without sending anything", async ({
  page,
}) => {
  const sent: string[] = []
  page.on("request", (request) => {
    const url = new URL(request.url())
    if (url.port === "3498" || (url.pathname === "/api/suggestions" && request.method() === "POST"))
      sent.push(request.url())
  })
  await paginateCatalog(page)
  await openMap(page)
  await search(page).fill("그릇")
  await expect(resultCount(page)).toHaveText("2곳 중 1곳")
  await page.getByRole("button", { name: "장소 더 보기" }).click()
  await expect(placeCards(page)).toHaveCount(2)
  await expect(resultCount(page)).toHaveText("2곳")

  const name = "새싹 네모식당"
  const card = placeCard(page, name)
  await card.click()
  await expect(placeTitle(page, name)).toBeVisible()
  for (const link of ["장소 정보 보기", `${name} 길찾기`])
    await expect(page.getByRole("link", { name: link, exact: true })).toHaveAttribute(
      "href",
      /^https:\/\/map\.naver\.com\//u,
    )
  await page.getByRole("link", { name: "바뀐 메뉴 알려주기" }).click()
  await expect(page).toHaveURL("/suggest?placeId=6dd657be-fc3b-4bb8-8e67-fabbee0f2e01")
  await expect(page.getByRole("heading", { level: 1, name: "바뀐 메뉴 알려주기" })).toBeVisible()
  await expect(page.getByText(name, { exact: true })).toBeVisible()
  await expect(page.getByText("서울 강남구 테스트로 1", { exact: true })).toBeVisible()

  await page.goBack()
  await search(page).fill("그릇")
  await card.click()
  await leavePlace(page).click()
  await expect(card).toBeFocused()
  expect(sent).toEqual([])
})

test("detail actions precede long menus, which open three at a time", async ({ page }) => {
  const { place } = await serveMenus(page, 5)
  await openMap(page, { width: 375, height: 640 })
  await expandResults(page).click()
  await placeCard(page, place.name).click()
  await page.getByRole("button", { name: "메뉴 펼치기", exact: true }).click()
  await expect(matchingMenus(page).getByRole("listitem")).toHaveCount(3)
  await matchingMenus(page)
    .getByRole("button", { name: /메뉴 \d+개 더 보기/u })
    .click()
  await expect(matchingMenus(page).getByRole("listitem")).toHaveCount(5)
  const actions = await page.getByRole("link", { name: `${place.name} 길찾기` }).boundingBox()
  const menus = await matchingMenus(page).boundingBox()
  expect(actions?.y).toBeLessThan(menus?.y ?? 0)
})

for (const viewport of [DESKTOP, { width: 1280, height: 580 }, MOBILE]) {
  test(`closing a place returns to the same list position at ${viewport.width}x${viewport.height}`, async ({
    page,
  }) => {
    await serveLongList(page)
    await openMap(page, viewport)
    if (viewport === MOBILE) await expandResults(page).click()
    const card = placeCards(page).nth(20)

    for (const close of [
      () => page.keyboard.press("Escape"),
      () => (viewport === MOBILE ? closePlace(page) : leavePlace(page)).click(),
    ]) {
      const [scrollTop] = await Promise.all([listScrollTop(page, "at click"), card.click()])
      expect(scrollTop).toBeGreaterThan(viewport.height)
      await expect(placeCards(page)).toHaveCount(0)
      await close()
      await expect(card).toBeFocused()
      await expect.poll(() => listScrollTop(page, "now")).toBe(scrollTop)
      await expect(card).toBeInViewport()
    }
  })
}

for (const engine of ["this browser", "a browser that scrolls reversed columns"]) {
  test(`showing a card in the collapsed sheet does not push the app off the screen in ${engine}`, async ({
    page,
  }) => {
    await openMap(page, MOBILE)
    const stage = page.getByTestId("food-map-stage")
    // WebKit can scroll to what hangs below a reversed column, as any browser can in a plain one.
    if (engine !== "this browser")
      await stage.evaluate((map) =>
        map.parentElement?.style.setProperty("flex-direction", "column"),
      )
    const positions = async () => [await search(page).boundingBox(), await stage.boundingBox()]
    const before = await positions()
    await placeCards(page)
      .first()
      .evaluate((card) => card.scrollIntoView())
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)))
    expect(await positions()).toEqual(before)
  })
}

for (const viewport of [DESKTOP, MOBILE]) {
  test(`images below the visible results load early at width ${viewport.width}`, async ({
    page,
  }) => {
    await openMap(page, viewport)
    const images = placeCards(page).locator("img")
    await expect(images.last()).not.toBeInViewport()

    await expect
      .poll(() =>
        images.evaluateAll((all) =>
          all.every((image) => image instanceof HTMLImageElement && image.naturalWidth > 0),
        ),
      )
      .toBe(true)
  })
}

test("rapid open and close cycles focus the title, then the visible card, without errors", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  page.on("pageerror", (error) => errors.push(error.message))
  await openMap(page, MOBILE)
  await expandResults(page).click()
  const card = placeCard(page, "새싹 네모식당")
  for (const close of [
    () => page.keyboard.press("Escape"),
    () => closePlace(page).click(),
    () => page.keyboard.press("Escape"),
  ]) {
    await card.click()
    await expect(placeTitle(page, "새싹 네모식당")).toBeFocused()
    await close()
    await expect(card).toBeFocused()
    await expect(card).toBeInViewport()
    await expect(collapseResults(page)).toBeVisible()
  }
  expect(errors).toEqual([])
})

test("marker-origin Escape keeps the drawer collapsed and returns focus to the marker", async ({
  page,
}) => {
  await openMap(page, MOBILE)
  const marker = markerFor(page, "구름 도시락 공방")
  await marker.click()
  await expect(placeTitle(page, "구름 도시락 공방")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(expandResults(page)).toBeVisible()
  await expect(marker).toBeFocused()
})

test("a one-menu detail at 200 percent keeps its actions without an expander or image", async ({
  page,
}) => {
  const { place } = await serveMenus(page, 1)
  await openMap(page)
  await page.evaluate(() => {
    document.documentElement.style.zoom = "200%"
  })
  await placeCard(page, place.name).click()

  const title = placeTitle(page, place.name)
  await expect(title).toBeVisible()
  await expect(page.getByRole("link", { name: "장소 정보 보기", exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: `${place.name} 길찾기` })).toBeVisible()
  await expect(matchingMenus(page).getByRole("button", { name: /더 보기/u })).toHaveCount(0)
  await expect(page.locator("figure img")).toHaveCount(0)
  expect(await title.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
})

test("only the results panel scrolls on desktop", async ({ page }) => {
  await serveLongList(page)
  await openMap(page)
  const title = page.getByRole("heading", { level: 2, name: "검색 결과" })
  const before = await title.boundingBox()
  await placeCards(page).last().scrollIntoViewIfNeeded()

  expect(await listScrollTop(page, "now")).toBeGreaterThan(0)
  expect(await title.boundingBox()).toEqual(before)
  expect(
    await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight),
  ).toBe(false)
})

test("an image that belongs to another menu is not shown for the matching one", async ({
  page,
}) => {
  const { catalog, first } = await fetchCatalog(page.request)
  const [matching, other] = first.menus
  if (matching === undefined || other === undefined)
    throw new TypeError("Expected a place with two matching menus")
  await servePlace(page, catalog, {
    ...first,
    matchingMenuIds: [matching.id],
    menus: first.menus.map((menu) => ({
      ...menu,
      branchApplicability: "brand_common_unverified",
      applicabilityNotice: "브랜드 공통 메뉴 · 지점별 판매 확인 필요",
    })),
    place: {
      ...first.place,
      media: [
        {
          url: "https://salady.com/test-wrong-menu.jpg",
          alt: "다른 메뉴",
          sourceUrl: "https://salady.com/",
          scope: "brand",
          usageApproved: true,
          subject: "menu",
          menuIds: [other.id],
          attribution: "Salady",
        },
      ],
    },
  })
  await openMap(page)
  const card = placeCards(page).first()
  await card.click()
  await expect(matchingMenus(page)).toBeVisible()
  await expect(page.getByRole("img", { name: "다른 메뉴" })).toHaveCount(0)
  await expect(page.getByRole("link", { name: /길찾기/u })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(card).toBeFocused()
})

for (const viewport of [DESKTOP, MOBILE]) {
  test(`a store without branch menus opens honestly at ${viewport.width}px`, async ({ page }) => {
    const { catalog, first } = await fetchCatalog(page.request)
    const name = "서브웨이 테스트점"
    await servePlace(page, catalog, {
      matchingMenuIds: [],
      menus: [],
      place: {
        ...first.place,
        brandId: "subway",
        listingKind: "store_only",
        media: [],
        name,
        naverPlaceUrl: null,
        officialStoreUrl: "https://www.subway.co.kr/storeDetail?franchiseNo=1",
        storeDescription: "서브웨이 · 샌드위치·샐러드 매장",
      },
    })
    await openMap(page, viewport)
    const card = placeCard(page, name)
    const marker = markerFor(page, name)
    const icon = marker.locator("img[data-test-marker-icon]")
    const store = page.locator("p").filter({ hasText: "서브웨이 · 샌드위치·샐러드 매장" })
    const isMobile = viewport === MOBILE
    if (isMobile) await expandResults(page).click()

    await expect(icon).toHaveAttribute("src", "/markers/food-map-salad_poke.svg")
    await expect(card.locator('[data-category="salad_poke"]')).toHaveText("샐러드·포케")
    await expect(card).toContainText("지점별 상세 메뉴 미등록")
    await card.click()
    await expect(icon).toHaveAttribute("src", "/markers/food-map-salad_poke-selected.svg")
    await expect(store.locator('[data-category="salad_poke"]')).toHaveText("샐러드·포케")
    await expect(store).toContainText("이 지점의 상세 메뉴는 아직 등록되지 않았어요.")
    await expect(matchingMenus(page)).toHaveCount(0)
    await expect(page.getByText(/^장소 정보는 서브웨이 공식 사이트/u)).toBeAttached()
    await expect(page.getByRole("link", { name: "장소 정보 보기" })).toHaveAttribute(
      "href",
      "https://www.subway.co.kr/storeDetail?franchiseNo=1",
    )
    await expect(page.getByRole("link", { name: /길찾기/u })).toHaveAttribute(
      "href",
      /^https:\/\/map\.naver\.com\/index\.nhn\?/u,
    )
    await (isMobile ? closePlace(page) : leavePlace(page)).click()
    await expect(card).toBeFocused()

    await page.getByRole("button", { name: "샐러드·포케 필터" }).click()
    await expect(card).toContainText("지점별 상세 메뉴 미등록")
    await expect(icon).toHaveAttribute("src", "/markers/food-map-salad_poke.svg")
    if (isMobile) await collapseResults(page).click()
    await marker.click()
    await expect(icon).toHaveAttribute("src", "/markers/food-map-salad_poke-selected.svg")
    await expect(store).toContainText("이 지점의 상세 메뉴는 아직 등록되지 않았어요.")
  })
}

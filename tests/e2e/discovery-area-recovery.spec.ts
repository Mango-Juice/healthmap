import type { Page } from "@playwright/test"
import type { DiscoveryPlacesResponse } from "../../lib/discovery/dto"
import { expect, test } from "./map-test"
import {
  collapseResults,
  DESKTOP,
  fetchCatalog,
  placeCard,
  placeCards,
  resultCount,
  retryPlaces,
  routeCatalog,
  search,
  unavailable,
} from "./places-support"

const NARROW = { width: 375, height: 760 }
const emptyPage = (catalog: DiscoveryPlacesResponse) => ({
  ...catalog,
  results: [],
  total: 0,
  nextCursor: null,
})

type OutsideRegion = Readonly<{ id: string; count: number; latitude: number; longitude: number }>

/** Serves no nearby match for a query, and one renamed place inside the given region. */
const serveOutsideRegion = async (
  page: Page,
  { catalog, first }: Awaited<ReturnType<typeof fetchCatalog>>,
  query: string,
  name: string,
  regions: readonly [OutsideRegion, ...OutsideRegion[]],
) => {
  const [{ id: region, latitude, longitude }] = regions
  const place = { ...first.place, name, address: region, region, latitude, longitude }
  await routeCatalog(page, "regions", (route, params) =>
    params.get("query") === query
      ? route.fulfill({
          json: {
            catalogVersion: catalog.catalogVersion,
            total: regions.reduce((total, { count }) => total + count, 0),
            regions: regions.map(({ id, count, ...point }) => ({
              id,
              label: id,
              count,
              bounds: { southWest: point, northEast: point },
            })),
          },
        })
      : route.continue(),
  )
  await routeCatalog(page, "places", (route, params) => {
    if (params.get("query") !== query) return route.continue()
    if (params.get("region") !== region) return route.fulfill({ json: emptyPage(catalog) })
    return route.fulfill({
      json: {
        ...catalog,
        sortBasis: "region_center",
        sortOrigin: { latitude, longitude },
        results: [{ ...first, place }],
        total: 1,
        nextCursor: null,
      },
    })
  })
}

test("one outside region is recovered, fitted, and focused on both layouts", async ({
  page,
  request,
}) => {
  await serveOutsideRegion(page, await fetchCatalog(request), "성수", "성수 건강식당", [
    { id: "서울 성동구", count: 1, latitude: 37.5446, longitude: 127.0558 },
  ])
  for (const viewport of [NARROW, DESKTOP]) {
    await page.setViewportSize(viewport)
    await page.goto("/")
    await search(page).fill("성수")
    await page.getByRole("button", { name: "현재 지도 밖 1곳 보기" }).click()

    await expect(placeCard(page, "성수 건강식당")).toBeVisible()
    await expect(page.getByRole("button", { name: "성수 건강식당", exact: true })).toBeVisible()
    await expect(resultCount(page)).toHaveText("1곳")
    await expect(page.getByTestId("food-map-naver-map")).toHaveAttribute(
      "data-fit-bounds",
      /"maxZoom":15/u,
    )
    await expect(
      viewport === NARROW
        ? collapseResults(page)
        : page.getByRole("heading", { name: "검색 결과", exact: true }),
    ).toBeFocused()
  }
})

test("multiple outside regions require an explicit region choice", async ({ page, request }) => {
  await serveOutsideRegion(page, await fetchCatalog(request), "서면", "서면 균형식당", [
    { id: "부산 부산진구", count: 1, latitude: 35.1577, longitude: 129.059 },
    { id: "서울 영등포구", count: 2, latitude: 37.525, longitude: 126.92 },
  ])
  await page.setViewportSize(NARROW)
  await page.goto("/")
  await search(page).fill("서면")

  await page.getByRole("button", { name: "현재 지도 밖 3곳 보기" }).click()
  await expect(page.getByRole("heading", { name: "지도 밖 결과" })).toBeFocused()
  await expect(page.getByRole("button", { name: "서울 영등포구 2곳" })).toBeVisible()
  await page.getByRole("button", { name: "부산 부산진구 1곳" }).click()
  await expect(placeCard(page, "서면 균형식당")).toBeVisible()
  await expect(collapseResults(page)).toBeFocused()
})

test("choosing the same outside region again opens and focuses the sheet again", async ({
  page,
  request,
}) => {
  const { catalog, first } = await fetchCatalog(request)
  await serveOutsideRegion(page, { catalog, first }, "성수", "성수 건강식당", [
    { id: "서울 성동구", count: 1, latitude: 37.5446, longitude: 127.0558 },
  ])
  // The region list can be newer than the places, so the chosen region may turn out empty.
  await routeCatalog(page, "places", (route) => route.fulfill({ json: emptyPage(catalog) }))
  await page.setViewportSize(NARROW)
  await page.goto("/")
  await search(page).fill("성수")
  const outside = page.getByRole("button", { name: "현재 지도 밖 1곳 보기" })

  for (const _choice of ["first", "again"]) {
    await outside.click()
    await expect(collapseResults(page)).toBeFocused()
    await collapseResults(page).click()
  }
})

test("no match anywhere and a failed region lookup stay distinct, and the lookup retries", async ({
  page,
  request,
}) => {
  const { catalog } = await fetchCatalog(request)
  let regions: "empty" | "failing" | "available" = "empty"
  await routeCatalog(page, "places", (route) => route.fulfill({ json: emptyPage(catalog) }))
  await routeCatalog(page, "regions", (route) => {
    if (regions === "failing") return unavailable(route)
    if (regions === "available") return route.continue()
    return route.fulfill({
      json: { catalogVersion: catalog.catalogVersion, total: 0, regions: [] },
    })
  })
  await page.goto("/")
  const nothingFound = page.getByText("이 지역에서 찾은 곳이 없어요.")
  await expect(nothingFound).toBeVisible()
  await expect(page.getByText("지도를 옮겨보세요.")).toBeVisible()
  await expect(page.getByRole("button", { name: /현재 지도 밖/u })).toHaveCount(0)

  regions = "failing"
  await search(page).fill("식당")
  const retry = page.getByRole("button", { name: "지도 밖 결과 다시 확인" })
  await expect(retry).toBeVisible()
  await expect(nothingFound).toHaveCount(0)

  regions = "available"
  await retry.click()
  await expect(page.getByRole("button", { name: /현재 지도 밖/u })).toBeVisible()
})

test("a failed region lookup does not replace good local results", async ({ page }) => {
  await routeCatalog(page, "regions", unavailable)
  await page.goto("/")
  await expect(placeCards(page).first()).toBeVisible()
  await expect(page.getByRole("button", { name: "지도 밖 결과 다시 확인" })).toHaveCount(0)
  await expect(retryPlaces(page)).toHaveCount(0)
})

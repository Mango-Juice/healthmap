import type { APIRequestContext, Page, Route } from "@playwright/test"
import { DiscoveryPlacesResponseSchema } from "../../lib/discovery/dto"
import { expect } from "./map-test"

export const search = (page: Page) => page.getByRole("searchbox", { name: "가게나 메뉴 검색" })
export const placeCards = (page: Page) => page.locator("[data-food-map-place-id]")
export const placeCard = (page: Page, name: string) =>
  page.getByRole("button", { name: `${name} 자세히 보기` })
export const resultCount = (page: Page) => page.getByLabel("검색 결과 수")
export const expandResults = (page: Page) =>
  page.getByRole("button", { name: "검색 결과 펼치기", exact: true })
export const collapseResults = (page: Page) =>
  page.getByRole("button", { name: "검색 결과 접기", exact: true })
export const retryPlaces = (page: Page) => page.getByRole("button", { name: "장소 다시 불러오기" })

export const MOBILE = { width: 375, height: 812 }
export const DESKTOP = { width: 1280, height: 800 }

export const openMap = async (page: Page, viewport = DESKTOP): Promise<void> => {
  await page.setViewportSize(viewport)
  await page.goto("/")
  await expect(placeCards(page).first()).toBeAttached()
}

/** Holds a mocked response until the test opens it. */
export const createGate = () => {
  let open = (): void => undefined
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  return { open, opened }
}

/** Intercepts one kind of catalog request and lets the other reach the test server. */
export const routeCatalog = (
  page: Page,
  mode: "places" | "regions",
  handler: (route: Route, params: URLSearchParams) => Promise<unknown> | unknown,
) =>
  page.route("**/api/places?**", async (route) => {
    const params = new URL(route.request().url()).searchParams
    if (params.get("mode") === mode) await handler(route, params)
    else await route.fallback()
  })

export const unavailable = (route: Route) =>
  route.fulfill({ status: 503, json: { error: "catalog_unavailable", retry: true } })

export const fetchCatalog = async (request: APIRequestContext) => {
  const response = await request.get("/api/places?mode=places&limit=50")
  const catalog = DiscoveryPlacesResponseSchema.parse(await response.json())
  const [first] = catalog.results
  if (first === undefined) throw new TypeError("The test catalog is empty")
  return { catalog, first }
}

/** Splits the catalog into a one-place first page and a one-place last page. */
export const paginateCatalog = (page: Page) =>
  routeCatalog(page, "places", async (route, params) => {
    const url = new URL(route.request().url())
    url.searchParams.delete("cursor")
    const response = await route.fetch({ url: url.toString() })
    const catalog = DiscoveryPlacesResponseSchema.parse(await response.json())
    await route.fulfill({
      json: params.has("cursor")
        ? { ...catalog, results: catalog.results.slice(1, 2), nextCursor: null }
        : { ...catalog, results: catalog.results.slice(0, 1), nextCursor: "page-2" },
    })
  })

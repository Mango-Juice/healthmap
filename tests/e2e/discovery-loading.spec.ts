import { analyticsTest } from "./analytics-transport"
import { expect, test } from "./map-test"
import {
  createGate,
  DESKTOP,
  expandResults,
  MOBILE,
  openMap,
  placeCards,
  resultCount,
  retryPlaces,
  routeCatalog,
  search,
  unavailable,
} from "./places-support"

const LOADING = "장소를 찾고 있어요."
const DETAIL_LOADING = "상세 정보를 확인하고 있어요."

test("a slow place query keeps visible progress until results arrive", async ({ page }) => {
  const response = createGate()
  await routeCatalog(page, "places", async (route) => {
    await response.opened
    await route.continue()
  })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize(MOBILE)
  await page.goto("/")
  await expandResults(page).click()

  const status = page.getByText(LOADING, { exact: true })
  await expect(status).toBeVisible()
  const indicator = page.getByTestId("discovery-loading-indicator").last()
  await expect(indicator).toBeVisible()
  await expect(indicator).toHaveCSS("animation-name", "none")
  await expect(indicator).toHaveCSS("width", "16px")
  await expect(indicator).toHaveCSS("height", "16px")
  await expect(indicator).toHaveCSS("border-top", "2px solid rgb(24, 86, 59)")
  await expect(indicator).toHaveCSS("border-right", "2px solid rgb(152, 187, 165)")
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await expect(indicator).not.toHaveCSS("animation-name", "none")
  response.open()
  await expect(status).toBeHidden()
  await expect(resultCount(page)).toHaveText(/^\d+곳 중 \d+곳$/u)
})

test("a place request that never answers becomes a retryable error", async ({ page }) => {
  test.setTimeout(20_000)
  await routeCatalog(page, "places", () => new Promise(() => undefined))
  await page.goto("/")

  await expect(page.getByText(LOADING, { exact: true })).toBeVisible()
  await expect(
    page.getByRole("alert").filter({ hasText: "장소를 불러오지 못했어요." }),
  ).toBeVisible({ timeout: 12_000 })
  await expect(retryPlaces(page)).toBeVisible()
})

test("failed first and changed queries stop progress and recover on retry", async ({ page }) => {
  let failing = true
  await routeCatalog(page, "places", (route) => (failing ? unavailable(route) : route.continue()))
  await page.goto("/")
  await expect(retryPlaces(page)).toBeVisible()
  failing = false
  await retryPlaces(page).click()
  await expect(placeCards(page).first()).toBeVisible()

  failing = true
  await search(page).fill("실패")
  await expect(
    page.getByRole("alert").filter({ hasText: "장소를 불러오지 못했어요." }),
  ).toBeVisible()
  await expect(resultCount(page)).not.toHaveText("찾는 중")
  await expect(page.getByTestId("discovery-loading-indicator")).toHaveCount(0)
  failing = false
  await retryPlaces(page).click()
  await expect(resultCount(page)).toHaveText("0곳 중 0곳")
})

analyticsTest(
  "first-entry 503s recover automatically while loading stays visible and only success is reported",
  async ({ page, transport }) => {
    const requests = { places: 0, regions: 0 }
    const retry = createGate()
    for (const mode of ["places", "regions"] as const)
      await routeCatalog(page, mode, async (route) => {
        requests[mode] += 1
        if (requests[mode] === 1) return unavailable(route)
        await retry.opened
        return route.continue()
      })
    await page.goto("/")

    await expect.poll(() => requests).toEqual({ places: 2, regions: 2 })
    await expect(page.getByText(LOADING, { exact: true })).toBeVisible()
    await expect(retryPlaces(page)).toHaveCount(0)
    retry.open()
    await expect(placeCards(page).first()).toBeVisible()
    await expect(page.getByText(LOADING, { exact: true })).toBeHidden()
    await transport.waitForCount("catalog_result_received", 1)
    expect(transport.sent("catalog_request_failed")).toHaveLength(0)
    expect(requests).toEqual({ places: 2, regions: 2 })
  },
)

test("a single database timeout still ends in results without an error screen", async ({
  page,
}) => {
  await openMap(page)
  const statuses: number[] = []
  page.on("response", (response) => {
    const url = new URL(response.url())
    if (url.pathname === "/api/places" && url.searchParams.get("mode") !== "regions")
      statuses.push(response.status())
  })
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.body.textContent.includes("장소를 불러오지 못했어요."))
        document.body.dataset["sawError"] = "true"
    }).observe(document.body, { childList: true, subtree: true })
  })

  // A new query each time, because a retry shares the servers and their caches with the first try.
  await search(page).fill(`세 가지 균형 접시 cold-${crypto.randomUUID()}`)

  await expect(resultCount(page)).toHaveText("1곳 중 1곳")
  expect(statuses).toEqual([503, 200])
  await expect(page.locator("body")).not.toHaveAttribute("data-saw-error")
})

test("a first-entry network failure recovers without a manual retry", async ({ page }) => {
  let requests = 0
  await routeCatalog(page, "places", (route) => {
    requests += 1
    return requests === 1 ? route.abort("failed") : route.continue()
  })
  await openMap(page)
  await expect(retryPlaces(page)).toHaveCount(0)
  expect(requests).toBe(2)
})

test("a transient detail failure keeps the known summary and loading until recovery", async ({
  page,
}) => {
  let requests = 0
  const retry = createGate()
  await page.route("**/api/places/*", async (route) => {
    requests += 1
    if (requests === 1) return unavailable(route)
    await retry.opened
    return route.continue()
  })
  await openMap(page)
  await placeCards(page).first().click()

  await expect.poll(() => requests).toBe(2)
  const loading = page.getByText(DETAIL_LOADING, { exact: true })
  await expect(loading).toBeVisible()
  await expect(page.getByRole("button", { name: "장소에서 돌아가기" })).toBeVisible()
  await expect(page.getByRole("button", { name: "상세 정보 다시 불러오기" })).toHaveCount(0)
  retry.open()
  await expect(loading).toBeHidden()
  await expect(page.getByRole("region", { name: "조건에 맞는 메뉴", exact: true })).toBeVisible()
  expect(requests).toBe(2)
})

test("malformed detail data becomes a retryable error", async ({ page }) => {
  const first = createGate()
  const retry = createGate()
  let malformed = true
  await page.route("**/api/places/*", async (route) => {
    if (malformed) {
      await first.opened
      malformed = false
      return route.fulfill({ json: {} })
    }
    await retry.opened
    return route.continue()
  })
  await openMap(page, DESKTOP)
  await placeCards(page).first().click()
  const loading = page.getByText(DETAIL_LOADING, { exact: true })
  await expect(loading).toBeVisible()
  first.open()

  const alert = page.getByRole("alert").filter({ hasText: "추가 정보를 불러오지 못했어요." })
  await expect(alert).toBeVisible()
  await page.getByRole("button", { name: "상세 정보 다시 불러오기" }).click()
  await expect(loading).toBeVisible()
  retry.open()
  await expect(loading).toBeHidden()
  await expect(alert).toHaveCount(0)
})

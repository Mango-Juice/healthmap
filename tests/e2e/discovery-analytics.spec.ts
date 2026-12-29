import { type AnalyticsTransport, analyticsTest as test } from "./analytics-transport"
import { expect } from "./map-test"
import {
  createGate,
  DESKTOP,
  expandResults,
  MOBILE,
  openMap,
  paginateCatalog,
  placeCards,
  resultCount,
  retryPlaces,
  routeCatalog,
  search,
  unavailable,
} from "./places-support"

const RAINBOW = "무지개 한그릇 연구소"
const RECEIVED = "catalog_result_received"

const searchResults = (transport: AnalyticsTransport) =>
  transport.sent(RECEIVED).filter((properties) => properties["query_kind"] === "search")

test("search analytics waits for success and deduplicates retry, equivalent text, and rerender", async ({
  page,
  transport,
}) => {
  let failures = 0
  await routeCatalog(page, "places", (route, params) => {
    if (failures === 2 || params.get("query") !== RAINBOW) return route.continue()
    failures += 1
    return unavailable(route)
  })
  await openMap(page)

  await search(page).fill("무")
  await search(page).fill(RAINBOW)
  await expect(retryPlaces(page)).toBeVisible()
  expect(failures).toBe(2)
  expect(transport.sent("search_used")).toHaveLength(0)
  await transport.waitFor("catalog_request_failed", { query_kind: "search", reason: "http" })
  await retryPlaces(page).click()
  await expect(resultCount(page)).toHaveText("1곳 중 1곳")
  await transport.waitFor("search_used", { result_count_bucket: "1_5" })
  await search(page).fill(`  ${RAINBOW}  `)
  await expect(resultCount(page)).toHaveText("1곳 중 1곳")
  await page.setViewportSize({ width: 900, height: 800 })
  await expect(resultCount(page)).toHaveText("1곳 중 1곳")

  expect(transport.sent("search_used")).toHaveLength(1)
  await search(page).fill("샐러드")
  await transport.waitForCount("search_used", 2)
  await search(page).fill("")
  await search(page).fill(RAINBOW)
  await transport.waitForCount("search_used", 3)
  expect(transport.sent("map_viewed")).toHaveLength(1)
})

test.describe("a visitor who denies location", () => {
  test.use({ location: "denied" })

  test("denied location is reported and leaves the catalog usable", async ({ page, transport }) => {
    await openMap(page)

    await transport.waitFor("location_resolved", { outcome: "denied" })
    await expect(search(page)).toBeEnabled()
    await expect(resultCount(page)).toHaveText(/^\d+곳 중 \d+곳$/u)
  })
})

test("map selection and an explicit moved-area commit emit only bounded actions", async ({
  page,
  transport,
}) => {
  await openMap(page)
  await page.getByRole("button", { name: "구름 도시락 공방", exact: true }).click()
  await transport.waitFor("place_opened", {
    place_id: "d5e59fb4-ca69-4958-866e-5930163aad05",
    source: "map",
  })
  await page.keyboard.press("Escape")

  const box = await page.getByTestId("food-map-stage").boundingBox()
  if (box === null) throw new TypeError("expected visible map stage")
  await page.mouse.move(box.x + 10, box.y + 10)
  await page.mouse.down()
  await page.mouse.move(box.x + 30, box.y + 30)
  await page.mouse.up()
  await page.evaluate(() => {
    const { __healthMapTestMaps: maps } = window as unknown as {
      __healthMapTestMaps: { setTestBounds: (southWest: object, northEast: object) => void }[]
    }
    maps[0]?.setTestBounds(
      { latitude: 37.53, longitude: 126.94 },
      { latitude: 37.54, longitude: 126.95 },
    )
  })
  const received = transport.sent(RECEIVED).length
  await page.getByRole("button", { name: "이 지역 재검색" }).click()
  await transport.waitFor("search_area_applied", {})
  await transport.waitForCount(RECEIVED, received + 1)
  expect(transport.sent(RECEIVED).at(-1)).toMatchObject({ query_kind: "browse", filter: "all" })
})

test("each deliberate discovery action sends one private event", async ({ page, transport }) => {
  await openMap(page, MOBILE)

  await transport.waitFor("map_viewed", { source: "direct" })
  await transport.waitFor("location_resolved", { outcome: "resolved" })
  await transport.waitForCount(RECEIVED, 1)
  expect(transport.sent(RECEIVED)).toEqual([
    { query_kind: "browse", filter: "all", result_count_bucket: "1_5" },
  ])
  expect(transport.sent("map_viewed")).toHaveLength(1)
  await expandResults(page).click()
  await transport.waitFor("result_list_opened", {})

  for (const [index, [label, filter, bucket]] of (
    [
      ["채식 메뉴 필터", "plant_based", "1_5"],
      ["샐러드·포케 필터", "salad_poke", "1_5"],
      ["구이·찜 필터", "grilled_steamed", "0"],
      ["잡곡·현미 필터", "whole_grain", "1_5"],
      ["밥·도시락 필터", "rice", "0"],
      ["전체 필터", "all", "1_5"],
    ] as const
  ).entries()) {
    await page.getByRole("button", { name: label }).click()
    await transport.waitForCount(RECEIVED, index + 2)
    expect(transport.sent(RECEIVED).at(-1)).toEqual({
      query_kind: "browse",
      filter,
      result_count_bucket: bucket,
    })
  }

  for (const [query, count, bucket] of [
    [`  ${RAINBOW}  `, "1곳 중 1곳", "1_5"],
    ["결과가없는검색어", "0곳 중 0곳", "0"],
    [RAINBOW, "1곳 중 1곳", "1_5"],
  ] as const) {
    await search(page).fill(query)
    await expect(resultCount(page)).toHaveText(count)
    await transport.waitFor("search_used", { result_count_bucket: bucket })
    await transport.waitFor(RECEIVED, {
      query_kind: "search",
      filter: "all",
      result_count_bucket: bucket,
    })
  }

  await placeCards(page).first().click()
  const place_id = "970347d1-7b9f-4b7d-8cd9-3674148c0e02"
  await transport.waitFor("place_opened", { place_id, source: "list" })
  const popup = page.waitForEvent("popup")
  await page.getByRole("link", { name: /길찾기/u }).click()
  await (await popup).close()
  await transport.waitFor("directions_opened", { place_id, source: "naver_route" })
})

test("a late search response neither replaces the newer result nor reports one", async ({
  page,
  transport,
}) => {
  const stale = createGate()
  const delivered = createGate()
  await routeCatalog(page, "places", async (route, params) => {
    if (params.get("query") !== "샐러드") return route.continue()
    const response = await route.fetch()
    await stale.opened
    // The browser aborts a superseded request, so its late response may have no receiver.
    await route.fulfill({ response }).catch(() => undefined)
    delivered.open()
  })
  await openMap(page)
  const staleRequest = page.waitForRequest(
    (request) => new URL(request.url()).searchParams.get("query") === "샐러드",
  )

  await search(page).fill("샐러드")
  await staleRequest
  await expect(page.getByText("장소를 찾고 있어요.", { exact: true })).toBeVisible()
  await search(page).fill(RAINBOW)
  await expect(resultCount(page)).toHaveText("1곳 중 1곳")
  stale.open()
  await delivered.opened
  await transport.waitFor(RECEIVED, {
    query_kind: "search",
    filter: "all",
    result_count_bucket: "1_5",
  })

  await expect(search(page)).toHaveValue(RAINBOW)
  await expect(resultCount(page)).toHaveText("1곳 중 1곳")
  expect(searchResults(transport)).toHaveLength(1)
})

test("pagination does not emit another completed first-page result", async ({
  page,
  transport,
}) => {
  await paginateCatalog(page)
  await openMap(page)
  await transport.waitForCount(RECEIVED, 1)

  await page.getByRole("button", { name: "장소 더 보기" }).click()
  await expect(placeCards(page)).toHaveCount(2)
  await expect(page.getByRole("button", { name: "장소 더 보기" })).toHaveCount(0)

  expect(transport.sent(RECEIVED)).toHaveLength(1)
  expect(transport.sent("catalog_request_failed")).toHaveLength(0)
})

test("first-page provider failures use bounded reasons and leave retry usable", async ({
  page,
  transport,
}) => {
  let attempt = 0
  await routeCatalog(page, "places", (route, params) => {
    if (params.get("query") !== "실패") return route.continue()
    attempt += 1
    if (attempt <= 2) return unavailable(route)
    if (attempt === 3) return route.fulfill({ contentType: "application/json", body: "{" })
    if (attempt <= 5) return route.abort("failed")
    return route.continue()
  })
  await openMap(page)
  await search(page).fill("실패")

  for (const [reason, expectedAttempts] of [
    ["http", 2],
    ["invalid_response", 3],
    ["network", 5],
  ] as const) {
    await expect(retryPlaces(page)).toBeVisible()
    await transport.waitFor("catalog_request_failed", { query_kind: "search", reason })
    expect(attempt).toBe(expectedAttempts)
    await retryPlaces(page).click()
  }
  await expect(resultCount(page)).toHaveText("0곳 중 0곳")
  await transport.waitFor(RECEIVED, {
    query_kind: "search",
    filter: "all",
    result_count_bucket: "0",
  })
  expect(transport.sent("catalog_request_failed")).toHaveLength(3)
})

test("opt-out during a request prevents retroactive result replay", async ({ page, transport }) => {
  const pending = createGate()
  await routeCatalog(page, "places", async (route, params) => {
    if (params.get("query") === RAINBOW) await pending.opened
    await route.continue()
  })
  await openMap(page)
  const setOptOut = (value: string) =>
    page.evaluate((next) => localStorage.setItem("healthmap.analytics.opt-out.v1", next), value)
  const started = page.waitForRequest(
    (request) => new URL(request.url()).searchParams.get("query") === RAINBOW,
  )

  await search(page).fill(RAINBOW)
  await started
  await setOptOut("true")
  pending.open()
  await expect(resultCount(page)).toHaveText("1곳 중 1곳")
  await setOptOut("false")
  expect(searchResults(transport)).toHaveLength(0)
  await search(page).fill("샐러드")
  await expect.poll(() => searchResults(transport).length).toBe(1)
})

test("blocked storage suppresses analytics without breaking catalog results", async ({
  page,
  transport,
}) => {
  await page.addInitScript(() => {
    const blocked = () => {
      throw new DOMException("blocked", "SecurityError")
    }
    Storage.prototype.getItem = blocked
    Storage.prototype.setItem = blocked
  })
  await openMap(page, DESKTOP)
  await search(page).fill(RAINBOW)
  await expect(resultCount(page)).toHaveText("1곳 중 1곳")
  expect(transport.rawRequests).toHaveLength(0)
})

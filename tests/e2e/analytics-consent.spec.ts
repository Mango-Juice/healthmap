import type { Page } from "@playwright/test"
import { recordAnalyticsTransport } from "./analytics-transport"
import { expect, firstVisitTest as test } from "./map-test"
import { expandResults, openMap, placeCards, resultCount, search } from "./places-support"

const RAINBOW = "무지개 한그릇 연구소"

const consentControls = (page: Page) => {
  const banner = page.getByRole("region", { name: "익명 이용 통계" })
  const dialog = page.getByRole("dialog", { name: "분석 설정" })
  return {
    banner,
    choose: (name: "허용" | "거부" | "자세히") =>
      banner.getByRole("button", { name, exact: true }).click(),
    dialog,
    settings: page.getByRole("button", { name: "분석 설정", exact: true }),
    toggle: dialog.getByRole("switch", { name: "분석 데이터 수집 설정" }),
  }
}

const blockStorageWrites = (page: Page) =>
  page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("blocked", "SecurityError")
    }
  })

const reload = async (page: Page) => {
  await page.reload()
  await expect(placeCards(page).first()).toBeAttached()
}

const searchForOnePlace = async (page: Page) => {
  await search(page).fill(RAINBOW)
  await expect(resultCount(page)).toHaveText("1곳")
}

for (const width of [375, 1280]) {
  test(`consent is reachable and controls collection at ${width}px`, async ({ page }) => {
    const transport = await recordAnalyticsTransport(page)
    const { banner, choose, dialog, settings, toggle } = consentControls(page)
    await openMap(page, { width, height: 800 })
    await searchForOnePlace(page)
    expect(transport.rawRequests).toHaveLength(0)

    await choose("허용")
    await expect(banner).not.toBeVisible()
    await expect(settings).toBeFocused()
    // Consent starts with the current map view, without replaying the earlier search.
    await transport.waitFor("map_viewed", { source: "direct" })
    await settings.click()
    await expect(toggle).toBeChecked()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    expect(transport.events.map(({ event }) => event)).toEqual(["map_viewed"])
    await page.keyboard.press("Escape")
    await expect(dialog).not.toBeVisible()
    await expect(settings).toBeFocused()

    await search(page).fill("")
    await searchForOnePlace(page)
    await transport.waitFor("search_used", { result_count_bucket: "1_5" })
    await reload(page)
    await expect(banner).not.toBeVisible()
    await transport.waitForCount("map_viewed", 2)

    await settings.click()
    await toggle.click()
    await expect(toggle).not.toBeChecked()
    await dialog.getByRole("button", { name: "분석 설정 닫기" }).click()
    await expect(settings).toBeFocused()
    const sentBeforeOptOut = transport.events.length
    await searchForOnePlace(page)
    await reload(page)
    await expect(banner).not.toBeVisible()
    await settings.click()
    await expect(toggle).not.toBeChecked()
    expect(transport.events).toHaveLength(sentBeforeOptOut)
    transport.expectPrivate()
  })
}

for (const width of [320, 390]) {
  test(`the unanswered banner leaves the sheet usable at ${width}px`, async ({ page }) => {
    const transport = await recordAnalyticsTransport(page)
    const { banner } = consentControls(page)
    await openMap(page, { width, height: 844 })
    await expect(banner).toBeInViewport({ ratio: 1 })
    const handle = page.getByTestId("food-map-drawer-handle")
    const [bannerBox, handleBox] = [await banner.boundingBox(), await handle.boundingBox()]
    if (!bannerBox || !handleBox) throw new Error("The banner or the sheet is missing")
    expect(bannerBox.y + bannerBox.height).toBeLessThanOrEqual(handleBox.y)

    await expandResults(page).click()
    await placeCards(page).first().click()
    await expect(banner).toBeInViewport({ ratio: 1 })
    // Playwright refuses a click that something else would receive.
    await page.getByRole("link", { name: /길찾기$/u }).click({ trial: true })
    await page.getByRole("button", { name: "메뉴 펼치기", exact: true }).click()
    expect(transport.rawRequests).toHaveLength(0)
  })
}

for (const viewport of [
  { width: 844, height: 390 },
  { width: 640, height: 400 },
]) {
  test(`a short ${viewport.width}x${viewport.height} window still shows the whole question`, async ({
    page,
  }) => {
    await recordAnalyticsTransport(page)
    const { banner, choose } = consentControls(page)
    await openMap(page, viewport)
    for (const name of ["자세히", "거부", "허용"])
      await expect(banner.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 })
    await choose("거부")
    await expect(banner).toHaveCount(0)
  })
}

test("a refusal persists and can later be changed in settings", async ({ page }) => {
  const transport = await recordAnalyticsTransport(page)
  const { banner, choose, settings, toggle } = consentControls(page)
  await page.goto("/")
  await choose("거부")
  await expect(banner).not.toBeVisible()
  await reload(page)
  await expect(banner).not.toBeVisible()
  expect(transport.rawRequests).toHaveLength(0)
  await settings.click()
  await expect(toggle).not.toBeChecked()
  await toggle.click()
  await transport.waitFor("map_viewed", { source: "direct" })
  await expect(toggle).toBeChecked()
})

test("ignoring the banner or reading its details does not grant consent", async ({ page }) => {
  const transport = await recordAnalyticsTransport(page)
  const { banner, choose, toggle } = consentControls(page)
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize({ width: 188, height: 400 })
  await page.goto("/")
  await expect(banner).toHaveCSS("animation-name", "none")
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(188)
  await choose("자세히")
  await expect(toggle).not.toBeChecked()
  await page.keyboard.press("Escape")
  await expect(banner.getByRole("button", { name: "자세히", exact: true })).toBeFocused()
  await page.reload()
  await expect(banner).toBeVisible()
  expect(transport.rawRequests).toHaveLength(0)
})

test("a choice that cannot be saved keeps collection off and says so", async ({ page }) => {
  await blockStorageWrites(page)
  const transport = await recordAnalyticsTransport(page)
  const { banner, choose, dialog, settings, toggle } = consentControls(page)
  await openMap(page)
  for (const choice of ["허용", "거부"] as const) {
    await choose(choice)
    await expect(banner.getByRole("alert")).toContainText("선택을 저장하지 못했어요")
  }
  await settings.click()
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await expect(dialog.getByRole("alert")).toContainText("설정을 저장하지 못했어요")
  expect(transport.rawRequests).toHaveLength(0)
})

test("consent whose analytics cannot start is shown as stored, with a failure notice", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  const transport = await recordAnalyticsTransport(page)
  const { banner, choose, dialog, settings, toggle } = consentControls(page)
  await openMap(page)
  await page.evaluate(() => {
    crypto.randomUUID = () => {
      throw new TypeError("randomUUID is unavailable")
    }
  })

  await choose("허용")
  await expect(banner).not.toBeVisible()
  await settings.click()
  await expect(toggle).toBeChecked()
  await expect(dialog.getByRole("alert")).toContainText("설정을 저장하지 못했어요")
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await expect(dialog.getByRole("alert")).toHaveCount(0)
  expect(errors).toEqual([])
  expect(transport.rawRequests).toHaveLength(0)
})

test("a consented visitor without random ids still gets the map, without analytics", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  const transport = await recordAnalyticsTransport(page)
  await page.addInitScript(() => {
    localStorage.setItem("healthmap.analytics.opt-out.v1", "false")
    crypto.randomUUID = () => {
      throw new TypeError("randomUUID is unavailable")
    }
  })
  await openMap(page)
  await searchForOnePlace(page)
  expect(errors).toEqual([])
  expect(transport.rawRequests).toHaveLength(0)
})

test("closing analytics settings preserves the open place and restores focus", async ({ page }) => {
  await recordAnalyticsTransport(page)
  const { dialog, settings } = consentControls(page)
  await openMap(page)
  await placeCards(page).first().click()
  await settings.click()
  await page.keyboard.press("Escape")
  await expect(dialog).not.toBeVisible()
  await expect(settings).toBeFocused()
  await expect(page.getByRole("button", { name: "장소에서 돌아가기" })).toBeVisible()
})

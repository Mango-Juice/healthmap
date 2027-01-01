import { expect, test } from "./map-test"
import {
  collapseResults,
  expandResults,
  MOBILE,
  openMap,
  placeCard,
  resultCount,
  search,
} from "./places-support"

test("the opened map offers only meals with a stated selection basis", async ({ page }) => {
  await openMap(page, MOBILE)
  await expect(page.getByRole("button", { name: "잡곡·현미 필터" })).toBeVisible()
  await expect(page.getByRole("button", { name: "채식 메뉴 필터" })).toBeVisible()
  await expandResults(page).click()
  await expect(collapseResults(page)).toBeVisible()
  const markers = page.locator('[data-test-naver-marker="true"]')
  await expect(markers).toHaveCount(5)
  await expect(markers.first()).toBeVisible()
  await expect(markers.first()).toHaveAttribute(
    "data-marker-icon",
    /food-map-(salad_poke|whole_grain|plant_based)[.]svg/,
  )
})

test("a selected place shows food details without price or review metadata", async ({ page }) => {
  const name = "무지개 한그릇 연구소"
  await openMap(page, MOBILE)
  await search(page).fill(name)
  await expect(resultCount(page)).toHaveText("1곳")
  await placeCard(page, name).click()

  await page.getByRole("button", { name: "메뉴 펼치기", exact: true }).click()
  await expect(page.getByText("구운콩 단백 그릇", { exact: true })).toBeVisible()
  await expect(page.getByRole("heading", { level: 3, name: "조건에 맞는 메뉴" })).toBeVisible()
  await expect(page.getByText(/원$/)).toHaveCount(0)
  await expect(page.locator("figure img")).toHaveCount(0)
})

test("a menu category drives the card, the detail, and the recovery from no result", async ({
  page,
}) => {
  await openMap(page, MOBILE)
  const saladFilter = page.getByRole("button", { name: "샐러드·포케 필터" })
  await saladFilter.click()
  await expect(resultCount(page)).toHaveText(/^[1-9]\d*곳$/u)
  await expandResults(page).click()
  const card = placeCard(page, "새싹 네모식당")
  await expect(card).toContainText("초록 그릇")
  await card.click()
  await expect(page.getByLabel("조건에 맞는 메뉴")).toContainText("초록 그릇")
  await page.keyboard.press("Escape")
  await expect(card).toBeFocused()

  await search(page).fill("없는메뉴검색")
  await expect(page.getByText("이 조건에서 찾은 곳이 없어요.")).toBeVisible()
  await expect(page.getByText("검색어나 메뉴 조건을 바꿔보세요.")).toBeVisible()
  await page.getByRole("button", { name: "검색어 지우기" }).click()
  await expect(saladFilter).toHaveAttribute("aria-pressed", "true")
  await expect(card).toBeVisible()
})

test("every menu in a detail shows its tags and its facts, without a number", async ({ page }) => {
  await openMap(page)
  await placeCard(page, "새싹 네모식당").click()
  const menus = page.getByRole("region", { name: "메뉴", exact: true })
  const menu = menus.getByRole("listitem").filter({ hasText: "초록 그릇" })
  await expect(menu.locator("[data-category]")).toHaveText(["샐러드·포케", "잡곡·현미"])
  await expect(menu).toContainText("생선")
  await expect(menus.getByText(/^\d{2}$/u)).toHaveCount(0)
})

test("a rice filter and a menu search both lead to the matching menu first", async ({ page }) => {
  await openMap(page)
  await page.getByRole("button", { name: "잡곡·현미 필터" }).click()
  await expect(placeCard(page, "새싹 네모식당")).toContainText("초록 그릇")
  await page.getByRole("button", { name: "전체 필터" }).click()
  await search(page).fill("구름 채소 도시락")
  await placeCard(page, "구름 도시락 공방").click()
  const menus = page.getByLabel("조건에 맞는 메뉴")
  await expect(menus.getByRole("listitem").first()).toContainText("구름 채소 도시락")
  await expect(menus).toContainText("단백 콩 도시락")
})

test("the compact filter keeps every category and a visible forced-colors focus ring", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" })
  await openMap(page, { width: 188, height: 406 })
  const filter = page.getByLabel("메뉴 유형")
  await expect(filter.locator("option")).toHaveCount(6)
  await filter.focus()
  await expect(filter).toHaveCSS("outline-style", "solid")
  await filter.selectOption("plant_based")
  await expect(resultCount(page)).toHaveText(/^\d+곳$/u)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(188)
})

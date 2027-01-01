import type { Page, Route } from "@playwright/test"
import { expect, test } from "./map-test"

const FAILED = "접수하지 못했어요"
const ACCEPTED = "제안을 접수했어요"

/** Answers each submission in turn and records the request ids the form sent. */
const answerSubmissions = async (
  page: Page,
  ...answers: readonly Parameters<Route["fulfill"]>[0][]
) => {
  const requestIds: string[] = []
  await page.route("**/api/suggestions", (route) => {
    requestIds.push(route.request().postDataJSON().requestId)
    return route.fulfill(answers[requestIds.length - 1])
  })
  return requestIds
}

const fillForm = async (page: Page) => {
  await page.goto("/suggest")
  await page.getByLabel("장소 링크").fill("https://example.com/place")
  await page.getByLabel("알려주실 내용").fill("검증용으로 적은 새로운 장소 제안")
  await page.getByLabel("확인할 수 있는 링크").fill("https://example.com/menu")
}
const sendButton = (page: Page) => page.getByRole("button", { name: "제안 보내기" })
const send = (page: Page) => sendButton(page).click()

for (const [name, answer, title] of [
  ["a server failure", { status: 503, json: { state: "unavailable" } }, FAILED],
  ["the daily limit", { status: 429, json: { state: "limited" } }, "오늘은 더 보낼 수 없어요"],
  ["an unknown answer", { status: 200, json: { state: "limited" } }, FAILED],
] as const) {
  test(`${name} is announced as a failure and keeps the input`, async ({ page }) => {
    await answerSubmissions(page, answer)
    await fillForm(page)
    await send(page)

    await expect(page.getByRole("alert").filter({ hasText: title })).toBeVisible()
    await expect(page.getByText(ACCEPTED)).toHaveCount(0)
    await expect(page.getByLabel("알려주실 내용")).toHaveValue("검증용으로 적은 새로운 장소 제안")
  })
}

test("resending unchanged input keeps its request id, and an edit gets a new one", async ({
  page,
}) => {
  const requestIds = await answerSubmissions(
    page,
    { status: 503, json: { state: "unavailable" } },
    { status: 200, json: { state: "queued" } },
    { status: 200, json: { state: "queued" } },
  )
  await fillForm(page)
  await send(page)
  await expect(page.getByText(FAILED)).toBeVisible()
  await send(page)
  await expect(page.getByText(ACCEPTED)).toBeVisible()
  await page.getByLabel("알려주실 내용").fill("다시 고쳐 적은 새로운 장소 제안")
  await send(page)

  await expect.poll(() => requestIds).toHaveLength(3)
  const [first, resent, edited] = requestIds
  expect(resent).toBe(first)
  expect(edited).not.toBe(first)
})

test("wrong fields say how to fix them, and the first one takes focus", async ({ page }) => {
  const requestIds = await answerSubmissions(page, { status: 200, json: { state: "queued" } })
  await fillForm(page)
  const link = page.getByLabel("장소 링크")
  const text = page.getByLabel("알려주실 내용")
  await link.fill("http://naver.me/abc")
  await text.fill("짧은 글")
  await send(page)

  await expect(link).toBeFocused()
  await expect(link).toHaveAccessibleDescription(/https:\/\/로 시작하는 링크를 붙여주세요\./u)
  await expect(text).toHaveAttribute("aria-invalid", "true")
  await expect(page.getByLabel("확인할 수 있는 링크")).not.toHaveAttribute("aria-invalid")
  expect(requestIds).toEqual([])

  await link.fill("https://naver.me/abc")
  await expect(link).not.toHaveAttribute("aria-invalid")
  await text.fill("이제 충분히 길게 적은 제안")
  await send(page)
  await expect(page.getByText(ACCEPTED)).toBeVisible()
  expect(requestIds).toHaveLength(1)
})

test("switching between a new place and a menu correction keeps the link", async ({ page }) => {
  await fillForm(page)
  for (const kind of ["메뉴 수정", "새로운 장소"]) {
    await page.getByText(kind, { exact: true }).click()
    await expect(page.getByLabel("장소 링크")).toHaveValue("https://example.com/place")
  }
})

for (const viewport of [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`the answer shows up in view at ${viewport.width}px and focus stays`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await answerSubmissions(page, { status: 200, json: { state: "queued" } })
    await fillForm(page)
    await sendButton(page).press("Enter")
    await expect(page.getByRole("status").filter({ hasText: ACCEPTED })).toBeInViewport({
      ratio: 1,
    })
    await expect(sendButton(page)).toBeFocused()
  })
}

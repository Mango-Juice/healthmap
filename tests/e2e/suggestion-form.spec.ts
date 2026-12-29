import type { Page, Route } from "@playwright/test"
import { expect, test } from "./map-test"

const FAILED = "접수하지 못했어요"
const ACCEPTED = "제안 접수 안내"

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
const send = (page: Page) => page.getByRole("button", { name: "제안 보내기" }).click()

for (const [name, answer] of [
  ["a server failure", { status: 503, json: { state: "unavailable" } }],
  ["the daily limit", { status: 429, json: { state: "limited" } }],
  ["an unknown answer", { status: 200, json: { state: "limited" } }],
] as const) {
  test(`${name} is announced as a failure and keeps the input`, async ({ page }) => {
    await answerSubmissions(page, answer)
    await fillForm(page)
    await send(page)

    await expect(page.getByRole("alert").filter({ hasText: FAILED })).toBeVisible()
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

import type { Page } from "@playwright/test"
import { expect, test } from "./map-test"
import {
  collapseResults,
  DESKTOP,
  expandResults,
  MOBILE,
  openMap,
  placeCards,
} from "./places-support"

test.describe.configure({ retries: 0 })
test.use({ trace: "retain-on-failure" })

const SHORT = { width: 390, height: 640 }
const PANEL = "section[aria-label='건강식 검색 결과']"

const readSheet = (page: Page) =>
  page.locator(PANEL).evaluate((panel) => {
    const top = (element: Element | null) => element?.getBoundingClientRect().y ?? Number.NaN
    const stack = panel.parentElement
    return {
      dragging: stack?.dataset["dragging"] === "true",
      handleTop: top(panel.querySelector("[data-testid='food-map-drawer-handle']")),
      height: panel.getBoundingClientRect().height,
      moving: stack?.getAnimations().some(({ playState }) => playState === "running"),
      top: top(panel),
    }
  })
type Sheet = Awaited<ReturnType<typeof readSheet>>

/** Raw pointer input needs coordinates measured after layout and transitions settle. */
const settledSheet = async (page: Page): Promise<Sheet> => {
  let settled: Sheet | undefined
  await expect(async () => {
    const before = await readSheet(page)
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
    settled = await readSheet(page)
    expect(settled).toEqual({ ...before, moving: false })
  }).toPass()
  if (settled === undefined) throw new Error("The sheet never settled")
  return settled
}

const openSheet = async (page: Page, viewport = SHORT): Promise<Sheet> => {
  await openMap(page, viewport)
  // A server-rendered button can precede hydration, so wait for client-driven state.
  await expect(page.getByTestId("food-map-stage")).toHaveAttribute("data-adapter-state", "ready")
  await expect(expandResults(page)).toHaveAttribute("aria-busy", "false")
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  return settledSheet(page)
}

const pressToggle = async (page: Page) => {
  const box = await expandResults(page).boundingBox()
  if (box === null) throw new Error("drawer toggle geometry missing")
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  return async (distance: number) => {
    await page.mouse.move(x, y - 9)
    await page.mouse.move(x, y - distance, { steps: 4 })
    await expect.poll(async () => (await readSheet(page)).dragging).toBe(true)
  }
}

const expectExpanded = (page: Page) =>
  expect(collapseResults(page)).toHaveAttribute("aria-expanded", "true")

test("the drawer toggle taps, keys, and drags between measured stops", async ({ page }) => {
  const collapsed = await openSheet(page, MOBILE)
  await expandResults(page).click()
  await expectExpanded(page)
  expect((await settledSheet(page)).handleTop).toBeLessThan(collapsed.handleTop - 50)
  await collapseResults(page).focus()
  await page.keyboard.press("Enter")
  await expect(expandResults(page)).toHaveAttribute("aria-expanded", "false")
  await expect(expandResults(page)).toBeInViewport()
  expect((await settledSheet(page)).handleTop).toBeCloseTo(collapsed.handleTop, 0)

  const dragBy = await pressToggle(page)
  await dragBy(360)
  expect((await readSheet(page)).handleTop).toBeLessThan(collapsed.handleTop - 40)
  await page.mouse.up()
  await expectExpanded(page)
  const expanded = await settledSheet(page)
  expect(expanded.dragging).toBe(false)
  expect(expanded.handleTop).toBeLessThan(collapsed.handleTop - 40)
})

for (const slowdown of [1, 6]) {
  test(`dragging stays separate from content scrolling with a ${slowdown}x slower processor`, async ({
    page,
    context,
  }) => {
    const session = await context.newCDPSession(page)
    await session.send("Emulation.setCPUThrottlingRate", { rate: slowdown })
    await openSheet(page)
    const dragBy = await pressToggle(page)
    await dragBy(360)
    await page.mouse.up()
    await expectExpanded(page)

    await placeCards(page).first().click()
    await page.getByRole("button", { name: "메뉴 펼치기", exact: true }).click()
    const body = page.locator(`${PANEL} [class*='scrollBody']`)
    await body.hover()
    await page.mouse.wheel(0, 160)
    await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
    expect((await readSheet(page)).dragging).toBe(false)

    await page.setViewportSize(DESKTOP)
    await expect(page.getByTestId("food-map-drawer-handle")).toBeHidden()
    expect((await readSheet(page)).dragging).toBe(false)
  })
}

test("the sheet stays centred on the narrowest phones", async ({ page }) => {
  await openSheet(page, { width: 320, height: 640 })
  const box = await page.locator(PANEL).boundingBox()
  expect(box).toMatchObject({ x: 8, width: 304 })
})

test("a cancelled pointer restores the committed stop", async ({ page }) => {
  const initial = await openSheet(page, MOBILE)
  const dragBy = await pressToggle(page)
  await dragBy(120)
  await expandResults(page).dispatchEvent("pointercancel", { isPrimary: true, pointerId: 1 })
  await expect.poll(async () => (await readSheet(page)).handleTop).toBeCloseTo(initial.handleTop, 0)
  expect((await readSheet(page)).dragging).toBe(false)
})

for (const resizeSource of ["viewport", "content"] as const) {
  test(`a ${resizeSource} resize during a drag restores a usable collapsed sheet`, async ({
    page,
  }) => {
    const initial = await openSheet(page)
    const toggle = expandResults(page)
    const dragBy = await pressToggle(page)
    await dragBy(120)
    if (resizeSource === "viewport") await page.setViewportSize({ width: 390, height: 700 })
    // Resizing the observed box exercises the native ResizeObserver without a window resize.
    else
      await page.locator(PANEL).evaluate((panel) => {
        panel.style.blockSize = `${panel.getBoundingClientRect().height - 40}px`
      })
    await expect.poll(async () => (await readSheet(page)).dragging).toBe(false)
    await expect.poll(() => toggle.evaluate((element) => element.hasPointerCapture(1))).toBe(false)
    await expect(toggle).toHaveAttribute("aria-expanded", "false")
    await page.mouse.up()
    const restored = await settledSheet(page)
    if (resizeSource === "viewport")
      expect(restored.handleTop).toBeCloseTo(initial.handleTop + 60, 0)
    else {
      expect(restored.handleTop).toBeCloseTo(initial.handleTop, 0)
      expect(restored.height).toBeCloseTo(initial.height - 40, 0)
    }

    const dragAgain = await pressToggle(page)
    await dragAgain(360)
    await page.mouse.up()
    await expectExpanded(page)
  })
}

test("a late first size notification without a size change does not end the drag", async ({
  page,
}) => {
  await page.addInitScript((panel) => {
    const NativeResizeObserver = window.ResizeObserver
    let held = false
    window.ResizeObserver = class extends NativeResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        super((entries, observer) => {
          if (held || !entries.some(({ target }) => target.matches(panel)))
            return callback(entries, observer)
          held = true
          document.documentElement.dataset["resizeHeld"] = "true"
          window.addEventListener("test:release-resize", () => callback(entries, observer), {
            once: true,
          })
        })
      }
    }
  }, PANEL)
  const before = await openSheet(page)
  const dragBy = await pressToggle(page)
  await expect(page.locator("html")).toHaveAttribute("data-resize-held", "true")
  await page.evaluate(() => window.dispatchEvent(new Event("test:release-resize")))
  expect(await readSheet(page)).toEqual(before)
  await dragBy(360)
  expect(await expandResults(page).evaluate((element) => element.hasPointerCapture(1))).toBe(true)
  await page.mouse.up()
  await expectExpanded(page)
})

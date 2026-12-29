import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("../../components/food-map/food-map-discovery", () => ({
  FoodMap: () => createElement("section", { "data-food-map": "true" }),
}))

import HomePage from "../../app/page"
import nextConfig from "../../next.config"

afterEach(() => vi.unstubAllEnvs())
describe("one root map", () => {
  it("renders the current map without catalog credentials", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "")
    expect(renderToStaticMarkup(HomePage())).toContain('data-food-map="true"')
  })
  it("does not register compatibility redirects for retired routes", () => {
    expect(Object.hasOwn(nextConfig, "redirects")).toBe(false)
  })
})

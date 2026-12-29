import { describe, expect, it } from "vitest"
import {
  parseDevelopmentPublicEnvironment,
  parsePlaywrightPublicEnvironment,
  parsePublicEnvironment,
} from "../../app/public-environment"

const loopbackAnalytics = {
  NEXT_PUBLIC_POSTHOG_HOST: "http://127.0.0.1:3498",
  NEXT_PUBLIC_POSTHOG_KEY: "test-key",
}

describe("public environment", () => {
  it("leaves every service off when nothing is configured", () => {
    expect(parsePublicEnvironment({})).toEqual({
      analytics: null,
      catalog: null,
      invalid: [],
      siteUrl: null,
    })
  })

  it("rejects a loopback endpoint unless both Playwright flags are set", () => {
    const rejected = { analytics: null, invalid: ["NEXT_PUBLIC_POSTHOG_HOST"] }
    expect(parsePublicEnvironment(loopbackAnalytics)).toMatchObject(rejected)
    expect(
      parsePlaywrightPublicEnvironment({ ...loopbackAnalytics, NEXT_PUBLIC_PLAYWRIGHT_TEST: "1" }),
    ).toMatchObject(rejected)
    expect(
      parsePlaywrightPublicEnvironment({
        ...loopbackAnalytics,
        NEXT_PUBLIC_PLAYWRIGHT_TEST: "1",
        NEXT_PUBLIC_TEST_ALLOW_HTTP_LOOPBACK: "1",
      }).analytics,
    ).toEqual({ key: "test-key", url: "http://127.0.0.1:3498" })
  })

  it.each([
    ["development", "http://127.0.0.1:54321", true],
    ["production", "http://127.0.0.1:54321", false],
    ["development", "http://catalog.example.test", false],
  ])("local discovery in %s with %s: %s", (NODE_ENV, url, accepted) => {
    const { catalog } = parseDevelopmentPublicEnvironment({
      HEALTHMAP_ALLOW_LOCAL_DISCOVERY: "1",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-key",
      NEXT_PUBLIC_SUPABASE_URL: url,
      NODE_ENV,
    })
    expect(catalog).toEqual(accepted ? { key: "test-key", url } : null)
  })
})

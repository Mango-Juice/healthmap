import { afterEach, describe, expect, it, vi } from "vitest"
import { contentSecurityPolicy } from "../../lib/security/headers"
import vercelConfig from "../../vercel.json"

afterEach(() => vi.unstubAllEnvs())

const policyFor = (environment: Readonly<Record<string, string>>): string => {
  for (const [name, value] of Object.entries(environment)) vi.stubEnv(name, value)
  return contentSecurityPolicy()
}

const DEVELOPMENT_SOURCES = [
  "'unsafe-eval'",
  "http://oapi.map.naver.com",
  "http://nrbe.map.naver.net",
  "http://static.naver.net",
]

describe("content security policy", () => {
  it("permits eval and NAVER's HTTP runtime only in development", () => {
    const development = policyFor({ NODE_ENV: "development" })
    const production = policyFor({ NODE_ENV: "production" })
    for (const source of DEVELOPMENT_SOURCES) {
      expect(development).toContain(source)
      expect(production).not.toContain(source)
    }
  })

  it("keeps NAVER's HTTPS runtime assets in production", () => {
    const policy = policyFor({ NODE_ENV: "production" })
    expect(policy).toContain("https://nrbe.map.naver.net")
    expect(policy).toContain("https://static.naver.net")
    for (const source of [policy, JSON.stringify(vercelConfig)])
      expect(source).toMatch(/img-src[^;]+https:\/\/nrbe[.]pstatic[.]net/u)
  })

  it("connects to loopback analytics only with both Playwright flags", () => {
    const loopback = "http://127.0.0.1:3498"
    const environment = {
      NODE_ENV: "development",
      NEXT_PUBLIC_POSTHOG_HOST: loopback,
      NEXT_PUBLIC_TEST_ALLOW_HTTP_LOOPBACK: "1",
    }
    expect(policyFor(environment)).not.toContain(loopback)
    expect(policyFor({ ...environment, NEXT_PUBLIC_PLAYWRIGHT_TEST: "1" })).toContain(loopback)
  })
})

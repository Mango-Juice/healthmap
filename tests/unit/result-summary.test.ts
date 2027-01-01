import { describe, expect, it } from "vitest"
import { summarizeResults } from "../../components/food-map/result-summary"

describe("result summary", () => {
  it.each([
    [{ failed: false, loading: true, shown: 0, total: 0 }, "loading", "찾는 중"],
    [{ failed: true, loading: true, shown: 0, total: 0 }, "loading", "찾는 중"],
    [{ failed: true, loading: false, shown: 0, total: 0 }, "failed", "불러오지 못했어요"],
    [{ failed: false, loading: false, shown: 0, total: 0 }, "empty", "0곳"],
    [{ failed: false, loading: false, shown: 50, total: 70 }, "partial", "70곳 중 50곳"],
    [{ failed: false, loading: true, shown: 50, total: 70 }, "partial", "70곳 중 50곳"],
    [{ failed: true, loading: false, shown: 50, total: 1284 }, "partial", "1,284곳 중 50곳"],
    [{ failed: false, loading: false, shown: 70, total: 70 }, "complete", "70곳"],
  ] as const)("describes %o as %s", (search, state, label) => {
    expect(summarizeResults(search)).toEqual({ state, label })
  })
})

/**
 * What the visitor is told about a search:
 * - loading: nothing to show yet, but an answer may still come
 * - failed: nothing to show, because the search did not work
 * - empty: the search worked and found nothing
 * - partial: some of the places found are shown, and only those have a pin
 * - complete: every place found is shown
 */
export type ResultState = "loading" | "failed" | "empty" | "partial" | "complete"

export type ResultSummary = { readonly state: ResultState; readonly label: string }

type Search = {
  readonly failed: boolean
  readonly loading: boolean
  readonly shown: number
  readonly total: number
}

export const formatPlaceCount = (count: number): string => `${count.toLocaleString("ko-KR")}곳`

/** The one rule for the drawer, the list header, and the list itself. */
export const summarizeResults = ({ failed, loading, shown, total }: Search): ResultSummary => {
  if (shown > 0)
    return shown < total
      ? { state: "partial", label: `${formatPlaceCount(total)} 중 ${formatPlaceCount(shown)}` }
      : { state: "complete", label: formatPlaceCount(shown) }
  if (loading) return { state: "loading", label: "찾는 중" }
  if (failed) return { state: "failed", label: "불러오지 못했어요" }
  return { state: "empty", label: formatPlaceCount(0) }
}

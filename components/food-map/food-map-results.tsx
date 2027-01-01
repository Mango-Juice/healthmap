import { type ReactNode, type RefObject, useEffect, useRef } from "react"
import type { DiscoveryPlaceResultDto } from "../../lib/discovery/dto"
import { ActionButton } from "../ui/health-map-primitives"
import { FoodMapLoadingStatus } from "./food-map-loading-status"
import { FoodMapResultCard, type ResultCardProperties } from "./food-map-result-card"
import styles from "./food-map-results.module.css"
import type { ResultSummary } from "./result-summary"

type Properties = Omit<ResultCardProperties, "result"> & {
  readonly summary: ResultSummary
  readonly loading: boolean
  readonly failed: boolean
  readonly onRetry: () => void
  readonly onLoadMore: (() => void) | undefined
  readonly results: readonly DiscoveryPlaceResultDto[]
  /** Shown when the search succeeded without a match. */
  readonly whenEmpty: ReactNode
  /** Takes the focus of a button that is about to go. */
  readonly focusResults: () => void
  readonly headingRef: RefObject<HTMLHeadingElement | null>
  readonly scrollRef: RefObject<HTMLElement | null>
}

export function FoodMapResults({
  sortBasis,
  sortOrigin,
  summary,
  loading,
  failed,
  onRetry,
  onLoadMore,
  onSelect,
  results,
  whenEmpty,
  focusResults,
  headingRef,
  scrollRef,
}: Properties) {
  const listRef = useRef<HTMLOListElement>(null)
  const loadMoreFrom = useRef<number>(undefined)
  useEffect(() => {
    const from = loadMoreFrom.current
    if (from === undefined || results.length <= from) return
    loadMoreFrom.current = undefined
    // The last page removes the button that had focus, so continue at its first new place.
    if (!onLoadMore && document.activeElement === document.body)
      listRef.current?.querySelectorAll("button")[from]?.focus()
  }, [onLoadMore, results])

  const moreLabel = failed ? "장소 다시 불러오기" : "장소 더 보기"
  const loadMore = (): void => {
    loadMoreFrom.current = results.length
    onLoadMore?.()
  }

  const renderBody = (): ReactNode => {
    if (results.length > 0)
      return (
        <ol ref={listRef} aria-label="건강식 검색 결과" className={styles["list"]}>
          {results.map((result) => (
            <FoodMapResultCard
              key={result.place.id}
              onSelect={onSelect}
              result={result}
              sortBasis={sortBasis}
              sortOrigin={sortOrigin}
            />
          ))}
        </ol>
      )
    if (summary.state === "failed")
      return (
        <div className={styles["empty"]} role="alert">
          <strong>장소를 불러오지 못했어요.</strong>
          <ActionButton
            onClick={() => {
              focusResults()
              onRetry()
            }}
            variant="secondary"
          >
            장소 다시 불러오기
          </ActionButton>
        </div>
      )
    if (summary.state === "loading")
      return (
        <div className={styles["empty"]}>
          <FoodMapLoadingStatus label="장소를 찾고 있어요." />
        </div>
      )
    return whenEmpty
  }

  return (
    <section className={styles["results"]} ref={scrollRef}>
      <header className={styles["resultsHeader"]}>
        <h2 className={styles["resultsTitle"]} ref={headingRef} tabIndex={-1}>
          검색 결과
        </h2>
        <div className={styles["resultsMeta"]}>
          <output aria-label="검색 결과 수" aria-live="polite">
            {summary.label}
          </output>
        </div>
      </header>
      {renderBody()}
      {onLoadMore ? (
        <div className={styles["pagination"]}>
          {failed ? <span role="alert">다음 장소를 불러오지 못했어요.</span> : null}
          {/* One button for both, so that it keeps focus when loading fails or starts again. */}
          <ActionButton loading={loading} onClick={failed ? onRetry : loadMore} variant="secondary">
            {loading ? "불러오는 중" : moreLabel}
          </ActionButton>
          {failed ? null : <span>{summary.label} 표시</span>}
        </div>
      ) : null}
    </section>
  )
}

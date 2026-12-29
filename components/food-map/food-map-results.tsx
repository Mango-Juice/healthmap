import type { ReactNode, RefObject } from "react"
import type { DiscoveryPlaceResultDto } from "../../lib/discovery/dto"
import type { DiscoveryFilter } from "../../lib/discovery/menu-selection"
import { ActionButton } from "../ui/health-map-primitives"
import { FoodMapLoadingStatus } from "./food-map-loading-status"
import { FoodMapResultCard, type ResultCardProperties } from "./food-map-result-card"
import styles from "./food-map-results.module.css"

type Properties = Omit<ResultCardProperties, "result"> & {
  readonly total: number
  readonly loading: boolean
  readonly failed: boolean
  readonly onRetry: () => void
  readonly onLoadMore: (() => void) | undefined
  readonly filter: DiscoveryFilter
  readonly onFilterChange: (filter: DiscoveryFilter) => void
  readonly onQueryChange: (query: string) => void
  readonly onClearArea: (() => void) | undefined
  readonly results: readonly DiscoveryPlaceResultDto[]
  readonly query: string
  readonly recovery: ReactNode | undefined
  readonly headingRef: RefObject<HTMLHeadingElement | null>
  readonly scrollRef: RefObject<HTMLDivElement | null>
}

export function FoodMapResults({
  sortBasis,
  sortOrigin,
  total,
  loading,
  failed,
  onRetry,
  onLoadMore,
  filter,
  onFilterChange,
  onQueryChange,
  onClearArea,
  onSelect,
  results,
  query,
  recovery,
  headingRef,
  scrollRef,
}: Properties) {
  const renderBody = (): ReactNode => {
    if (results.length > 0)
      return (
        <ol aria-label="건강식 검색 결과" className={styles["list"]}>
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
    if (failed)
      return (
        <div className={styles["empty"]} role="alert">
          <strong>장소를 불러오지 못했어요.</strong>
          <ActionButton onClick={onRetry} variant="secondary">
            장소 다시 불러오기
          </ActionButton>
        </div>
      )
    if (loading)
      return (
        <div className={styles["empty"]}>
          <FoodMapLoadingStatus label="장소를 찾고 있어요." />
        </div>
      )
    if (recovery !== undefined) return recovery
    return (
      <div className={styles["empty"]} role="status">
        <strong tabIndex={-1}>이 조건에서 찾은 곳이 없어요.</strong>
        <span>검색어나 메뉴 조건을 바꿔보세요.</span>
        {query ? (
          <ActionButton onClick={() => onQueryChange("")} variant="secondary">
            검색어 지우기
          </ActionButton>
        ) : null}
        {onClearArea ? (
          <ActionButton onClick={onClearArea} variant="secondary">
            전체 지역에서 찾기
          </ActionButton>
        ) : null}
        {filter !== "all" ? (
          <ActionButton onClick={() => onFilterChange("all")} variant="secondary">
            선택한 메뉴 조건 해제
          </ActionButton>
        ) : null}
      </div>
    )
  }

  return (
    <section className={styles["results"]}>
      <header className={styles["resultsHeader"]}>
        <h2 className={styles["resultsTitle"]} ref={headingRef} tabIndex={-1}>
          검색 결과
        </h2>
        <div className={styles["resultsMeta"]}>
          <output aria-label="검색 결과 수" aria-live="polite">
            {loading ? "찾는 중" : `${total}곳 중 ${results.length}곳`}
          </output>
        </div>
      </header>
      <div className={styles["scrollBody"]} ref={scrollRef}>
        {renderBody()}
        {failed && results.length > 0 ? (
          <div className={styles["pagination"]} role="alert">
            <span>다음 장소를 불러오지 못했어요.</span>
            <ActionButton onClick={onRetry} variant="secondary">
              장소 다시 불러오기
            </ActionButton>
          </div>
        ) : null}
        {onLoadMore && !failed ? (
          <div className={styles["pagination"]}>
            <ActionButton onClick={onLoadMore} disabled={loading} variant="secondary">
              {loading ? <FoodMapLoadingStatus label="불러오는 중" /> : "장소 더 보기"}
            </ActionButton>
            <span>
              {total}곳 중 {results.length}곳 표시
            </span>
          </div>
        ) : null}
      </div>
    </section>
  )
}

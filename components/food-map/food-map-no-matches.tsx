import { ActionButton } from "../ui/health-map-primitives"
import styles from "./food-map-results.module.css"

/** Each action is offered only while its condition narrows the search. */
type Properties = {
  readonly onClearQuery: (() => void) | undefined
  readonly onClearArea: (() => void) | undefined
  readonly onClearFilter: (() => void) | undefined
}

export function FoodMapNoMatches({ onClearQuery, onClearArea, onClearFilter }: Properties) {
  return (
    <div className={styles["empty"]} role="status">
      <strong tabIndex={-1}>이 조건에서 찾은 곳이 없어요.</strong>
      <span>검색어나 메뉴 조건을 바꿔보세요.</span>
      {onClearQuery ? (
        <ActionButton onClick={onClearQuery} variant="secondary">
          검색어 지우기
        </ActionButton>
      ) : null}
      {onClearArea ? (
        <ActionButton onClick={onClearArea} variant="secondary">
          전체 지역에서 찾기
        </ActionButton>
      ) : null}
      {onClearFilter ? (
        <ActionButton onClick={onClearFilter} variant="secondary">
          선택한 메뉴 조건 해제
        </ActionButton>
      ) : null}
    </div>
  )
}

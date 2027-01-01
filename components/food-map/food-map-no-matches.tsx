import { ActionButton } from "../ui/health-map-primitives"
import styles from "./food-map-results.module.css"

/** Each action is offered only while its condition narrows the search. */
type Properties = {
  readonly onClearQuery: (() => void) | undefined
  readonly onClearArea: (() => void) | undefined
  readonly onClearFilter: (() => void) | undefined
}

export function FoodMapNoMatches({ onClearQuery, onClearArea, onClearFilter }: Properties) {
  const conditions = onClearQuery
    ? onClearFilter
      ? "검색어나 메뉴 조건을"
      : "검색어를"
    : onClearFilter && "메뉴 조건을"
  return (
    <div className={styles["empty"]} role="status">
      <strong>{conditions ? "이 조건" : "이 지역"}에서 찾은 곳이 없어요.</strong>
      <span>{conditions ? `${conditions} 바꿔보세요.` : "지도를 옮겨보세요."}</span>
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

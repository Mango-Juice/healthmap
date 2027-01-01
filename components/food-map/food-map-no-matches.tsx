import { ActionButton } from "../ui/health-map-primitives"
import styles from "./food-map-results.module.css"

const describeChange = (query: boolean, filter: boolean): string => {
  if (query && filter) return "검색어나 메뉴 조건을 바꿔보세요."
  if (query) return "검색어를 바꿔보세요."
  if (filter) return "메뉴 조건을 바꿔보세요."
  return "지도를 옮겨보세요."
}

/** Each action is offered only while its condition narrows the search. */
type Properties = {
  readonly onClearQuery: (() => void) | undefined
  readonly onClearArea: (() => void) | undefined
  readonly onClearFilter: (() => void) | undefined
}

export function FoodMapNoMatches({ onClearQuery, onClearArea, onClearFilter }: Properties) {
  const query = onClearQuery !== undefined
  const filter = onClearFilter !== undefined
  return (
    <div className={styles["empty"]} role="status">
      <strong>
        {query || filter ? "이 조건에서 찾은 곳이 없어요." : "이 지역에서 찾은 곳이 없어요."}
      </strong>
      <span>{describeChange(query, filter)}</span>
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

import { Icon } from "../ui/health-map-icons"
import hidden from "../ui/visually-hidden.module.css"
import styles from "./food-map-search-controls.module.css"

type Properties = {
  readonly query: string
  readonly onQueryChange: (query: string) => void
}

export function FoodMapSearchControls({ query, onQueryChange }: Properties) {
  return (
    <search aria-label="가게와 메뉴" className={styles["controls"]}>
      <label className={styles["search"]}>
        <Icon name="search" />
        <span className={hidden["visuallyHidden"]}>가게나 메뉴 검색</span>
        <span className={styles["inputFrame"]}>
          <input
            aria-label="가게나 메뉴 검색"
            onChange={(event) => onQueryChange(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur()
            }}
            enterKeyHint="search"
            placeholder="가게·메뉴 검색"
            type="search"
            value={query}
          />
        </span>
      </label>
    </search>
  )
}

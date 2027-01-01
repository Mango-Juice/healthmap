import { Icon } from "../ui/health-map-icons"
import styles from "./food-map-dock.module.css"
import { formatPlaceCount } from "./result-summary"

type Properties = {
  readonly notice: string | undefined
  readonly onCloseNotice: () => void
  readonly pending: boolean
  readonly onArea: () => void
  readonly outsideCount: number | undefined
  readonly onOutside: () => void
}

export function FoodMapDock({
  notice,
  onCloseNotice,
  pending,
  onArea,
  outsideCount,
  onOutside,
}: Properties) {
  if (notice === undefined && !pending && !outsideCount) return null
  return (
    <div className={styles["dock"]} data-testid="food-map-dock">
      {notice === undefined ? null : (
        <div className={styles["notice"]}>
          <p role="alert">{notice}</p>
          <button aria-label="위치 안내 닫기" onClick={onCloseNotice} type="button">
            <Icon name="x" />
          </button>
        </div>
      )}
      {pending ? (
        <button className={styles["areaSearch"]} onClick={onArea} type="button">
          <Icon name="rotate-ccw" />
          <span>이 지역 재검색</span>
        </button>
      ) : null}
      {outsideCount ? (
        <button className={styles["outsideResults"]} onClick={onOutside} type="button">
          현재 지도 밖 {formatPlaceCount(outsideCount)} 보기
        </button>
      ) : null}
    </div>
  )
}

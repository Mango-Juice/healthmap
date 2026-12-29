import { useEffect, useState } from "react"
import { Icon } from "../ui/health-map-icons"
import styles from "./food-map-dock.module.css"

type ToastProperties = {
  readonly message: string
  readonly onExpire?: () => void
  readonly testId: string
}

function Toast({ message, onExpire, testId }: ToastProperties) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const show = window.setTimeout(() => setVisible(true), 350)
    const hide = window.setTimeout(() => {
      setVisible(false)
      onExpire?.()
    }, 3_350)
    return () => {
      window.clearTimeout(show)
      window.clearTimeout(hide)
    }
  }, [onExpire])
  if (!visible) return null
  return (
    <div className={styles["toast"]} data-testid={testId}>
      <p role="status">{message}</p>
    </div>
  )
}

type Properties = {
  readonly emptyHint: string | undefined
  readonly locationFailure: number | undefined
  readonly onLocationFailureExpire: () => void
  readonly pending: boolean
  readonly onArea: () => void
  readonly outsideCount: number | undefined
  readonly onOutside: () => void
}

export function FoodMapDock({
  emptyHint,
  locationFailure,
  onLocationFailureExpire,
  pending,
  onArea,
  outsideCount,
  onOutside,
}: Properties) {
  if (emptyHint === undefined && locationFailure === undefined && !pending) return null
  return (
    <div className={styles["dock"]} data-testid="food-map-dock">
      {locationFailure !== undefined ? (
        <div className={styles["toastSlot"]}>
          <Toast
            key={locationFailure}
            message="위치를 확인하지 못했어요."
            onExpire={onLocationFailureExpire}
            testId="food-map-location-toast"
          />
        </div>
      ) : emptyHint !== undefined ? (
        <div className={styles["toastSlot"]}>
          <Toast
            key="empty"
            message={`찾은 곳이 없어요. ${emptyHint}`}
            testId="food-map-empty-toast"
          />
        </div>
      ) : null}
      {pending ? (
        <button className={styles["areaSearch"]} onClick={onArea} type="button">
          <Icon name="rotate-ccw" />
          <span>이 지역 재검색</span>
        </button>
      ) : null}
      {outsideCount ? (
        <button className={styles["outsideResults"]} onClick={onOutside} type="button">
          현재 지도 밖 {outsideCount}곳 보기
        </button>
      ) : null}
    </div>
  )
}

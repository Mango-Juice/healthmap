import type { RefObject } from "react"
import type { MapAdapterState } from "../../lib/map/adapter"
import { Icon } from "../ui/health-map-icons"
import { ActionButton } from "../ui/health-map-primitives"
import compact from "./food-map-compact-action.module.css"
import styles from "./food-map-controls.module.css"

type Properties = {
  readonly state: MapAdapterState
  readonly onRetry: () => void
  readonly locating: boolean
  readonly locateRef: RefObject<HTMLButtonElement | null>
  readonly onLocate: () => void
}
export function FoodMapControls(props: Properties) {
  return (
    <>
      <button
        className={`${styles["locateControl"]} ${compact["compactAction"]}`}
        aria-label={props.locating ? "내 위치 확인 중" : "내 위치"}
        aria-busy={props.locating}
        aria-disabled={props.locating}
        onClick={props.locating ? undefined : props.onLocate}
        ref={props.locateRef}
        type="button"
      >
        <Icon name="locate" />
        <span>내 위치</span>
      </button>
      {props.state === "loading" ? (
        <div className={styles["mapState"]} role="status">
          <Icon name="loader" />
          <strong>지도를 불러오고 있어요.</strong>
        </div>
      ) : props.state === "error" ? (
        <div className={styles["mapState"]} data-tone="error" role="alert">
          <Icon name="alert-triangle" />
          <strong>지도를 불러오지 못했어요.</strong>
          <ActionButton
            leadingIcon={<Icon name="rotate-ccw" />}
            onClick={props.onRetry}
            variant="secondary"
          >
            다시 시도
          </ActionButton>
        </div>
      ) : null}
    </>
  )
}

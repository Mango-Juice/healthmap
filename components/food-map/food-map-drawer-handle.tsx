"use client"

import type { ComponentProps } from "react"

import { Icon } from "../ui/health-map-icons"
import styles from "./food-map-drawer-handle.module.css"
import { FoodMapLoadingStatus } from "./food-map-loading-status"

type Properties = {
  readonly count: number
  readonly loading: boolean
  readonly expanded: boolean
  readonly toggleProps: Pick<
    ComponentProps<"button">,
    | "onClick"
    | "onLostPointerCapture"
    | "onPointerCancel"
    | "onPointerDown"
    | "onPointerMove"
    | "onPointerUp"
  >
  readonly onClose: () => void
  readonly selectedName: string | undefined
  readonly selectedStoreOnly: boolean
}

const TEST_ID = "food-map-drawer-handle"

/** The toggle stays visible in every sheet state, so focus can always return to it. */
export const findDrawerToggle = () =>
  document.querySelector<HTMLElement>(`[data-testid="${TEST_ID}"] button`)

export function FoodMapDrawerHandle({
  count,
  loading,
  expanded,
  toggleProps,
  onClose,
  selectedName,
  selectedStoreOnly,
}: Properties) {
  const selectedLabel = selectedStoreOnly ? "매장 정보" : "메뉴"
  const label = `${selectedName ? selectedLabel : "검색 결과"} ${expanded ? "접기" : "펼치기"}`
  return (
    <div
      className={styles["bar"]}
      data-expanded={expanded}
      data-selected={Boolean(selectedName)}
      data-testid={TEST_ID}
    >
      <button
        {...toggleProps}
        className={styles["toggle"]}
        aria-controls="food-map-panel-content"
        aria-expanded={expanded}
        aria-busy={loading}
        aria-label={label}
        title={label}
        type="button"
      >
        {selectedName ? (
          <span className={styles["hint"]}>
            {expanded ? "접기" : selectedStoreOnly ? "정보 펼치기" : "메뉴 펼치기"}
          </span>
        ) : (
          <span className={styles["count"]}>
            <b>{loading ? <FoodMapLoadingStatus label="찾는 중" /> : `${count}곳`}</b>
          </span>
        )}
        <Icon name="chevron-down" />
      </button>
      {selectedName ? (
        <button
          className={styles["close"]}
          aria-label="장소 닫기"
          title="장소 닫기"
          onClick={onClose}
          type="button"
        >
          <Icon name="x" />
        </button>
      ) : null}
    </div>
  )
}

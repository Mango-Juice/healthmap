"use client"

import type { ComponentProps } from "react"

import { Icon } from "../ui/health-map-icons"
import hidden from "../ui/visually-hidden.module.css"
import styles from "./food-map-drawer-handle.module.css"
import { FoodMapLoadingStatus } from "./food-map-loading-status"
import type { ResultSummary } from "./result-summary"

type Properties = {
  readonly summary: ResultSummary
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
  readonly onRetry: () => void
  readonly selectedName: string | undefined
  readonly selectedStoreOnly: boolean
}

/** The toggle stays visible in every sheet state, so focus can always return to it. */
export const findDrawerToggle = () => document.querySelector<HTMLElement>("[data-drawer-toggle]")

export function FoodMapDrawerHandle({
  summary,
  loading,
  expanded,
  toggleProps,
  onClose,
  onRetry,
  selectedName,
  selectedStoreOnly,
}: Properties) {
  const selectedLabel = selectedStoreOnly ? "매장 정보" : "메뉴"
  const label = `${selectedName ? selectedLabel : "검색 결과"} ${expanded ? "접기" : "펼치기"}`
  // The open sheet has its own message and retry button.
  const showsFailure = summary.state === "failed" && !expanded
  return (
    <div
      className={styles["bar"]}
      data-expanded={expanded}
      data-selected={Boolean(selectedName)}
      data-testid="food-map-drawer-handle"
    >
      <button
        {...toggleProps}
        className={styles["toggle"]}
        aria-controls="food-map-panel-content"
        data-drawer-toggle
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
          <span className={styles["count"]} data-state={summary.state}>
            {summary.state === "loading" ? (
              <FoodMapLoadingStatus label={summary.label} />
            ) : (
              summary.label
            )}
          </span>
        )}
        <Icon name="chevron-down" />
      </button>
      {showsFailure ? (
        <>
          <span className={hidden["visuallyHidden"]} role="alert">
            장소를 불러오지 못했어요.
          </span>
          <button
            className={styles["retry"]}
            onClick={() => {
              findDrawerToggle()?.focus({ preventScroll: true })
              onRetry()
            }}
            type="button"
          >
            다시 시도
          </button>
        </>
      ) : null}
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

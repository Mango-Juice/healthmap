"use client"

import { type MouseEvent, type RefObject, useId, useRef } from "react"
import { createPortal } from "react-dom"
import { Icon } from "../ui/health-map-icons"
import styles from "./analytics-settings.module.css"
import type { useAnalyticsConsent } from "./use-analytics-consent"

type Properties = {
  /** A place in the layout for the first question. Without one, it floats in a corner. */
  readonly bannerSlot: Element | null
  readonly preference: ReturnType<typeof useAnalyticsConsent>
}

export function AnalyticsSettings({ bannerSlot, preference }: Properties) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const returnFocusRef = useRef<HTMLButtonElement>(null)
  const bannerRef = useRef<HTMLElement>(null)
  const headingId = useId()
  const preferenceHeadingId = useId()
  const optedIn = preference.consent === "granted"

  const openSettings = (event: MouseEvent<HTMLButtonElement>): void => {
    returnFocusRef.current = event.currentTarget
    dialogRef.current?.showModal()
  }
  const choose = (optedOut: boolean): void => {
    const focused = document.activeElement
    const restoreFocus = bannerRef.current?.contains(focused)
    const succeeded = preference.save(optedOut)
    if (
      succeeded &&
      restoreFocus &&
      (document.activeElement === focused || document.activeElement === document.body)
    ) {
      triggerRef.current?.focus({ preventScroll: true })
    }
  }

  return (
    <>
      <button
        aria-haspopup="dialog"
        aria-label="분석 설정"
        title="분석 설정"
        className={`${styles["trigger"]} ${styles["iconTrigger"]}`}
        disabled={!preference.ready}
        onClick={openSettings}
        ref={triggerRef}
        type="button"
      >
        <Icon name="settings" />
      </button>
      {preference.unanswered
        ? createPortal(
            <ConsentBanner
              bannerRef={bannerRef}
              floating={bannerSlot === null}
              failed={preference.error}
              onChoose={choose}
              onDetails={openSettings}
            />,
            bannerSlot ?? document.body,
          )
        : null}
      {preference.ready
        ? createPortal(
            <dialog
              aria-labelledby={headingId}
              className={styles["dialog"]}
              onClose={() => {
                const target = returnFocusRef.current?.isConnected
                  ? returnFocusRef.current
                  : triggerRef.current
                target?.focus({ preventScroll: true })
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") event.stopPropagation()
              }}
              ref={dialogRef}
            >
              <div className={styles["heading"]}>
                <h2 id={headingId}>분석 설정</h2>
                <button
                  aria-label="분석 설정 닫기"
                  className={styles["trigger"]}
                  onClick={() => dialogRef.current?.close()}
                  type="button"
                >
                  닫기
                </button>
              </div>
              <p>
                지도 개선을 위해 익명 이용 통계를 보내는 데 동의할 수 있어요. 동의하지 않아도 모든
                기능을 이용할 수 있어요.
              </p>
              <section aria-labelledby={preferenceHeadingId} className={styles["preference"]}>
                <div>
                  <h3 id={preferenceHeadingId}>분석 데이터 수집</h3>
                  <p role="status">
                    {optedIn ? "현재 최소한의 분석 이벤트만 수집" : "현재 수집하지 않음"}
                  </p>
                  {preference.error ? (
                    <p role="alert">
                      설정을 저장하지 못했어요. 브라우저의 저장 허용 설정을 확인해 주세요.
                    </p>
                  ) : null}
                </div>
                <button
                  aria-checked={optedIn}
                  aria-label="분석 데이터 수집 설정"
                  className={styles["toggle"]}
                  onClick={() => preference.save(optedIn)}
                  role="switch"
                  type="button"
                >
                  <span aria-hidden="true" className={styles["thumb"]} />
                </button>
              </section>
              <p>
                켜면 지도 열기, 필터 선택, 검색 결과 수, 가게 상세와 길찾기 클릭 등을 PostHog로
                보내요.
              </p>
              <p>
                검색어, 정확한 위치, 주소, 화면 녹화는 보내지 않아요. 이 브라우저에 익명 식별자와
                동의 여부를 저장해요.
              </p>
              <p>언제든 여기서 끌 수 있어요. 켜기 전의 행동은 나중에도 보내지 않아요.</p>
            </dialog>,
            document.body,
          )
        : null}
    </>
  )
}

type ConsentBannerProperties = {
  readonly bannerRef: RefObject<HTMLElement | null>
  readonly failed: boolean
  readonly floating: boolean
  readonly onChoose: (optedOut: boolean) => void
  readonly onDetails: (event: MouseEvent<HTMLButtonElement>) => void
}

function ConsentBanner({
  bannerRef,
  failed,
  floating,
  onChoose,
  onDetails,
}: ConsentBannerProperties) {
  const headingId = useId()
  return (
    <section
      aria-labelledby={headingId}
      className={styles["banner"]}
      data-floating={floating}
      ref={bannerRef}
    >
      <h2 id={headingId}>익명 이용 통계</h2>
      <p>지도 개선을 위한 이용 통계를 허용할까요? 검색어와 정확한 위치는 보내지 않아요.</p>
      {failed ? (
        <p role="alert">선택을 저장하지 못했어요. 브라우저의 저장 허용 설정을 확인해 주세요.</p>
      ) : null}
      <div className={styles["bannerActions"]}>
        <button className={styles["details"]} onClick={onDetails} type="button">
          자세히
        </button>
        <button className={styles["choice"]} onClick={() => onChoose(true)} type="button">
          거부
        </button>
        <button
          className={`${styles["choice"]} ${styles["allow"]}`}
          onClick={() => onChoose(false)}
          type="button"
        >
          허용
        </button>
      </div>
    </section>
  )
}

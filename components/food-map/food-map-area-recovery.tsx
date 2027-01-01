import type { RefObject } from "react"
import type { DiscoveryRegionDto } from "../../lib/discovery/dto"
import { ActionButton } from "../ui/health-map-primitives"
import styles from "./food-map-area-recovery.module.css"
import { formatPlaceCount } from "./result-summary"

type Properties = {
  readonly headingRef: RefObject<HTMLHeadingElement | null>
  readonly regions: readonly DiscoveryRegionDto[]
  readonly status: "loading" | "ready" | "failed"
  readonly onRetry: () => void
  readonly onSelect: (region: DiscoveryRegionDto) => void
}

export function FoodMapAreaRecovery({
  headingRef,
  regions,
  status,
  onRetry,
  onSelect,
}: Properties) {
  return (
    <section aria-labelledby="food-map-area-recovery-heading" className={styles["areaRecovery"]}>
      <h2 id="food-map-area-recovery-heading" ref={headingRef} tabIndex={-1}>
        지도 밖 결과
      </h2>
      {status === "loading" ? <p role="status">다른 지역의 결과를 확인하고 있어요.</p> : null}
      {status === "failed" ? (
        <div role="alert">
          <p>지도 밖 결과를 확인하지 못했어요.</p>
          <ActionButton onClick={onRetry} variant="secondary">
            지도 밖 결과 다시 확인
          </ActionButton>
        </div>
      ) : null}
      {status === "ready" ? (
        <ul aria-label="지도 밖 결과 지역">
          {regions.map((region) => (
            <li key={region.id}>
              <button onClick={() => onSelect(region)} type="button">
                <span>{region.label}</span>
                <strong>{formatPlaceCount(region.count)}</strong>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

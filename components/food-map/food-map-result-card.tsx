import type { DiscoveryPlaceDto, DiscoveryPlaceResultDto } from "../../lib/discovery/dto"
import { presentDiscoveryMenuName } from "../../lib/discovery/menu-selection"
import { haversineDistanceMeters } from "../../lib/domain/distance"
import type { GeoPoint } from "../../lib/domain/geo"
import { Icon } from "../ui/health-map-icons"
import { FoodMapCategoryTags, FoodMapStoreCategory } from "./food-map-category-tags"
import styles from "./food-map-result-card.module.css"
import { FoodMapThumbnail } from "./food-map-thumbnail"

const SORT_BASIS_LABELS = {
  map_center: "지도 중심",
  region_center: "선택 지역 중심",
  catalog_center: "검색 결과 중심",
} as const

export type ResultCardProperties = {
  readonly onSelect: (id: DiscoveryPlaceDto["id"], trigger: HTMLButtonElement) => void
  readonly result: DiscoveryPlaceResultDto
  readonly sortBasis: keyof typeof SORT_BASIS_LABELS | undefined
  readonly sortOrigin: GeoPoint | null | undefined
}

export function FoodMapResultCard({
  onSelect,
  result,
  sortBasis,
  sortOrigin,
}: ResultCardProperties) {
  const { place } = result
  const menus = result.menus.filter((menu) => result.matchingMenuIds.includes(menu.id))
  const first = menus[0]
  const distance = sortOrigin ? haversineDistanceMeters(sortOrigin, place) / 1000 : undefined
  return (
    <li>
      <button
        aria-label={`${place.name} 자세히 보기`}
        className={styles["card"]}
        data-food-map-place-id={place.id}
        onClick={(event) => onSelect(place.id, event.currentTarget)}
        type="button"
      >
        <FoodMapThumbnail result={result} />
        <span className={styles["cardHeading"]}>
          <strong>{place.name}</strong>
          <Icon name="chevron-right" />
        </span>
        <span className={styles["cardLocation"]}>
          {distance !== undefined ? (
            <span className={styles["distance"]}>
              {SORT_BASIS_LABELS[sortBasis ?? "catalog_center"]}에서 직선 {distance.toFixed(1)}km
            </span>
          ) : null}
          <span className={styles["cardAddress"]} title={place.address}>
            {place.address}
          </span>
        </span>
        {place.listingKind === "store_only" ? (
          <span className={styles["cardSummary"]}>
            <span className={styles["menuPreview"]}>{place.storeDescription}</span>
            <FoodMapStoreCategory brandId={place.brandId} />
            <small>지점별 상세 메뉴 미등록</small>
          </span>
        ) : (
          <span className={styles["cardSummary"]}>
            <span className={styles["menuPreview"]}>
              {first ? presentDiscoveryMenuName(first.name) : null}
              {menus.length > 1 ? <small> 외 {menus.length - 1}가지</small> : null}
            </span>
            <FoodMapCategoryTags menus={first ? [first] : []} />
          </span>
        )}
        {first?.facts.ordering_note ? (
          <span className={styles["cardNotices"]}>{first.facts.ordering_note}</span>
        ) : null}
      </button>
    </li>
  )
}
